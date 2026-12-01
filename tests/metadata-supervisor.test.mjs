import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { clientScript } from './client-script.mjs';

const source=fs.readFileSync(new URL('../src/51_ReviewOperations.gs',import.meta.url),'utf8');
const keys={androidMetadata:'MARKETS_PLAY_METADATA_REFRESH',iosMetadata:'MARKETS_IOS_METADATA_REFRESH'};
const manual=id=>'MARKETS_REVIEW_MANUAL:'+id;
const retry=id=>'MARKETS_REVIEW_AUX_RETRY:'+id;
const pipelineKey='MARKETS_REVIEW_PIPELINE';
const leaseKey='MARKETS_REVIEW_WORKER_LEASE';
const dispatchKey='MARKETS_REVIEW_METADATA_DISPATCH';
const minute=60000;
function fixture(start='2026-12-01T09:00:00Z'){
  let time=Date.parse(start),uuid=0,locked=true;
  class Clock extends Date { constructor(...args){super(...(args.length?args:[time]));} static now(){return time;} }
  const store=new Map(),calls=[],triggers=[];
  const props={getProperty:k=>store.get(k)??null,setProperty:(k,v)=>store.set(k,String(v)),deleteProperty:k=>store.delete(k)};
  const format=(d,_tz,f)=>f==='yyyy-MM-dd'?d.toISOString().slice(0,10):f==='HHmm'?d.toISOString().slice(11,16).replace(':',''):d.toISOString().slice(11,16);
  const api=vm.createContext({Date:Clock,console:{warn(){},log(){},error(){}},MARKETS_CONFIG:{timeZone:'Europe/Madrid'},MARKETS_METADATA_AUDIT_VERSION:2,
    MARKETS_TRANSLATION_QUOTA_RETRY_KEY:'translationRetry',safeJsonParse_:s=>{try{return JSON.parse(s)}catch{return null;}},errorToString_:e=>e.message,
    Utilities:{formatDate:format,getUuid:()=>String(++uuid)},PropertiesService:{getScriptProperties:()=>props},
    LockService:{getScriptLock:()=>({tryLock:()=>locked,releaseLock(){}})},
    ScriptApp:{getProjectTriggers:()=>triggers,newTrigger:handler=>({timeBased:()=>({after:()=>({create:()=>{const id=String(++uuid);triggers.push({getHandlerFunction:()=>handler,getUniqueId:()=>id});}})})}),deleteTrigger:t=>{const i=triggers.indexOf(t);if(i>=0)triggers.splice(i,1);}},
    requireMarketsReviewOwner_:()=>({}),advanceMarketsReviewIndex_:()=>({complete:true}),advanceMarketsAndroidGeography_:()=>false,
    advanceMarketsFunctionalCatalog_:()=>false,collectMarketsReviews_:()=>{calls.push('capture');return {eligible:55,processed:0,deferred:true};},
    collectMarketsPlayReviews_:()=>({eligible:55,processed:0,deferred:true}),publishMarketsReviewSnapshot_:()=>{calls.push('publish');return {complete:true};},
    translateMarketsReviews_:()=>{calls.push('translate');return {eligible:10,checked:1,translated:1,failed:0,pending:9,complete:false};},
    processMarketsReviewAlerts_:()=>0});
  vm.runInContext(source,api);
  for(const id of Object.keys(keys)) api[id==='androidMetadata'?'advanceMarketsAndroidMetadata_':'advanceMarketsIosMetadata_']=(now,requested)=>{
    calls.push(id);const state=JSON.parse(store.get(keys[id])||'null')||{auditVersion:2,done:0,total:55};
    state.done++;state.complete=false;state.updatedAt=now.toISOString();store.set(keys[id],JSON.stringify(state));return true;
  };
  const set=(key,value)=>store.set(key,typeof value==='string'?value:JSON.stringify(value));
  const now=()=>new Clock();
  const metadata=()=>Array.from(api.marketsReviewMetadataTasks_(props,api.marketsReviewJobSettings_(props),now()),t=>t.id);
  const oldState=(id,done=1)=>set(keys[id],{auditVersion:2,done,total:55,complete:false,updatedAt:'2026-11-28T22:30:57Z'});
  const initPipeline=(stage=0)=>{const p=api.newMarketsReviewPipeline_(now().toISOString().slice(0,10));p.stage=stage;set(pipelineKey,p);return p;};
  return {api,store,props,calls,triggers,set,now,metadata,oldState,initPipeline,advance:ms=>{time+=ms;},lock:v=>{locked=v;}};
}

test('unfinished metadata resumes before 18:00; manual bypasses start time but not disabled, provider pause, live lease or retry',()=>{
  const f=fixture();assert.deepEqual(f.metadata(),[]);
  f.oldState('androidMetadata');assert.deepEqual(f.metadata(),['androidMetadata']);
  f.set(manual('iosMetadata'),f.now().toISOString());assert.deepEqual(f.metadata(),['iosMetadata','androidMetadata']);
  f.set('MARKETS_PLAY_REVIEW_PAUSE',String(f.now().getTime()+minute));assert.deepEqual(f.metadata(),['iosMetadata']);
  f.set(retry('iosMetadata'),{next:f.now().getTime()+2*minute});assert.deepEqual(f.metadata(),[]);
  f.advance(3*minute);assert.deepEqual(f.metadata(),['iosMetadata','androidMetadata']);
  f.set(keys.iosMetadata,{auditVersion:2,complete:false,runningUntil:f.now().getTime()+minute});assert.deepEqual(f.metadata(),['androidMetadata']);
  f.set('MARKETS_REVIEW_JOB_SETTINGS',{androidMetadata:{enabled:false,priority:6,time:'18:00',timeZone:'Europe/Madrid'}});assert.deepEqual(f.metadata(),[]);
});

test('daily completion does not restart before the next start hour or on idle turns',()=>{
  const f=fixture('2026-12-01T19:00:00Z');
  for(const id of Object.keys(keys))f.set(keys[id],{auditVersion:2,complete:true,completedDay:'2026-12-01',done:55,total:55});
  assert.deepEqual(f.metadata(),[]);f.advance(14*60*minute);assert.deepEqual(f.metadata(),[]);
  f.advance(10*60*minute);assert.deepEqual(f.metadata(),['androidMetadata','iosMetadata']);
});

test('protected turns alternate Android and iOS under sustained capture and publication contention',()=>{
  const f=fixture();f.initPipeline();f.oldState('androidMetadata');f.oldState('iosMetadata');
  f.api.marketsReviewSnapshotRefreshDue_=()=>true;
  for(let i=0;i<9;i++){f.api.advanceMarketsReviewPipeline_();f.advance(5*minute);}
  assert.deepEqual(f.calls,['androidMetadata','publish','capture','iosMetadata','publish','capture','androidMetadata','publish','capture']);
  assert.equal(JSON.parse(f.store.get(keys.androidMetadata)).done,3);
  assert.equal(JSON.parse(f.store.get(keys.iosMetadata)).done,2);
  assert.equal(JSON.parse(f.store.get(pipelineKey)).stage,0);
});

test('after captures finish, metadata gets a bounded turn every two normal supervisor intervals',()=>{
  const f=fixture();const p=f.initPipeline(5);p.jobs.find(j=>j.id==='translate').pending=9;f.set(pipelineKey,p);
  f.oldState('androidMetadata');f.oldState('iosMetadata');f.api.marketsReviewSnapshotRefreshDue_=()=>true;
  for(let i=0;i<6;i++){f.api.advanceMarketsReviewPipeline_();f.advance(5*minute);}
  assert.deepEqual(f.calls.filter(id=>id.endsWith('Metadata')),['androidMetadata','iosMetadata','androidMetadata']);
  assert.equal(f.calls.filter(id=>id==='publish').length,3);
});

test('an incomplete or manual metadata job advances even without a morning pipeline',()=>{
  const f=fixture('2026-12-01T03:00:00Z');f.oldState('androidMetadata');f.set(manual('iosMetadata'),f.now().toISOString());
  f.api.advanceMarketsReviewPipeline_();assert.deepEqual(f.calls,['iosMetadata']);assert.equal(f.store.has(manual('iosMetadata')),false);
  f.advance(5*minute);f.api.advanceMarketsReviewPipeline_();assert.deepEqual(f.calls,['iosMetadata','androidMetadata']);assert.equal(f.store.has(pipelineKey),false);
});

test('deferred or failed requests survive; the peer remains eligible and a successful checkpoint consumes the request',()=>{
  const f=fixture();f.set(manual('androidMetadata'),f.now().toISOString());f.set(manual('iosMetadata'),f.now().toISOString());
  f.api.advanceMarketsAndroidMetadata_=()=>null;
  const get=()=>Array.from(f.api.marketsReviewMetadataTasks_(f.props,f.api.marketsReviewJobSettings_(f.props),f.now()));
  assert.equal(f.api.runMarketsAuxiliaryTask_(f.props,get()[0]),false);assert.equal(f.store.has(manual('androidMetadata')),true);
  f.advance(minute);assert.equal(get()[0].id,'iosMetadata');assert.equal(f.api.runMarketsAuxiliaryTask_(f.props,get()[0]),true);
  assert.equal(f.store.has(manual('iosMetadata')),false);assert.equal(f.store.has(manual('androidMetadata')),true);
  assert.ok(JSON.parse(f.store.get(dispatchKey)).androidMetadata>0);
  f.api.advanceMarketsAndroidMetadata_=()=>{throw Error('HTTP 503');};f.advance(minute);
  assert.equal(f.api.runMarketsAuxiliaryTask_(f.props,get().find(t=>t.id==='androidMetadata')),false);
  assert.ok(JSON.parse(f.store.get(retry('androidMetadata'))).next>f.now().getTime());assert.equal(f.store.has(manual('androidMetadata')),true);
});

test('freshness probe is not executed when publication is excluded; failure does not abort scheduling',()=>{
  const f=fixture();f.oldState('androidMetadata');let probes=0;
  f.api.marketsReviewSnapshotRefreshDue_=()=>{probes++;throw Error('sheet unavailable');};
  assert.deepEqual(Array.from(f.api.marketsReviewAuxiliaryTasks_(f.props,{},f.now(),1,true,false),t=>t.id),[]);assert.equal(probes,0);
  const tasks=Array.from(f.api.marketsReviewAuxiliaryTasks_(f.props,{},f.now(),Infinity,false,false),t=>t.id);
  assert.ok(tasks.includes('androidMetadata'));assert.ok(tasks.includes('publish'));assert.equal(probes,1);
});

test('a long incomplete publication does not launch a second heavyweight stage in the same worker',()=>{
  const f=fixture();f.initPipeline();f.api.marketsReviewSnapshotRefreshDue_=()=>true;
  f.api.publishMarketsReviewSnapshot_=()=>{f.calls.push('publish');f.advance(75_000);return {complete:false};};
  f.api.advanceMarketsReviewPipeline_();assert.deepEqual(f.calls,['publish']);assert.ok(f.store.has(retry('publish')));
});

test('worker execution lease survives missing trigger records, blocks overlaps and recovers after expiry',()=>{
  const f=fixture();f.set(leaseKey,{id:'old',until:f.now().getTime()+minute});
  f.api.superviseMarketsReviews_();assert.equal(f.triggers.length,0);
  f.api.advanceMarketsScheduledOperations_=()=>{f.calls.push('scheduled');return true;};
  f.api.runMarketsReviewWorker_();assert.deepEqual(f.calls,[]);assert.equal(JSON.parse(f.store.get(leaseKey)).id,'old');
  f.advance(2*minute);f.api.superviseMarketsReviews_();assert.equal(f.triggers.length,1);
  f.api.runMarketsReviewWorker_({triggerUid:f.triggers[0].getUniqueId()});assert.deepEqual(f.calls,['scheduled']);assert.equal(f.store.has(leaseKey),false);assert.equal(f.triggers.length,0);
  f.api.advanceMarketsScheduledOperations_=()=>{throw Error('worker failure');};assert.throws(()=>f.api.runMarketsReviewWorker_(),/worker failure/);assert.equal(f.store.has(leaseKey),false);
});

test('admin renders an actual wait or retry rather than an animated execution for queued jobs',()=>{
  const app=clientScript(fs.readFileSync(new URL('../src/App.html',import.meta.url),'utf8'));
  const source=app.slice(app.indexOf('    function renderAdminJobs('),app.indexOf('    function renderAdminJobSettings('));
  const root={},ctx=vm.createContext({U:{esc:String},integer:String,dateTimeLabel:String,$:()=>root,renderAdminJobSettings(){}});vm.runInContext(source,ctx);
  const future=Date.now()+minute;
  ctx.renderAdminJobs({operations:{owner:true,config:{},queuedJobs:['androidMetadata','iosMetadata'],androidMetadata:{queuedAt:'2026-12-01T08:30:00Z',pauseUntil:future,retryAt:future},iosMetadata:{queuedAt:'2026-12-01T08:30:00Z'}}},[]);
  assert.match(root.innerHTML,/En pausa por Google Play/);assert.match(root.innerHTML,/En cola/);assert.match(root.innerHTML,/Solicitud registrada/);
  assert.doesNotMatch(root.innerHTML,/<progress aria-label="Refresco de metadatos (Android|iOS)"/);assert.match(root.innerHTML,/Sin recorrido iniciado/);
});
