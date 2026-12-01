import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const source=fs.readFileSync(new URL('../src/55_ReviewMaintenance.gs',import.meta.url),'utf8');
function fixture(){
  const values=new Map(), archives=new Map(), calls=[];
  const props={getProperty:k=>values.get(k)??null,setProperty:(k,v)=>values.set(k,v),deleteProperty:k=>values.delete(k)};
  const api=vm.createContext({MARKETS_CONFIG:{timeZone:'Europe/Madrid'},
    Utilities:{formatDate:(now,_zone,pattern)=>pattern==='yyyy'?now.toISOString().slice(0,4):now.toISOString().slice(0,10)},
    safeJsonParse_:s=>JSON.parse(s||'null'),marketsReviewDigest_:s=>createHash('sha256').update(s).digest('hex'),
    SpreadsheetApp:{flush(){}},DriveApp:{getFolderById:id=>id,getFileById:id=>archives.get(id)},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}});
  vm.runInContext(source,api);
  // The existing admin test exercises the actual native spreadsheet writer and readback.
  api.writeMarketsLogArchive_=(folder,name,material)=>{
    calls.push({folder,name,material});const id=String(calls.length);archives.set(id,material);return id;
  };
  api.readMarketsLogArchive_=file=>file;
  return {api,props,values,calls};
}
function sheet(name,rows){return {getName:()=>name,getLastRow:()=>rows.length+1,
  getRange:(row,_col,count)=>({getValues:()=>rows.slice(row-2,row-2+count).map(r=>r.slice())}),
  deleteRows:(_,count)=>rows.splice(0,count)};}

test('retention plans use the real fetch timestamp, configurable reconciliation folder, and preserve annual/30-day adoption plus operational tails',()=>{
  const {api,props,values}=fixture();const now=new Date('2026-12-01T15:00:00Z');
  const plans=Object.fromEntries(api.marketsOperationalLogPlans_(props,now).map(p=>[p.table,p]));
  assert.equal(plans.fetchLog.dateHeader,'FETCHED_AT');assert.equal(plans.fetchLog.batchSize,2000);assert.equal(plans.fetchLog.minRetained,600);
  assert.equal(plans.runs.minRetained,14);assert.ok(plans.usage.cutoff<Date.parse('2026-01-01'));
  assert.equal(plans.metadataAudit.folder,'reconciliation');assert.equal(plans.metadataAudit.cutoff,now.getTime()-15*86400000);
  assert.equal(api.marketsStorageFolders_(props).reconciliation,'1mMSGvTr2SmBqQOxhThHfkDznJOlpGl4v');
  values.set('MARKETS_STORAGE_FOLDERS',JSON.stringify({reconciliation:'custom-folder'}));
  assert.equal(api.marketsStorageFolders_(props).reconciliation,'custom-folder');
  values.set('MARKETS_IOS_METADATA_REFRESH',JSON.stringify({pendingAudit:['pending']}));
  assert.equal(api.marketsOperationalLogPlans_(props,now).some(p=>p.table==='metadataAudit'),false);
  values.delete('MARKETS_IOS_METADATA_REFRESH');values.set('MARKETS_LOG_RETENTION_DAYS','1');
  const jan=new Date('2027-01-02T15:00:00Z');
  const usage=api.marketsOperationalLogPlans_(props,jan).find(p=>p.table==='usage');
  assert.equal(usage.cutoff,jan.getTime()-30*86400000);
});

test('FETCH_LOG archives the old prefix by FETCHED_AT, never by RUN_ID, and keeps the configured tail',()=>{
  const {api,props,calls}=fixture(),headers=['RUN_ID','REFERENCE_DATE','FETCHED_AT','DETAIL'];
  const rows=[['run-old-1','2026-10-01','2026-10-01T08:00:00Z','a'],['run-old-2','2026-10-02','2026-10-02T08:00:00Z','b'],['run-new','2026-11-30','2026-11-30T08:00:00Z','c']];
  const source=sheet('FETCH_LOG',rows),now=new Date('2026-12-01T15:00:00Z');
  const opts={dateHeader:'FETCHED_AT',minRetained:1,batchSize:1};
  const run=()=>api.archiveMarketsLogPrefix_({getId:()=> 'source'},source,headers,'captures',Date.parse('2026-11-16'),props,now,opts);
  assert.equal(run(),1);assert.equal(run(),1);assert.equal(run(),0);
  assert.equal(rows.length,1);assert.equal(rows[0][0],'run-new');
  assert.deepEqual(calls.map(c=>JSON.parse(c.material).rows[0][0]),['run-old-1','run-old-2']);
});

test('metadata audit uses the same verified archiver, and a recent prefix blocks out-of-order deletion',()=>{
  const {api,props,calls}=fixture(),headers=['TIMESTAMP','AUDIT_ID','CHECKED'];
  const rows=[['2026-11-01T12:00:00Z','a',12],['2026-11-30T12:00:00Z','b',3],['2026-11-02T12:00:00Z','c',9]];
  const source=sheet('MARKET_REVIEW_AUDIT',rows),now=new Date('2026-12-01T15:00:00Z');
  const run=()=>api.archiveMarketsLogPrefix_({getId:()=> 'source'},source,headers,'reconciliation',Date.parse('2026-11-16'),props,now,{dateHeader:'TIMESTAMP',batchSize:1000});
  assert.equal(run(),1);assert.equal(run(),0);assert.equal(calls.length,1);assert.equal(calls[0].folder,'reconciliation');
  assert.deepEqual(JSON.parse(calls[0].material).rows,[['2026-11-01T12:00:00Z','a',12]]);assert.equal(rows.length,2);
});
