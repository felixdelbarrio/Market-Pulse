// Replaces the retired review-NPS mode tests at the same path so updating
// files in place cannot leave a second suite testing the obsolete contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { clientScript } from './client-script.mjs';
import { reviewSource } from './review-insights-source.mjs';

const source=name=>fs.readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
function runtime(){
  const properties=new Map(),api=vm.createContext({console:{warn(){},log(){}},MARKETS_WEB:{countryCodes:['ES','MX','TR']},
    MARKETS_CONFIG:{timeZone:'Europe/Madrid'},safeJsonParse_:s=>{try{return JSON.parse(s)}catch{return null;}},
    Utilities:{formatDate:()=> '2026-11-25',DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(_,v)=>createHash('sha256').update(v).digest(),base64EncodeWebSafe:v=>Buffer.from(v).toString('base64url')},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k)??null,setProperty:(k,v)=>properties.set(k,v),getProperties:()=>Object.fromEntries(properties)})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}});
  for(const name of ['54_Reviews.gs','52_ReviewInsights.gs'])vm.runInContext(reviewSource(name),api);
  return {api,properties};
}
const mk=(key,rating,extra={})=>({key,date:'2026-11-03',rating,countries:['ES'],platform:'Android',entities:['BBVA Empresas'],blocks:['03','04'],relevance:'BUSINESS',attributionMethod:'single_storefront',original:'Sample '+key,...extra});
const rows=[mk('direct-p',5),mk('direct-n',4,{relevance:'NONE'}),mk('direct-d',1),
  mk('inferred-p',5,{attributionMethod:'review_evidence_inferred'}),mk('validated-d',2,{attributionMethod:'review_evidence_validated'}),
  mk('inferred-n',4,{attributionMethod:'review_evidence_inferred',relevance:'NONE'}),
  mk('ios',5,{platform:'iOS'}),mk('mx',3,{countries:['MX']}),mk('ambiguous',1,{countries:['UNKNOWN'],attributionMethod:'multi_storefront_ambiguous'}),
  mk('oct',5,{date:'2026-10-15'}),mk('future',5,{date:'2026-12-01'}),mk('outside',4,{date:'2026-04-30'}),
  mk('rival',1,{entities:['Banco Rival']}),mk('bad',0),
  mk('multi-entity',4,{entities:['BBVA Empresas','Banco Rival'],listings:[{country:'ES',entity:'Banco Rival'},{country:'MX',entity:'BBVA Empresas'}]}),
  mk('duplicate-listing',5,{listings:[{country:'ES',entity:'BBVA Empresas'},{country:'ES',entity:'BBVA Empresas'}]})];
const window={start:'2026-06-01',recent:'2026-11-01',end:'2026-11-25'};
const scope={country:'ES',platform:'ALL',entity:'BBVA Empresas',analysisMonth:'2026-11'};
const november=(points,platform='Android')=>points.find(p=>p.month==='2026-11'&&p.platform===platform&&p.country==='ES');
const values=p=>[p.promoters,p.neutral,p.detractors,p.total,...p.percentages];

test('one compact cube separates geography evidence, audience, platform, entity and calendar month; counts are not block assignments',()=>{
  const {api}=runtime(),mix=api.buildMarketsMonthlyReviewMix_(rows,'2026-05-01',window.end);
  const select=extra=>api.selectMarketsMonthlyReviewMix_(mix,api.normalizeMarketsReviewFilters_({...scope,...extra}),window);
  assert.deepEqual(values(november(select({inferGeography:'YES'}))),[3,2,2,7,43,29,29]);
  assert.deepEqual(values(november(select({inferGeography:'NO'}))),[2,1,1,4,50,25,25]);
  assert.deepEqual(values(november(select({audience:'BEI',inferGeography:'YES'}))),[3,0,2,5,60,0,40]);
  assert.deepEqual(values(november(select({audience:'BEI',inferGeography:'NO'}))),[2,0,1,3,67,0,33]);
  assert.deepEqual(values(november(select({inferGeography:'NO'}),'iOS')),[1,0,0,1,100,0,0]);
  const global=select({country:'ALL'});
  assert.ok(global.some(p=>p.country==='MX'&&p.detractors===1));assert.ok(!global.some(p=>p.country==='UNKNOWN'));
  assert.deepEqual(values(november(select({entity:'Banco Rival'}))),[0,1,1,2,0,50,50]);
  assert.deepEqual(plain(select({platform:'Huawei'})),[]);assert.ok(select({}).some(p=>p.month==='2026-10'));
  assert.ok(select({}).every(p=>p.month<='2026-11'&&p.month>='2026-06'&&p.total===p.promoters+p.neutral+p.detractors&&p.percentages.every((v,i)=>v===Math.round(100*[p.promoters,p.neutral,p.detractors][i]/p.total))));
  assert.ok(!JSON.stringify(mix).includes('Sample '));assert.ok(!JSON.stringify(mix).includes('direct-p'));
});

test('empty samples are absent, real zeros are retained, and malformed published counts fail closed',()=>{
  const {api}=runtime();const mix=api.buildMarketsMonthlyReviewMix_([mk('a',5)],'2026-06-01',window.end);
  const point=november(api.selectMarketsMonthlyReviewMix_(mix,scope,window));assert.deepEqual(values(point),[1,0,0,1,100,0,0]);
  assert.deepEqual(plain(api.selectMarketsMonthlyReviewMix_(mix,{...scope,country:'TR'},window)),[]);
  for(const invalid of [-1,0.5,null]){const corrupt=plain(mix);corrupt.groups[0][7]=invalid;assert.equal(api.selectMarketsMonthlyReviewMix_(corrupt,scope,window),null);}
  for(let a=0;a<15;a++)for(let b=0;b<15;b++)for(let c=0;c<15;c++)if(a+b+c){
    const percentages=api.marketsMonthlyReviewMixPercentages_([a,b,c]);assert.deepEqual(plain(percentages),[a,b,c].map(n=>Math.round(100*n/(a+b+c))));
    for(const [i,n] of [a,b,c].entries())assert.ok(Math.abs(percentages[i]-100*n/(a+b+c))<=.5);
  }
});

test('retired controls, endpoints, ranking, charts and frontend requests are absent; segment definitions survive',()=>{
  const {api}=runtime();assert.equal(typeof api.getMarketsReviewNps,'undefined');assert.equal(typeof api.getMarketsReviewRanking,'undefined');
  assert.equal(typeof api.readMarketsReviewNpsEnabled_,'undefined');assert.equal(typeof api.countMarketsReviewNps_,'undefined');
  for(const name of ['00_Config.gs','40_Sheets.gs','51_ReviewOperations.gs','54_Reviews.gs','58_Admin.gs','60_WebApp.gs','App.html','Charts.html','Domain.html','Index.html','DesignSystem.html','ReviewChartStyles.html'])
    assert.doesNotMatch(source(name),/REVIEW_NPS_ENABLED|reviewNpsEnabled|review:nps|review:ranking|annual-nps|monthly-nps|\bNPS\b/i,name);
  assert.deepEqual(plain(vm.runInContext('MARKETS_DEFAULT_REVIEW_SEGMENTS.map(s=>s.stars)',api)),[[1,2,3],[4],[5]]);
  assert.equal(api.queueMarketsReviewSnapshotRefresh_(scope,window,'nps'),false);
  assert.equal(api.queueMarketsReviewSnapshotRefresh_(scope,window,'ranking'),false);
});

test('retired setting does not mutate production control; old requested scopes are ignored and the existing queue stays bounded',()=>{
  const {api,properties}=runtime();
  properties.set('MARKETS_REVIEW_REQUESTED_SCOPES',JSON.stringify([{id:'old',operation:'nps',requestedAt:Date.now()}]));
  const queue=api.queueMarketsReviewSnapshotRefresh_;
  assert.equal(queue({...scope,audience:'BEI'},window,'analytics'),true);assert.equal(queue({...scope,audience:'BEI'},window,'analytics'),true);
  let requests=JSON.parse(properties.get('MARKETS_REVIEW_REQUESTED_SCOPES'));assert.equal(requests.length,1);
  assert.equal(queue({...scope,audience:'BEI',inferGeography:'NO'},window,'analytics'),true);
  requests=JSON.parse(properties.get('MARKETS_REVIEW_REQUESTED_SCOPES'));assert.equal(requests.length,2);assert.notEqual(requests[0].id,requests[1].id);
  for(let i=1;i<=12;i++)queue({...scope,analysisMonth:'2026-'+String(i).padStart(2,'0'),audience:'BEI'},window,'analytics');
  requests=JSON.parse(properties.get('MARKETS_REVIEW_REQUESTED_SCOPES'));assert.equal(requests.length,8);assert.ok(requests.every(r=>r.operation==='analytics'));
});

test('warm and interactive requests use the same normalized scope including inference; switching filters never shares the wrong response',async()=>{
  const app=clientScript(source('App.html'));
  const section=(start,end)=>{const a=app.indexOf(start),b=app.indexOf(end,a);assert.ok(a>=0&&b>a);return app.slice(a,b)};
  const calls=[],scopeA={country:'ES',platform:'ALL',entity:'BBVA Empresas',analysisMonth:'2026-11',inferGeography:'YES',audience:'BEI'},scopeB={...scopeA,inferGeography:'NO'};
  const sandbox={state:{view:'evolution'},trackUsage(){},callServer:(method,scope,prefetch)=>new Promise(resolve=>calls.push({method,scope,prefetch,resolve}))};
  vm.runInNewContext(section('    const reviewRequests=','    function trackReady(')+'\nthis.testAPI={fetchReviewData,reviewResponseKey};',sandbox);
  const t=sandbox.testAPI,p=t.fetchReviewData('review:analytics',scopeA,true),same=t.fetchReviewData('review:analytics',{...scopeA}),direct=t.fetchReviewData('review:analytics',scopeB);
  assert.equal(calls.length,2);assert.notEqual(t.reviewResponseKey('review:analytics',scopeA),t.reviewResponseKey('review:analytics',scopeB));
  calls[1].resolve({reviewMix:{freshness:'fresh',points:[{total:4}]}});calls[0].resolve({reviewMix:{freshness:'fresh',points:[{total:7}]}});
  assert.equal((await p).reviewMix.points[0].total,7);assert.equal((await same).reviewMix.points[0].total,7);assert.equal((await direct).reviewMix.points[0].total,4);
  assert.equal((await t.fetchReviewData('review:analytics',scopeB)).reviewMix.points[0].total,4);assert.equal(calls.length,2);
  // The actual idle prefetch calls the same scope builder as loadMonthlyReviews.
  const timers=[],warm=[];
  const ctx={navigator:{},document:{visibilityState:'visible'},activeRpc:0,window:{setTimeout:fn=>timers.push(fn)},state:{evolutionApp:'BBVA Empresas',periodYear:'2026',periodMonth:'11'},appLanguage:'tr',monthlyFilters:{audience:'BEI',inferGeography:'NO'},selection:()=>({country:'MX',platform:'ALL'}),fetchTrends:()=>Promise.resolve([]),trendRequest:()=>({}),cachedTrendRows:()=>[{}],withPublishedRatings:r=>r,D:{trendRows:r=>r,periodModel:()=>({period:'2026-11'})},reviewDates:()=>({end:'2026-11-25'}),reviewScope:()=>({country:'MX',segment:'PROMOTER'}),reviewPage:0,annualScope:()=>({country:'ES',year:'2026'}),analyticsEntity:'BBVA Empresas',heatmapSegment:'DETRACTOR',annualIndicatorsRequest:s=>s,fetchReviewData:(m,s,p)=>{warm.push([m,plain(s),p]);return Promise.resolve(null)}};
  vm.runInNewContext(section('    function monthlyReviewScope(','    let monthlyVoiceCache,')+section('    function warmViewsAfterBootstrap(','    function validateReviewDates(')+'\nwarmViewsAfterBootstrap();',ctx);
  for(let i=0;timers.length&&i<10;i++){timers.shift()();await new Promise(r=>setImmediate(r));}
  assert.deepEqual(warm.find(([m,s])=>m==='review:analytics'&&s.panel==='monthly'),['review:analytics',plain(ctx.monthlyReviewScope('2026-11')),true]);
  assert.deepEqual(warm.find(([m,s])=>m==='review:analytics'&&s.panel==='voice'),['review:analytics',plain(ctx.monthlyMixScope('2026-11')),true]);
  assert.ok(warm.findIndex(([,s])=>s.panel==='voice')<warm.findIndex(([,s])=>s.panel==='monthly'));
  assert.equal(ctx.monthlyReviewScope('2026-11').inferGeography,'NO');assert.ok(warm.every(([m])=>['review:analytics','review:page'].includes(m)));
});

test('monthly table retains counts only and the functional block export shares its column definition',()=>{
  const app=source('App.html');assert.match(app,/const reviewGapColumns=\[/);
  assert.match(app,/reviewGapColumns\.map\(column=>column\.label\),data\.deltas\.map\(row=>reviewGapColumns\.map\(column=>column\.value\(row\)\)\)/);
  const {api}=runtime(),data=api.summarizeMarketsReviewAnalytics_(rows.filter(r=>r.rating>0),{general:'Generalista','03':'Pagos','04':'Otros'},scope,window,window,true);
  assert.equal(data.nps,undefined);assert.equal(data.monthly,undefined);assert.ok(data.deltas.every(d=>d.total===d.promoters+d.neutral+d.detractors));
});

test('prefetch and inferred/direct queries share one immutable aggregate; stale and incompatible publications fail closed',()=>{
  const {api,properties}=runtime();
  const end='2026-11-25',versions=['g1','f1','catalog'], mix=api.buildMarketsMonthlyReviewMix_(rows,'2026-05-01',end),cache=new Map();
  const manifest={schema:15,end,publishedAt:new Date().toISOString(),versions,audienceVersion:vm.runInContext('MARKETS_REVIEW_AUDIENCE_VERSION',api),hasMonthlyReviewMix:true,files:{MIX:'mix-1'}};
  const pointer='MARKETS_REVIEW_SNAPSHOT_POINTER';properties.set(pointer,JSON.stringify(manifest));properties.set('MARKETS_REVIEWS_GENERATION','g1');
  api.marketsReviewWindow_=()=>({end});let reads=0;
  api.readMarketsReviewSnapshotShard_=(_m,country)=>{assert.equal(country,'MIX');reads++;return {'voice:MIX':mix};};
  api.readMarketsWebCache_=(key,builder)=>{if(!cache.has(key)){const value=builder();if(value!==undefined)cache.set(key,value);}return cache.get(key);};
  const timing={reviewContract:api.marketsReviewDigest_(['analytics',versions.slice(1)])};
  const read=(extra={},prefetch=false,t=timing)=>api.readMarketsMonthlyReviewMix_({getId:()=> 'ss'},api.normalizeMarketsReviewFilters_({...scope,...extra}),window,t,prefetch,Object.fromEntries(properties));
  const warm=read({},true);assert.equal(warm.freshness,'fresh');assert.equal(warm.cacheSource,'snapshot');assert.equal(reads,1);
  assert.equal(read({inferGeography:'NO'}).cacheSource,'L1');assert.equal(november(read({inferGeography:'NO'}).points).total,4);
  assert.equal(november(read({inferGeography:'YES'}).points).total,7);assert.equal(reads,1);
  assert.equal(november(read({audience:'BEI'}).points).total,5);assert.equal(reads,1);
  properties.set('MARKETS_REVIEWS_GENERATION','g2');assert.equal(read().freshness,'stale');assert.equal(read({strictFreshness:true}),null);
  assert.equal(read({},false,{reviewContract:'incompatible'}),null);
  properties.set(pointer,JSON.stringify({...manifest,hasMonthlyReviewMix:false}));assert.equal(read(),null);assert.equal(reads,1);
});

test('voice panel reads only the immutable mix before any functional analytics, shares prewarm across filters and defers safely',()=>{
  const {api,properties}=runtime();
  const end=window.end, ss={getId:()=> 'ss'}, versions=['g1','f1','catalog'];
  properties.set('MARKETS_REVIEWS_GENERATION','g1');properties.set('MARKETS_FUNCTIONAL_REVISION','f1');
  Object.assign(api,{currentMarketsUserEmail_:()=> 'reader@example.test',openMarketsSpreadsheet_:()=>ss,
    readAppCatalog_:()=>[],marketsReviewCatalogVersion_:()=> 'catalog',marketsAudienceCatalog_:()=>({revision:''}),
    marketsReviewWindow_:()=>({end}),queryMarketsReviews_:()=>{throw Object.assign(new Error('Unavailable live source in fixture'),{code:'REVIEW_READ_BUDGET'})},
    readMarketsReviewCache_:()=>assert.fail('functional aggregation must not block voice')});
  const manifest={schema:15,end,publishedAt:new Date().toISOString(),versions,
    audienceVersion:vm.runInContext('MARKETS_REVIEW_AUDIENCE_VERSION',api),hasMonthlyReviewMix:true,files:{MIX:'mix-1'}};
  const pointer='MARKETS_REVIEW_SNAPSHOT_POINTER', mix=api.buildMarketsMonthlyReviewMix_(rows,'2026-05-01',end),cache=new Map();
  let reads=0,contended=false;
  api.readMarketsReviewSnapshotShard_=(_m,country)=>{assert.equal(country,'MIX');reads++;return {'voice:MIX':mix};};
  api.readMarketsWebCache_=(key,builder,_max,timing,coordinate)=>{assert.equal(coordinate,!key.startsWith('market-review-mix-direct-v2:')||coordinate===true);if(cache.has(key))return cache.get(key);if(contended&&coordinate){timing.sharedBuildPending=true;return undefined}const value=builder();if(value!==undefined)cache.set(key,value);return value;};
  const get=(extra={},prefetch=false)=>api.getMarketsReviewAnalytics({...scope,panel:'voice',...extra},prefetch);
  assert.equal(get({},true),null);assert.equal(reads,0);assert.equal(properties.has('MARKETS_REVIEW_MANUAL:publish'),false);
  properties.set(pointer,JSON.stringify(manifest));
  const warm=get({},true);assert.equal(warm.timing.panel,'voice');assert.equal(warm.timing.publishedAt,manifest.publishedAt);assert.equal(warm.timing.cacheSource,'snapshot');assert.equal(warm.deltas,undefined);assert.equal(warm.examples,undefined);
  assert.deepEqual(values(november(warm.reviewMix.points)),[3,2,2,7,43,29,29]);
  const direct=get({inferGeography:'NO'});assert.equal(direct.timing.cacheSource,'L1');assert.deepEqual(values(november(direct.reviewMix.points)),[2,1,1,4,50,25,25]);assert.equal(reads,1);
  assert.deepEqual(plain(get({platform:'Huawei'}).reviewMix.points),[]);assert.equal(reads,1);
  assert.throws(()=>get({rating:'5'}),/Filtros/);assert.throws(()=>get({segment:'DETRACTOR'}),/Filtros/);assert.throws(()=>get({country:'UNKNOWN'}),/Filtros/);assert.throws(()=>get({analysisMonth:'2026-12'}),/Filtros/);
  cache.clear();contended=true;const pending=get();assert.equal(pending.reviewPending,true);assert.equal(pending.pendingReason,'shared-build');assert.equal(pending.reviewMix,undefined);assert.equal(properties.has('MARKETS_REVIEW_MANUAL:publish'),false);
  contended=false;properties.set('MARKETS_REVIEWS_GENERATION','g2');const stale=get();assert.equal(stale.reviewMix.freshness,'stale');assert.equal(stale.timing.asOf,end);assert.ok(properties.has('MARKETS_REVIEW_MANUAL:publish'));assert.throws(()=>get({strictFreshness:true}),/se está publicando/);
  properties.delete('MARKETS_REVIEW_MANUAL:publish');properties.set('MARKETS_FUNCTIONAL_REVISION','f2');const incompatible=get();assert.equal(incompatible.reviewPending,true);assert.equal(incompatible.reviewMix,undefined);assert.ok(properties.has('MARKETS_REVIEW_MANUAL:publish'));assert.equal(properties.has('MARKETS_REVIEW_REQUESTED_SCOPES'),false);
});

test('functional monthly response is independent of the mix, including the pending path',()=>{
  const {api}=runtime();const ss={getId:()=> 'ss'};
  Object.assign(api,{currentMarketsUserEmail_:()=> 'reader@example.test',openMarketsSpreadsheet_:()=>ss,marketsReviewWindow_:()=>({end:window.end}),
    readMarketsMonthlyReviewMix_:()=>assert.fail('monthly blocks must not read the voice shard'),localizeMarketsReviewTopics_:(_ss,data)=>data});
  let response={reviewPending:true,retryAfterMs:30000};
  api.readMarketsReviewCache_=()=>response;
  assert.equal(api.getMarketsReviewAnalytics({...scope,panel:'monthly'}).reviewPending,true);
  response={window,topics:{},deltas:[],recentTotal:0,examples:[],annual:null};
  const ready=api.getMarketsReviewAnalytics({...scope,panel:'monthly'});assert.equal(ready.recentTotal,0);assert.equal(ready.reviewMix,undefined);
});

// A production deployment may have a verified analytical source but no newly
// introduced MIX shard yet. Model the exact calendar rollover (Dec 1) without
// changing the publisher or relying on a Sheet scan.
function rolloverVoiceFixture(end='2026-11-30') {
  const {api,properties}=runtime();
  const ss={getId:()=> 'ss'}, versions=['g1','f1','catalog'], cache=new Map(), files=new Map(), reads=[];
  const sourcePointer='MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER';
  const today='2026-12-01';
  properties.set('MARKETS_REVIEWS_GENERATION','g1');properties.set('MARKETS_FUNCTIONAL_REVISION','f1');
  Object.assign(api,{currentMarketsUserEmail_:()=> 'reader@example.test',openMarketsSpreadsheet_:()=>ss,
    readAppCatalog_:()=>[],marketsReviewCatalogVersion_:()=> 'catalog',marketsAudienceCatalog_:()=>({revision:''}),
    marketsReviewWindow_:()=>({end:today}),queryMarketsReviews_:()=>{throw Object.assign(new Error('Unavailable live source in fixture'),{code:'REVIEW_READ_BUDGET'})},
    readMarketsReviewCache_:()=>assert.fail('functional aggregation must not block voice')});
  const item=(key,day,rating,extra={})=>mk(key,rating,{date:day,listings:[{country:'ES',entity:'BBVA Empresas'}],...extra});
  const es=[item('july','2026-07-07',5,{platform:'iOS'}),item('aug','2026-08-03',4),item('sep','2026-09-10',1),
    item('oct','2026-10-19',5),item('nov-p','2026-11-01',5),item('nov-n','2026-11-09',4,{relevance:'NONE'}),
    item('nov-d','2026-11-20',1),item('nov-i','2026-11-20',5,{attributionMethod:'review_evidence_inferred'}),
    item('nov-v','2026-11-25',2,{attributionMethod:'review_evidence_validated'}),
    item('outside','2026-06-30',1),item('rival','2026-11-22',4,{entities:['Banco Rival'],listings:[{country:'ES',entity:'Banco Rival'}]})];
  const mx=[item('mx','2026-09-07',3,{countries:['MX'],listings:[{country:'MX',entity:'BBVA Empresas'}]})];
  const audienceVersion=vm.runInContext('MARKETS_REVIEW_AUDIENCE_VERSION',api);
  const manifest={schema:15,end,publishedAt:new Date().toISOString(),versions,audienceVersion,hasGeographyAttribution:true,files:{},
    analyticsSources:{schema:1,start:'2025-01-01',end,countries:['ES','MX','TR','UNKNOWN'],partitions:{},topics:{general:'Generalista'},complete:false}};
  function partition(country,year,records,target=manifest) {
    const key='source-'+country+'-'+year+'-0',id=key+'-'+target.publishedAt;
    if(!records.length){target.analyticsSources.partitions[country+':'+year]=[];return;}
    target.files[key]=id;files.set(id,records);
    const dates=records.map(row=>row.date).sort();
    target.analyticsSources.partitions[country+':'+year]=[[dates[0],dates.at(-1),JSON.stringify(records).length,records.length]];
  }
  partition('ES',2026,es);partition('MX',2026,mx);
  const publish=()=>properties.set(sourcePointer,JSON.stringify(manifest));publish();
  api.readMarketsReviewSnapshotShard_=(m,key)=>{reads.push(key);return files.get(m.files[key])??null;};
  api.readMarketsWebCache_=(key,builder)=>{if(!cache.has(key)){const value=builder();if(value!==undefined)cache.set(key,value);}return cache.get(key);};
  const get=(extra={},prefetch=false)=>api.getMarketsReviewAnalytics({...scope,analysisMonth:'2026-12',panel:'voice',...extra},prefetch);
  return {api,properties,ss,manifest,sourcePointer,es,mx,cache,files,reads,partition,publish,get};
}

test('December with no MIX and no December reviews recovers July–November from the compatible November source; toggling filters reuses one compact cache',()=>{
  const f=rolloverVoiceFixture();
  assert.equal(f.get({},true),null);assert.equal(f.reads.length,0);assert.equal(f.properties.has('MARKETS_REVIEW_MANUAL:publish'),false);
  const first=f.get();assert.ok(first.reviewMix);assert.equal(first.reviewMix.asOf,'2026-11-30');assert.equal(first.reviewMix.freshness,'stale');assert.equal(first.reviewMix.partial,false);
  assert.equal(first.timing.cacheSource,'analytic-source');assert.deepEqual(f.reads,['source-ES-2026-0']);
  assert.deepEqual([...new Set(first.reviewMix.points.map(p=>p.month))].sort(),['2026-07','2026-08','2026-09','2026-10','2026-11']);
  const expected=f.api.selectMarketsMonthlyReviewMix_(f.api.buildMarketsMonthlyReviewMix_(f.es,'2026-07-01','2026-11-30'),scope,{start:'2026-07-01'});
  assert.deepEqual(plain(first.reviewMix.points),plain(expected));
  assert.deepEqual(values(november(first.reviewMix.points)),[2,1,2,5,40,20,40]);
  const direct=f.get({inferGeography:'NO'});assert.deepEqual(values(november(direct.reviewMix.points)),[1,1,1,3,33,33,33]);
  const bei=f.get({audience:'BEI',inferGeography:'NO'});assert.deepEqual(values(november(bei.reviewMix.points)),[1,0,1,2,50,0,50]);
  assert.deepEqual(values(november(f.get({audience:'BEI'}).reviewMix.points)),[2,0,2,4,50,0,50]);
  assert.equal(f.reads.length,1);assert.equal(bei.timing.cacheSource,'L1');assert.equal(f.get({},true).timing.cacheSource,'L1');
  assert.ok(f.properties.has('MARKETS_REVIEW_MANUAL:publish'));
  for(const payload of f.cache.values()){assert.doesNotMatch(JSON.stringify(payload),/Sample |nov-p|original/);}
});

test('current source with empty current month is valid; missing territorial partitions remain partial, never inferred zeros',()=>{
  const f=rolloverVoiceFixture('2026-12-01');
  const full=f.get({strictFreshness:true});assert.equal(full.reviewMix.freshness,'fresh');assert.ok(full.reviewMix.points.every(p=>p.month<'2026-12'));
  const empty=f.get({platform:'Huawei'});assert.equal(empty.reviewMix.partial,false);assert.deepEqual(plain(empty.reviewMix.points),[]);
  const missing=f.get({country:'TR'});assert.equal(missing.reviewPending,true);assert.equal(missing.reviewMix,undefined);
  const global=f.get({country:'ALL'});assert.equal(global.reviewMix.partial,true);assert.equal(global.reviewMix.freshness,'stale');
  assert.deepEqual([...new Set(global.reviewMix.points.map(p=>p.country))].sort(),['ES','MX']);
  assert.throws(()=>f.get({country:'ALL',strictFreshness:true}),/se está publicando/);
  f.partition('TR',2026,[]);f.publish();
  const completed=f.get({country:'ALL'});assert.equal(completed.reviewMix.partial,false);assert.equal(completed.reviewMix.freshness,'fresh');
  assert.notEqual(completed.reviewMix.coverageKey,global.reviewMix.coverageKey);assert.equal(f.reads.length,2);
});

test('missing or incompatible source remains pending; primary MIX takes precedence and no historical partitions are read on its healthy path',()=>{
  const f=rolloverVoiceFixture('2026-12-01');
  f.properties.set('MARKETS_FUNCTIONAL_REVISION','f2');assert.equal(f.get().reviewPending,true);assert.equal(f.reads.length,0);
  f.properties.set('MARKETS_FUNCTIONAL_REVISION','f1');
  f.manifest.publishedAt=new Date(Date.now()-8*86400000).toISOString();f.manifest.versions[0]='old';f.publish();
  assert.equal(f.get().reviewPending,true);assert.equal(f.reads.length,0);
  const compact={schema:15,end:'2026-12-01',publishedAt:new Date().toISOString(),versions:['g1','f1','catalog'],audienceVersion:f.manifest.audienceVersion,hasMonthlyReviewMix:true,files:{MIX:'compact'}};
  f.properties.set('MARKETS_REVIEW_SNAPSHOT_POINTER',JSON.stringify(compact));
  f.files.set('compact',{'voice:MIX':f.api.buildMarketsMonthlyReviewMix_(f.es,'2026-07-01',compact.end)});
  const healthy=f.get({},true);assert.equal(healthy.reviewMix.freshness,'fresh');assert.equal(healthy.timing.cacheSource,'snapshot');assert.deepEqual(f.reads,['MIX']);
  assert.equal(f.get({inferGeography:'NO'}).timing.cacheSource,'L1');assert.deepEqual(f.reads,['MIX']);
});

test('cold source recovery is bounded and does not misreport an oversized or damaged partition as empty',()=>{
  const f=rolloverVoiceFixture();
  const key='source-ES-2026-0',descriptor=f.manifest.analyticsSources.partitions['ES:2026'][0];
  f.manifest.analyticsSources.partitions['ES:2026']=[0,1,2].map(i=>{f.manifest.files['source-ES-2026-'+i]='oversized-'+i;return [descriptor[0],descriptor[1],4000000,descriptor[3]];});f.publish();
  assert.equal(f.get().reviewPending,true);assert.equal(f.reads.length,0);
  f.manifest.analyticsSources.partitions['ES:2026']=[descriptor];f.manifest.files[key]='damaged';f.publish();
  assert.equal(f.get().reviewPending,true);assert.deepEqual(f.reads,[key]);assert.equal(f.cache.size,0);
});

// A production-shaped read of MARKET_REVIEWS, not a stubbed aggregate. The
// closed-month counts mirror the audited sample, but review IDs/text are synthetic.
function directVoiceFixture(){
  const {api,properties}=runtime();
  const catalog=[{appKey:'ios-es',platform:'iOS',countryCode:'ES',appId:'123',appName:'BBVA',isBbva:true},
    {appKey:'android-es',platform:'Android',countryCode:'ES',packageName:'shared',appName:'BBVA',isBbva:true},
    {appKey:'android-mx',platform:'Android',countryCode:'MX',packageName:'shared',appName:'BBVA',isBbva:true},
    {appKey:'ios-rival',platform:'iOS',countryCode:'ES',appId:'456',appName:'Banco Rival',isBbva:false}];
  const raw=[];let serial=0;
  const add=(app,country,date,rating,text='No puedo acceder a mi cuenta de empresa',extra={})=>{
    const id=String(++serial),key='key-'+id;
    const row=[key,app.appKey,country,app.platform,app.appId||app.packageName,id,date,rating,'','',text,'','','','',''];
    Object.entries(extra).forEach(([index,value])=>row[Number(index)]=value);raw.push(row);return row;
  };
  const expected=[[0,1,7],[3,0,1],[2,0,1],[1,0,3],[1,0,2]];
  for(const [index,counts] of expected.entries())for(const [segment,count] of counts.entries())for(let j=0;j<count;j++){
    add(catalog[0],'ES',`2026-${String(7+index).padStart(2,'0')}-${String(2+j).padStart(2,'0')}`,[5,4,1][segment],j===0&&segment===0?'mi cuenta personal':'No puedo entrar en la cuenta de mi empresa');
  }
  // Duplicate same store/review identity, not a second review.
  raw.push([...raw[0]]);raw.at(-1)[0]='duplicate';
  add(catalog[0],'ES','2026-06-15',5);
  add(catalog[0],'ES','2026-05-15',4);
  add(catalog[0],'ES','2026-04-15',1);
  add(catalog[1],'ES','2026-11-07',5);
  const inferred=add(catalog[1],'ES,MX','2026-11-08',1);
  add(catalog[2],'MX','2026-11-09',4);
  add(catalog[1],'ES,MX','2026-11-10',5); // no attributable geography
  add(catalog[3],'ES','2026-11-11',5);
  add(catalog[0],'ES','2026-12-02',5); // beyond the actual capture date
  const header=['review_key','app_key','country_code','platform','store_id','review_id','updated_at','rating','version','title','original','es','en','tr','captured_at','store_metadata'];
  let reads=0,rawScans=0,queries=0,fail=false,mutate=false;
  const sheet={getLastRow:()=>raw.length+1,getLastColumn:()=>16,getRange:(row,col,height=1,width=1)=>({getValue:()=>header[col-1],getValues:()=>{
    if(row===1)return [header.slice(col-1,col-1+width)];
    reads++;if(row===2&&height===raw.length&&width===8){rawScans++;if(fail)throw new Error('test read failure');}
    return raw.slice(row-2,row-2+height).map(item=>item.slice(col-1,col-1+width));
  }})};
  const ss={getId:()=> 'sheet',getSheetByName:n=>n==='MARKET_REVIEWS'?sheet:null};
  const cache=new Map(), cooldown=new Map();
  const query=api.queryMarketsReviews_;
  Object.assign(api,{currentMarketsUserEmail_:()=> 'reader@example.test',openMarketsSpreadsheet_:()=>ss,
    readAppCatalog_:()=>catalog,assertCurrentSheetContract_:()=>{},marketsReviewWindow_:()=>({end:'2026-12-01'}),
    readMarketsReviewCache_:()=>assert.fail('functional analytics cannot gate voice'),
    marketsReviewClassification_:()=>assert.fail('functional classification cannot gate voice'),
    readMarketsReviewSnapshotShard_:()=>assert.fail('no manifest exists'),
    readMarketsAndroidGeography_:()=>new Map([[inferred[0],{country:'ES',packageName:'shared',digest:'verified',automatic:true}]]),
    marketsAndroidGeographyDigest_:()=> 'verified',marketsAndroidGeographyApprovalEvidence_:()=>({status:'VALIDAR',candidate:'ES'}),
    CacheService:{getScriptCache:()=>({get:k=>cooldown.get(k),put:(k,v)=>cooldown.set(k,v)})},
    readMarketsWebCache_:(key,builder)=>{if(!cache.has(key)){const value=builder();if(value!==undefined)cache.set(key,value);}return cache.get(key);},
    queryMarketsReviews_:(...args)=>{queries++;const result=query(...args);if(mutate)properties.set('MARKETS_REVIEW_SOURCE_GENERATION','g2');return result;}
  });
  properties.set('MARKETS_REVIEW_SOURCE_GENERATION','g1');properties.set('MARKETS_REVIEWS_GENERATION','g1');
  const get=(extra={},prefetch=false)=>api.getMarketsReviewAnalytics({...scope,analysisMonth:'2026-12',panel:'voice',...extra},prefetch);
  return {api,properties,cache,raw,expected,get,stats:()=>({reads,rawScans,queries}),fail:()=>{fail=true;},mutate:()=>{mutate=true;}};
}

test('cold production-shaped review recovery yields real monthly counts; December absent, independent of functional analytics and shared by filters',()=>{
  const f=directVoiceFixture();
  assert.equal(f.get({},true),null);assert.deepEqual(f.stats(),{reads:0,rawScans:0,queries:0});
  const data=f.get({platform:'iOS'});assert.ok(data.reviewMix,JSON.stringify(data));
  assert.equal(data.timing.cacheSource,'direct-review');assert.equal(data.timing.source,'sheet');
  const ios=plain(data.reviewMix.points).sort((a,b)=>a.month.localeCompare(b.month));
  assert.deepEqual(ios.map(p=>p.month),['2026-07','2026-08','2026-09','2026-10','2026-11']);
  assert.deepEqual(ios.map(p=>[p.promoters,p.neutral,p.detractors]),f.expected);
  assert.equal(ios.reduce((sum,p)=>sum+p.total,0),22);
  const stats=f.stats();assert.equal(stats.rawScans,1);assert.equal(stats.queries,1);
  assert.ok(f.properties.has('MARKETS_REVIEW_MANUAL:publish'));
  // Simulate the supervisor consuming the request. Filter changes reuse the
  // already recovered aggregate without enqueuing further publication jobs.
  f.properties.delete('MARKETS_REVIEW_MANUAL:publish');
  const all=f.get();assert.equal(f.properties.has('MARKETS_REVIEW_MANUAL:publish'),false);assert.deepEqual(values(november(all.reviewMix.points)),[1,0,1,2,50,0,50]);
  assert.deepEqual(values(november(f.get({inferGeography:'NO'}).reviewMix.points)),[1,0,0,1,100,0,0]);
  const bei=f.get({platform:'iOS',audience:'BEI'});assert.equal(november(bei.reviewMix.points,'iOS').promoters,0);
  assert.deepEqual(values(f.get({country:'MX'}).reviewMix.points.find(p=>p.platform==='Android')),[0,1,0,1,0,100,0]);
  const prior=f.get({analysisMonth:'2026-11',platform:'iOS'});assert.equal(prior.reviewMix.asOf,'2026-11-30');
  assert.ok(prior.reviewMix.points.some(p=>p.month==='2026-06'));
  assert.ok(f.get({analysisMonth:'2026-10'},true).reviewMix.points.some(p=>p.month==='2026-05'));
  assert.equal(f.get({entity:'Banco Rival'},true),null);assert.deepEqual(f.stats(),stats);
  assert.equal(f.get({platform:'Huawei'}).reviewMix.points.length,0);assert.deepEqual(f.stats(),stats);
  assert.equal(f.get({entity:'Banco Rival'}).reviewMix.points[0].promoters,1);assert.equal(f.stats().rawScans,2);
  for(const payload of f.cache.values())assert.doesNotMatch(JSON.stringify(payload),/key-|cuenta personal|cuenta de mi empresa/);
});

test('direct recovery refuses changed generations and failed reads, and throttles repeated cold attempts without warming or caching false zeros',()=>{
  const changed=directVoiceFixture();changed.mutate();const pending=changed.get();assert.equal(pending.reviewPending,true);assert.equal(pending.timing.mixDirectReason,'REVIEW_SOURCE_CHANGED');assert.equal(changed.cache.size,0);
  const failed=directVoiceFixture();failed.fail();assert.equal(failed.get().reviewPending,true);const stats=failed.stats();
  assert.equal(failed.get({inferGeography:'NO'}).reviewPending,true);assert.deepEqual(failed.stats(),stats);assert.equal(failed.get({},true),null);assert.equal(failed.cache.size,0);
});

test('direct aggregate remains reusable after unrelated functional/translation work, but source or geography changes invalidate it',()=>{
  const f=directVoiceFixture();assert.ok(f.get().reviewMix);const initial=f.stats();
  f.properties.set('MARKETS_REVIEWS_GENERATION','translation-only');f.properties.set('MARKETS_FUNCTIONAL_REVISION','unrelated');
  assert.ok(f.get({audience:'BEI'},true).reviewMix);assert.deepEqual(f.stats(),initial);
  f.properties.set('MARKETS_REVIEW_GEOGRAPHY_REVISION','geo2');assert.equal(f.get({},true),null);assert.deepEqual(f.stats(),initial);
  assert.ok(f.get().reviewMix);assert.equal(f.stats().rawScans,2);
  f.properties.set('MARKETS_REVIEW_SOURCE_GENERATION','g2');assert.equal(f.get({},true),null);
  assert.ok(f.get().reviewMix);assert.equal(f.stats().rawScans,3);
});
