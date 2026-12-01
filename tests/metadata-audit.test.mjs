import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { clientScript } from './client-script.mjs';

const android={appKey:'ANDROID|ES|BBVA',countryCode:'ES',platform:'Android',packageName:'com.example.app'};
const ios={appKey:'IOS|ES|BBVA',countryCode:'ES',platform:'iOS',appId:'123'};
const date='2026-11-20T12:00:00Z';
const now=new Date('2026-11-30T19:00:00Z');
const clone=value=>JSON.parse(JSON.stringify(value));
const key=(app,id)=>JSON.stringify(app.platform==='Android'?['Android',app.packageName,id]:['iOS',app.countryCode,app.appId,id]);
const row=(app,id,extra={})=>{
  const r=[key(app,id),app.appKey,app.countryCode,app.platform,app.packageName||app.appId,id,date,4,'1.0','',`Review ${id}`,'ES','EN','TR','captured',JSON.stringify({author:'Author',helpful:1,reply:'Reply',replyTranslations:{en:'Reply'}})];
  for(const [index,value] of Object.entries(extra))r[index]=value;
  return r;
};
const androidReview=(id,extra={})=>({id,date,rating:4,text:`Review ${id}`,metadata:{helpful:1},...extra});
function fixture(rows=[],listings=[android,ios]){
  const values=clone(rows),store=new Map(),reads=[],writes=[],invalidations=[],logs=[];
  let locked=true, owner=true, failWrite=false, failAudit='', uuid=0, auditExists=false;
  const auditRows=[];
  const auditSheet={getName:()=> 'MARKET_REVIEW_AUDIT', getLastRow:()=>auditRows.length,
    getLastColumn:()=>auditRows[0]?.length||0, getMaxRows:()=>1000, getMaxColumns:()=>40,
    getRange(start,column,height=1,width=1){
      const range={setNumberFormat(){return this;},
        getValues(){return Array.from({length:height},(_,i)=>Array.from({length:width},(_,j)=>auditRows[start-1+i]?.[column-1+j]??''));},
        setValues(data){
          if(start>1&&failAudit==='before')throw Error('audit write failed');
          for(let i=0;i<data.length;i++)auditRows[start-1+i]=data[i].map(value=>typeof value==='string'?value.replace(/^'/,''):value);
          if(start>1&&failAudit==='after')throw Error('audit write uncertain');
          return this;
        },
        createTextFinder(value){return {matchEntireCell(){return this;},matchCase(){return this;},findAll(){
          return auditRows.slice(start-1,start-1+height).flatMap((r,i)=>r[column-1]===value?[{getRow:()=>start+i}]:[]);
        }}}};return range;
    }};
  const ss={getSheetByName:name=>name==='MARKET_REVIEW_AUDIT'&&auditExists?auditSheet:null,
    insertSheet(name){assert.equal(name,'MARKET_REVIEW_AUDIT');auditExists=true;return auditSheet;}};
  const properties={getProperty:k=>store.get(k)??null,setProperty:(k,v)=>store.set(k,String(v)),deleteProperty:k=>store.delete(k),getProperties:()=>Object.fromEntries(store)};
  const sheet={getLastRow:()=>values.length+1,getRange:(start,column,height=1,width=1)=>({
    getValues(){reads.push([start,column,height,width]);return values.slice(start-2,start-2+height).map(r=>r.slice(column-1,column-1+width));},
    setValues(data){assert.equal(column,16);assert.equal(width,1);if(failWrite)throw Error('partial write');writes.push([start,clone(data)]);for(let i=0;i<data.length;i++)values[start-2+i][15]=data[i][0];}
  })};
  const api=vm.createContext({console:{log:v=>logs.push(JSON.parse(v)),warn:()=>{}},MARKETS_CONFIG:{timeZone:'Europe/Madrid'},
    safeJsonParse_:s=>{try{return JSON.parse(s)}catch{return null;}},trimString_:v=>String(v??'').trim(),errorToString_:e=>e.message,
    Utilities:{formatDate:(v,_zone,pattern)=>pattern==='HH:mm'?'19:00':v.toISOString().slice(0,10),getUuid:()=> 'audit-run-'+(++uuid)},
    LockService:{getUserLock:()=>({tryLock:()=>locked,releaseLock(){}}),getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    PropertiesService:{getScriptProperties:()=>properties},SpreadsheetApp:{flush(){}},Session:{getEffectiveUser:()=>({getEmail:()=> 'owner@example.test'})}});
  for(const f of ['00_Config','40_Sheets','54_Reviews','53_PlayReviews','51_ReviewOperations'])vm.runInContext(fs.readFileSync(new URL(`../src/${f}.gs`,import.meta.url),'utf8'),api);
  Object.assign(api,{openMarketsSpreadsheet_:()=>ss,applyTableStyle_(){},marketsReviewSheet_:()=>sheet,marketsReviewWidth_:()=>16,
    marketsReviewRecoveryListings_:()=>listings,marketsReviewDigest_:v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),
    advanceMarketsReviewGeneration_:(_p,source=false)=>invalidations.push(source),normalizeEmailForComparison_:String,
    requireMarketsReviewOwner_:()=>{if(!owner)throw Error('Acceso denegado');return {email:'owner@example.test'};}});
  return {api,properties,store,sheet,values,reads,writes,invalidations,logs,auditRows,failAudit:value=>failAudit=value,lock:value=>locked=value,owner:value=>owner=value,failWrite:value=>failWrite=value,
    state:platform=>JSON.parse(store.get(platform==='Android'?'MARKETS_PLAY_METADATA_REFRESH':'MARKETS_IOS_METADATA_REFRESH')||'null')};
}

test('Android audit reconciles unique IDs, distinguishes missing and stale records, duplicates, storefront evidence and invalid metadata without touching core rows',()=>{
  const f=fixture([row(android,'valid'),row(android,'old',{6:'2026-10-01'}),row(android,'conflict',{7:2}),row(android,'duplicate'),row(android,'duplicate'),row(android,'territory',{2:'MX'}),row(android,'broken',{15:'{broken'}),row(ios,'foreign')]);
  const before=clone(f.values);
  const source=['valid','old','conflict','duplicate','territory','broken','missing','foreign'].map(id=>androidReview(id));
  source[0].metadata={helpful:8};source[6].metadata={helpful:8};source.push(source[0]);
  const result=f.api.refreshMarketsReviewMetadataBatch_(f.sheet,f.properties,android,source.map(r=>f.api.marketsAndroidMetadataObservation_(android,r)));
  assert.equal(result.audit.checked,8);assert.equal(result.audit.matched,6);assert.equal(result.audit.missing,2);
  assert.equal(result.audit.outdated,1);assert.equal(result.audit.conflicts,1);assert.equal(result.audit.duplicates,1);
  assert.equal(result.audit.missingStorefront,1);assert.equal(result.audit.invalidMetadata,1);
  assert.equal(result.updated,1);assert.deepEqual(f.values.map(r=>r.slice(0,15)),before.map(r=>r.slice(0,15)));
  assert.equal(f.values[6][15],'{broken');assert.equal(JSON.parse(f.values[0][15]).helpful,8);assert.equal(JSON.parse(f.values[0][15]).replyTranslations.en,'Reply');
  assert.deepEqual(f.invalidations,[false,false]);assert.equal(f.reads.filter(r=>r[3]===1).length,1);assert.equal(f.writes.length,1);
  const repeated=f.api.refreshMarketsReviewMetadataBatch_(f.sheet,f.properties,android,source.map(r=>f.api.marketsAndroidMetadataObservation_(android,r)));
  assert.equal(repeated.updated,0);assert.deepEqual(f.invalidations,[false,false]);
});

test('iOS reconciles territorial review IDs, preserves stars, title, text, translations and source generation',()=>{
  const mx={...ios,appKey:'IOS|MX|BBVA',countryCode:'MX'};
  const f=fixture([row(ios,'456'),row(mx,'789')]);
  const existing=row(ios,'456',{15:JSON.stringify({author:'New author'})});
  const missing=row(ios,'789');
  const before=clone(f.values);
  const batch=f.api.refreshMarketsReviewMetadataBatch_(f.sheet,f.properties,ios,[existing,missing].map(r=>f.api.marketsIosMetadataObservation_(r)));
  assert.equal(batch.audit.checked,2);assert.equal(batch.audit.missing,1);assert.equal(batch.updated,1);
  assert.equal(JSON.parse(f.values[0][15]).author,'New author');assert.deepEqual(f.values.map(r=>r.slice(0,15)),before.map(r=>r.slice(0,15)));
  assert.equal(f.values[1][15],before[1][15]);assert.deepEqual(f.invalidations,[false,false]);
});

test('Android batches three already configured pages, scans keys once, does not touch ingestion cursors and runs on manual request after completion',()=>{
  const f=fixture([row(android,'valid')]);const calls=[];
  f.store.set('MARKETS_PLAY_REVIEW|com.example.app|ES','ordinary');f.store.set('MARKETS_PLAY_REFRESH|com.example.app|ES','refresh');
  f.api.fetchPlayReviewPage_=(_app,token)=>{calls.push(token);return {rows:[androidReview('valid')],next:token==='b'?'c':token==='a'?'b':'a'};};
  assert.equal(f.api.advanceMarketsAndroidMetadata_(now),true);
  const state=f.state('Android');assert.deepEqual(calls,['','a','b']);assert.equal(state.complete,true);assert.equal(state.pages,3);
  assert.equal(state.audit.checked,1);assert.equal(state.audit.limitedListings,1);assert.equal(state.audit.missing,0);
  assert.equal(f.reads.filter(r=>r[3]===1).length,1);assert.deepEqual(f.invalidations,[]);
  assert.equal(f.api.advanceMarketsAndroidMetadata_(now),false);assert.equal(calls.length,3);
  assert.equal(f.api.advanceMarketsAndroidMetadata_(now,true),true);assert.equal(calls.length,6);
  assert.equal(f.auditRows.length,3);assert.notEqual(f.auditRows[1][2],f.auditRows[2][2]);
  assert.equal(f.store.get('MARKETS_PLAY_REVIEW|com.example.app|ES'),'ordinary');assert.equal(f.store.get('MARKETS_PLAY_REFRESH|com.example.app|ES'),'refresh');
});

test('iOS has independent progress and resumes across bounded turns, with no reread on idle or writes on an audit-only finding',()=>{
  const f=fixture([row(ios,'456')]);const calls=[];
  f.store.set('MARKETS_IOS_METADATA_WINDOW_PAGES','5');f.store.set('MARKETS_REVIEWS_CURSOR','["ordinary",7]');
  f.api.fetchMarketsIosReviewPage_=(_app,page)=>{calls.push(page);return {rows:page===1?[row(ios,'456')]:[row(ios,String(456+page))],more:page<5};};
  assert.equal(f.api.advanceMarketsIosMetadata_(now),true);
  assert.deepEqual(calls,[1,2,3]);assert.equal(f.state('iOS').done,0);assert.equal(f.state('iOS').page,3);assert.equal(f.state('iOS').complete,false);
  assert.equal(f.api.advanceMarketsIosMetadata_(now),true);assert.deepEqual(calls,[1,2,3,4,5]);
  const state=f.state('iOS');assert.equal(state.pages,5);assert.equal(state.done,1);assert.equal(state.complete,true);assert.equal(state.audit.missing,4);
  assert.equal(state.audit.checked,5);assert.equal(state.lastFinding.appKey,ios.appKey);assert.equal(f.store.get('MARKETS_REVIEWS_CURSOR'),'["ordinary",7]');
  assert.equal(f.reads.filter(r=>r[3]===1).length,2);assert.deepEqual(f.invalidations,[]);assert.equal(f.writes.length,0);
  assert.equal(f.api.advanceMarketsIosMetadata_(now),false);assert.equal(calls.length,5);
  assert.equal(f.state('Android'),null);assert.ok(f.logs.every(l=>l.event==='review-metadata-audit'&&!('rows' in l)));
});

test('failed page does not commit progress; Android respects pause, and iOS retry stays independent',()=>{
  const f=fixture();let failed=true,calls=[];
  f.api.fetchMarketsIosReviewPage_=(_a,p)=>{calls.push(p);if(p===2&&failed)throw Error('HTTP 503');return {rows:[],more:p<3};};
  assert.throws(()=>f.api.advanceMarketsIosMetadata_(now),/503/);assert.equal(f.state('iOS').pages,0);assert.equal(f.state('iOS').done,0);assert.equal(f.state('iOS').runningUntil,undefined);
  failed=false;assert.equal(f.api.advanceMarketsIosMetadata_(now),true);assert.deepEqual(calls,[1,2,1,2,3]);assert.equal(f.state('iOS').audit.emptyPages,3);
  f.api.fetchPlayReviewPage_=()=>{const error=Error('Google Play HTTP 429');error.rateLimited=true;throw error;};
  assert.throws(()=>f.api.advanceMarketsAndroidMetadata_(now),/429/);assert.equal(f.state('Android').pages,0);
  f.store.set('MARKETS_PLAY_REVIEW_PAUSE',String(now.getTime()+60000));assert.equal(f.api.advanceMarketsAndroidMetadata_(now),null);
  f.lock(false);assert.equal(f.api.advanceMarketsIosMetadata_(now,true),null);
});

test('parser reports invalid public records and unexpected continuation without counting an iOS application header',()=>{
  const f=fixture();const url=f.api.marketsReviewFeedUrl_(ios,1);
  const link=(rel,href)=>({attributes:{rel,href}});
  const entry={id:{label:'456'},content:{label:'Review'},updated:{label:date},'im:rating':{label:'4'},author:{name:{label:'Author'}}};
  const payload=JSON.stringify({feed:{link:[link('self',url),link('next','https://invalid.example')],entry:[{'im:name':{label:'App'},id:{label:'123'}},entry,{...entry,id:{label:'bad'}}]}});
  const result=f.api.parseMarketsReviewFeed_(ios,1,payload);assert.equal(result.rows.length,1);assert.equal(result.rejected,1);assert.equal(result.paginationWarning,true);
  const item=['review-123',['Author'],4,null,'Review',[1760000000,0],0];
  const play=f.api.parsePlayReviewPage_(")]}'\n\n"+JSON.stringify([['wrb.fr','oCPfdb',JSON.stringify([[item,['bad']], [null,42]])]]));
  assert.equal(play.rows.length,1);assert.equal(play.rejected,1);assert.equal(play.paginationWarning,true);
});

test('both metadata jobs are owner-controlled, low priority, and their admin status never exposes continuation tokens',()=>{
  const f=fixture();const config=f.api.marketsReviewJobSettings_(f.properties);
  assert.equal(config.iosMetadata.priority,6);assert.equal(config.iosMetadata.time,'18:00');
  f.owner(false);assert.throws(()=>f.api.runMarketsPanelJob('iosMetadata'),/denegado/);f.owner(true);
  assert.equal(f.api.saveMarketsReviewJobSettings('iosMetadata',{enabled:true,priority:6,time:'18:30',timeZone:'Europe/Madrid'}).time,'18:30');
  assert.equal(f.api.runMarketsPanelJob('iosMetadata').queued,true);
  f.store.set('MARKETS_IOS_METADATA_REFRESH',JSON.stringify({auditVersion:1,token:'secret',done:1,total:4,pages:3,audit:{checked:8},complete:false}));
  const state=f.api.marketsAdminReviewOperations_('owner@example.test');assert.ok(state.queuedJobs.includes('iosMetadata'));assert.equal(state.iosMetadata.done,1);assert.equal(state.iosMetadata.token,undefined);
  const tasks=f.api.marketsReviewAuxiliaryTasks_(f.properties,{},now,Infinity,true,false);
  assert.equal(tasks.some(t=>t.id==='iosMetadata'||t.id==='androidMetadata'),false);
  const idle=f.api.marketsReviewAuxiliaryTasks_(f.properties,{},now,Infinity,false,false);
  assert.equal(idle.find(t=>t.id==='iosMetadata').priority,6);assert.equal(idle.find(t=>t.id==='androidMetadata').priority,6);
});

test('administration renders separate real progress bars and flags audit findings without treating them as successful captures',()=>{
  const app=clientScript(fs.readFileSync(new URL('../src/App.html',import.meta.url),'utf8'));
  const source=app.slice(app.indexOf('    function renderAdminJobs('),app.indexOf('    function renderAdminJobSettings('));
  const root={};const audit={checked:7,matched:6,missing:1,outdated:0,conflicts:0,duplicates:0,missingStorefront:0,invalidMetadata:0,rejected:0,emptyPages:0,paginationWarnings:0,limitedListings:1};
  const ctx=vm.createContext({U:{esc:String},integer:String,dateTimeLabel:String,$:()=>root,renderAdminJobSettings(){}});
  vm.runInContext(source,ctx);ctx.renderAdminJobs({operations:{owner:true,config:{},iosMetadata:{auditVersion:1,audit,done:2,total:4,pages:6,updated:1,windowPages:3},androidMetadata:{auditVersion:1,audit:{...audit,missing:0},done:4,total:4,pages:12,updated:0,windowPages:3,complete:true}}},[]);
  assert.match(root.innerHTML,/Refresco de metadatos iOS/);assert.match(root.innerHTML,/Refresco de metadatos Android/);
  assert.match(root.innerHTML,/<progress value="2" max="4" aria-label="Refresco de metadatos iOS"/);
  assert.match(root.innerHTML,/1 no persistidas/);assert.match(root.innerHTML,/data-run-job="iosMetadata"/);
  assert.match(root.innerHTML,/6\/7 observaciones localizadas/);
  assert.doesNotMatch(root.innerHTML,/Los hallazgos no se reparan automáticamente|Último escaparate|Último hallazgo|metadata-audit/);
});

test('a permanently unavailable listing is reported as partial and never blocks the next listing',()=>{
  const later={...ios,appId:'999',appKey:'IOS|ES|OTHER'};
  const f=fixture([], [ios,later]);
  f.api.fetchMarketsIosReviewPage_=app=>{if(app.appId==='123')throw Error('HTTP 404');return {rows:[],more:false};};
  assert.throws(()=>f.api.advanceMarketsIosMetadata_(now),/404/);
  assert.throws(()=>f.api.advanceMarketsIosMetadata_(now),/404/);
  assert.equal(f.api.advanceMarketsIosMetadata_(now),true);
  assert.equal(f.state('iOS').done,1);assert.equal(f.state('iOS').audit.failedListings,1);assert.equal(f.state('iOS').complete,false);
  assert.equal(f.api.advanceMarketsIosMetadata_(now),true);assert.equal(f.state('iOS').done,2);assert.equal(f.state('iOS').complete,true);
  assert.equal(f.state('iOS').lastFinding.appKey,ios.appKey);
  const failure=Object.fromEntries(f.auditRows[0].map((h,i)=>[h,f.auditRows[1][i]]));
  assert.equal(failure.STATUS,'LISTING_FAILED');assert.equal(failure.FAILED_LISTINGS,1);assert.equal(failure.WINDOW_STATUS,'UNAVAILABLE');
});

test('storefront reconciliation distinguishes globally stored IDs from territorial evidence and reports bounded coverage',()=>{
  const f=fixture([row(android,'local'),row(android,'other',{2:'MX'})]);
  f.api.fetchPlayReviewPage_=()=>({rows:[androidReview('local'),androidReview('other'),androidReview('absent')],next:''});
  assert.equal(f.api.advanceMarketsAndroidMetadata_(now),true);
  const state=f.state('Android');assert.equal(state.lastStorefront.checked,3);assert.equal(state.lastStorefront.matched,2);
  assert.equal(state.lastStorefront.storefrontMatched,1);assert.equal(state.lastStorefront.missingStorefront,1);assert.equal(state.lastStorefront.missing,1);
  assert.equal(state.lastStorefront.completeWindow,true);assert.equal(state.lastStorefront.country,'ES');
});
test('one unified monthly voice section precedes the review gaps',()=>{
  const html=fs.readFileSync(new URL('../src/Index.html',import.meta.url),'utf8');
  const section=html.match(/<section class="section panel monthly-pulse-panel"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.match(section,/id="monthly-pulse-title">Voz nueva mes a mes/);
  assert.match(section,/id="monthly-matrix"/);
  assert.equal((html.match(/id="monthly-matrix"/g)||[]).length,1);
  assert.doesNotMatch(html,/class="section panel new-review-panel"|id="new-review-impact"/);
  assert.match(html,/<\/section>\s*<section id="review-gap-panel"/);
});


test('audit sheet records bounded observations and replay is idempotent after either side of an uncertain write',()=>{
  for(const failure of ['before','after']){
    const f=fixture([row(ios,'private-review-id')]);let calls=0;
    f.api.fetchMarketsIosReviewPage_=()=>{calls++;return {rows:[row(ios,'private-review-id'),row(ios,'absent-review-id')],more:false};};
    f.failAudit(failure);
    assert.throws(()=>f.api.advanceMarketsIosMetadata_(now),/audit write/);
    assert.equal(f.state('iOS').complete,false);assert.equal(f.state('iOS').done,1);assert.ok(f.state('iOS').pendingAudit);
    const pending=clone(f.state('iOS').pendingAudit);
    const publicStatus=f.api.marketsAdminReviewOperations_('owner@example.test').iosMetadata;
    assert.equal(publicStatus.pendingAudit,undefined);assert.equal(publicStatus.lastFinding,undefined);assert.equal(publicStatus.lastStorefront,undefined);
    f.failAudit('');
    assert.equal(f.api.advanceMarketsIosMetadata_(now),true);
    assert.equal(calls,1);assert.equal(f.auditRows.length,2);
    assert.deepEqual(clone(f.auditRows[1]),pending);assert.equal(f.state('iOS').pendingAudit,undefined);assert.equal(f.state('iOS').complete,true);
    const entry=Object.fromEntries(f.auditRows[0].map((h,i)=>[h,f.auditRows[1][i]]));
    assert.equal(entry.CHECKED,2);assert.equal(entry.MATCHED,1);assert.equal(entry.MISSING,1);
    assert.equal(entry.WINDOW_STATUS,'END_OF_FEED');assert.equal(entry.FROM_PAGE,1);assert.equal(entry.TO_PAGE,1);
    assert.doesNotMatch(JSON.stringify(entry),/private-review-id|absent-review-id|Review private|Author|Reply/);
    assert.equal(f.api.advanceMarketsIosMetadata_(now),false);assert.equal(calls,1);
  }
});
