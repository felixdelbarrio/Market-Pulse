import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {clientScript} from './client-script.mjs';
const read=name=>fs.readFileSync(new URL('../src/'+name+'.html',import.meta.url),'utf8');
const app=clientScript(read('App'));
const section=(start,end)=>{const a=app.indexOf(start),b=app.indexOf(end,a);assert.ok(a>=0&&b>a,`${start} -> ${end}`);return app.slice(a,b)};
const plain=x=>JSON.parse(JSON.stringify(x));
const close=(country,month,rating,count,platform='iOS')=>({appKey:country+platform,platform,countryCode:country,isBbva:true,month,ratingEom:rating,ratingCountEom:count});
const trends=[close('ES','2026-10',4,100),close('ES','2026-11',4.1,120)];
const point=(promoters,neutral,detractors,country='ES',month='2026-11')=>({country,month,platform:'iOS',promoters,neutral,detractors,total:promoters+neutral+detractors,percentages:[promoters,neutral,detractors].map(n=>Math.round(100*n/(promoters+neutral+detractors)))});
const mix=(points,freshness='fresh')=>({reviewMix:{freshness,asOf:'2026-11-25',publishedAt:'2026-11-25T09:00:00Z',ageSeconds:10,staleMaxSeconds:3600,points},timing:{freshness,asOf:'2026-11-25',publishedAt:'2026-11-25T09:00:00Z',ageSeconds:10,staleMaxSeconds:3600,reviewContract:'same'}});
function fixture(rows=trends,mobile=false){
  let now=Date.parse('2026-11-25T10:00:00Z');
  const nodes=new Map(),calls=[],retry=[],watches=[],exports=[],rendered=[];
  const node=id=>{if(!nodes.has(id))nodes.set(id,{id,innerHTML:'',textContent:'',disabled:false,hidden:false,
    classList:{add(){},remove(){},toggle(){}},querySelector(selector){return selector==='table'&&this.innerHTML.includes('<table')?{}:null},setAttribute(){},replaceChildren(){this.innerHTML=''}});return nodes.get(id)};
  const state={view:'evolution',country:'ES',evolutionApp:'BBVA Empresas',trends:rows,snapshot:[],meta:{dataDate:'2026-11-25'},trendsLoading:false};
  const window={MarketsWorkbook:{build(sheets){exports.push(plain(sheets));return new Blob(['mock']);}},setTimeout(){}};
  const ctx=vm.createContext({window,state,Date:class extends Date{static now(){return now}},mobileViewport:{matches:mobile},monthlyFilters:{audience:'',inferGeography:'YES'},appLanguage:'es',
    selection:()=>({country:state.country,platform:'ALL'}),$:node,fmt:(v,n)=>Number(v).toFixed(n),integer:String,compactInteger:String,signed:v=>(v>0?'+':'')+v.toFixed(2),
    translate:(s,values={})=>s.replace(/\{(\w+)\}/g,(_,k)=>String(values[k])),countryLabel:String,monthLabel:String,dateLabel:String,reviewFilterLabel:(_k,v)=>v,
    withPublishedRatings:r=>r,reviewDates:()=>({end:'2026-11-25'}),trackUsage(){},exportSheets:{evolution:new Map()},
    callServer:(method,scope,prefetch)=>new Promise((resolve,reject)=>calls.push({method,scope:plain(scope),prefetch,resolve,reject})),
    cancelReviewRetry(){},cancelReviewFreshness(){},renderReviewRetry:(target,error,run,context)=>{retry.push({target,error,run,context});target.textContent=context.loading;},watchReviewFreshness:(target,method,scope,data,refresh,current)=>watches.push({target,method,scope,data,refresh,current}),
    document:{createElement:()=>({click(){}})},URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},Blob,showError:error=>assert.fail(error?.message||error),
    analyticsLoading:false,heatmapLoading:false,monthlyReviewsLoading:true});
  for(const name of ['Domain','Components','Charts'])vm.runInContext(clientScript(read(name)),ctx);
  Object.assign(ctx,{D:window.MarketsDomain,C:window.MarketsCharts,U:window.MarketsUI});
  vm.runInContext(section('    const reviewRequests=','    function trackReady(')+section('    let monthlyMixRun;','    const benchmarkModels')+section('    function setExportSheet(','    function showToast(')+`
    this.ui={render:renderMonthlyVoice,load:loadMonthlyMix,download:downloadReport,mix:currentMonthlyMix,scope:monthlyMixScope,fetch:fetchReviewData,models:()=>monthlyVoiceCache,drop:period=>reviewResponses.delete(reviewResponseKey('review:analytics',monthlyMixScope(period)))};`,ctx);
  return {ui:ctx.ui,ctx,state,node,calls,retry,watches,exports,rendered,advance:ms=>{now+=ms},sheet:()=>ctx.exportSheets.evolution.get('Voz nueva mes a mes')};
}
const metric=(sheet,name)=>sheet?.rows.find(row=>row[3]===name);

test('ratings appear and Excel downloads immediately; slow review mix enriches them without recomputing rating models or forcing counts to equal net ratings',async()=>{
  const f=fixture();f.ui.render('2026-11');const base=f.ui.models();
  const p=f.ui.load('2026-11');assert.equal(f.calls.length,1);assert.equal(f.calls[0].scope.panel,'voice');
  assert.match(f.node('monthly-matrix').innerHTML,/data-metric="new-count"/);assert.doesNotMatch(f.node('monthly-matrix').innerHTML,/data-metric="mix-base"/);
  assert.match(f.node('monthly-mix-note').textContent,/pendiente/);assert.equal(metric(f.sheet(),'Valoraciones del mes').at(-1),20);
  assert.equal(f.sheet().filters.find(row=>row[0]==='Estado de reseñas')[1],'Pendiente o no disponible');
  // Export remains useful even with both heavy panels and history pending.
  f.state.trendsLoading=true;f.ui.render('2026-11');await f.ui.download();assert.equal(f.exports.length,1);assert.equal(f.exports[0].length,1);assert.equal(metric(f.exports[0][0],'Valoraciones del mes').at(-1),20);assert.equal(metric(f.exports[0][0],'Reseñas capturadas'),undefined);
  assert.equal(f.exports[0][0].filters.find(row=>row[0]==='Estado de ratings')[1],'Histórico en carga');
  // Counts may exceed the net rating-counter increment; no clipping or scaling.
  f.calls[0].resolve(mix([point(22,4,5)]));await p;
  assert.equal(f.ui.models(),base);assert.equal(metric(f.sheet(),'Valoraciones del mes').at(-1),20);
  assert.equal(metric(f.sheet(),'Reseñas capturadas').at(-1),31);assert.equal(metric(f.sheet(),'Promotores').at(-1),22);assert.equal(metric(f.sheet(),'Neutros').at(-1),4);assert.equal(metric(f.sheet(),'Detractores').at(-1),5);
  assert.equal(metric(f.sheet(),'Promotores · % de reseñas').at(-1),71);assert.equal(metric(f.sheet(),'Detractores · % de reseñas').at(-1),16);
  assert.match(f.node('monthly-matrix').innerHTML,/data-metric="mix-base"/);assert.equal(f.calls.length,1);
  await f.ui.download();assert.equal(metric(f.exports[1][0],'Reseñas capturadas').at(-1),31);
});

test('reverse completion, filter changes and failed mix cannot erase available ratings or leak old selection counts',async()=>{
  const f=fixture();f.ui.render('2026-11');const old=f.ui.load('2026-11');
  f.ctx.monthlyFilters.inferGeography='NO';f.ui.render('2026-11');const current=f.ui.load('2026-11');
  assert.equal(f.calls.length,2);assert.equal(f.calls[1].scope.inferGeography,'NO');
  f.calls[0].resolve(mix([point(70,0,0)]));await old;assert.equal(metric(f.sheet(),'Reseñas capturadas'),undefined);
  f.calls[1].resolve({reviewPending:true,retryAfterMs:30000,timing:{reviewContract:'same'}});await current;
  assert.equal(f.retry.length,1);assert.equal(f.retry[0].target.id,'monthly-mix-note');assert.equal(f.retry[0].context.compact,true);
  assert.equal(metric(f.sheet(),'Valoraciones del mes').at(-1),20);assert.equal(metric(f.sheet(),'Reseñas capturadas'),undefined);
  f.advance(30001);const retry=f.retry[0].run();f.calls[2].resolve(mix([point(2,0,1)]));await retry;
  assert.equal(metric(f.sheet(),'Reseñas capturadas').at(-1),3);assert.equal(metric(f.sheet(),'Neutros').at(-1),0);
  // Change to another country while the prior scope is cached.
  f.state.country='MX';f.state.trends=[];f.ui.render('2026-11');const mx=f.ui.load('2026-11');assert.equal(f.calls[3].scope.country,'MX');
  assert.equal(f.sheet(),undefined);f.calls[3].resolve(mix([]));await mx;assert.equal(f.sheet(),undefined);assert.match(f.node('monthly-mix-note').textContent,/Sin muestra/);
});

test('published review-only months render with correct calendar and blanks while ratings are unavailable, desktop and mobile',async()=>{
  for(const mobile of [false,true]){
    const f=fixture([],mobile);f.state.trendsLoading=true;f.ui.render('2026-11');const p=f.ui.load('2026-11');
    f.calls[0].resolve(mix([point(1,0,0,'ES','2026-10'),point(0,0,2)]));await p;
    const html=f.node('monthly-matrix').innerHTML;assert.match(html,/data-metric="mix-base"/);assert.doesNotMatch(html,/data-metric="consolidated"|data-metric="store-rating"/);
    assert.match(html,/2026-10/);assert.match(html,/2026-11/);assert.match(f.node('monthly-ratings-note').textContent,/en carga/);
    if(!mobile){assert.deepEqual(plain(f.sheet().header.slice(5)),['2026-10','2026-11']);assert.deepEqual(plain(metric(f.sheet(),'Reseñas capturadas').slice(5)),[1,2]);}
    // Ratings arrive later. The same compact response enriches the full table.
    f.state.trends=trends;f.state.trendsLoading=false;f.ui.render('2026-11');await f.ui.load('2026-11');
    assert.match(f.node('monthly-matrix').innerHTML,/data-metric="consolidated"/);assert.match(f.node('monthly-matrix').innerHTML,/data-metric="mix-base"/);assert.equal(f.calls.length,1);
  }
});

test('stale mix revalidation preserves compatible counts and removes only expired mix, never ratings',async()=>{
  const f=fixture();f.ui.render('2026-11');const p=f.ui.load('2026-11');f.calls[0].resolve(mix([point(5,1,2)],'stale'));await p;
  assert.equal(f.watches.length,1);assert.equal(metric(f.sheet(),'Reseñas capturadas').at(-1),8);assert.match(f.node('monthly-mix-note').textContent,/actualización pendiente/);
  // Simulate the existing freshness watcher dropping an expired publication.
  f.ui.drop('2026-11');const refresh=f.watches[0].refresh();assert.equal(metric(f.sheet(),'Valoraciones del mes').at(-1),20);assert.equal(metric(f.sheet(),'Reseñas capturadas'),undefined);
  f.calls[1].resolve(mix([point(3,1,1)]));await refresh;assert.equal(metric(f.sheet(),'Reseñas capturadas').at(-1),5);assert.equal(metric(f.sheet(),'Valoraciones del mes').at(-1),20);
});

test('trend RPC uses only scoped bootstrap fallback and does not clear it when the historical request fails',async()=>{
  const bootstrap=[...trends,close('MX','2026-11',4.5,50)];const pending=[],renders=[];
  const state={country:'MX',view:'evolution',trends,trendToken:0,trendCache:new Map([['ALL|ALL|ALL|BBVA|18',bootstrap]])};
  const ctx=vm.createContext({state,performance:{now:()=>1},trendRequest:()=>({countryCode:state.country}),cachedTrendRows:()=>undefined,
    fetchTrends:()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),resetMonthlyReviews(){},renderEvolution:()=>renders.push({rows:plain(state.trends),loading:state.trendsLoading}),renderDashboard:()=>renders.push({rows:plain(state.trends),loading:state.trendsLoading}),trackReady(){},trackUsage(){},showError(){}});
  vm.runInContext(section('    async function loadTrends(','    function renderDashboard('),ctx);
  const a=ctx.loadTrends();assert.deepEqual(plain(state.trends),[bootstrap[2]]);assert.equal(state.trendsLoading,true);
  state.country='ES';const b=ctx.loadTrends();assert.deepEqual(plain(state.trends),trends);
  pending[0].resolve([bootstrap[2]]);await a;assert.deepEqual(plain(state.trends),trends);assert.equal(state.trendsLoading,true);
  pending[1].reject(new Error('timeout'));await b;assert.deepEqual(plain(state.trends),trends);assert.equal(state.trendsUnavailable,true);assert.equal(state.trendsLoading,false);
});

test('December without reviews preserves every historical sentiment cell, chips and Excel values; partial publication is explicit',async()=>{
  const months=['2026-07','2026-08','2026-09','2026-10','2026-11','2026-12'];
  const f=fixture(months.map((month,i)=>close('ES',month,4+i*.02,100+i*10)));
  f.ui.render('2026-12');const model=f.ui.models();const p=f.ui.load('2026-12');
  assert.match(f.node('monthly-matrix').innerHTML,/data-metric="store-rating"/);
  const data=mix(months.slice(0,5).map((month,i)=>point(i+1,1,2,'ES',month)),'stale');
  Object.assign(data.reviewMix,{partial:true,coverageKey:'partial',asOf:'2026-11-30'});
  Object.assign(data.timing,{partial:true,coverageKey:'partial',asOf:'2026-11-30'});
  f.calls[0].resolve(data);await p;
  assert.equal(f.ui.models(),model);assert.equal(f.calls.length,1);
  const html=f.node('monthly-matrix').innerHTML;
  assert.match(html,/data-metric="mix-promoters"/);assert.match(html,/data-metric="mix-neutral"/);assert.match(html,/data-metric="mix-detractors"/);
  for(const name of ['promoters','neutral','detractors'])assert.match(html.match(new RegExp('<tr[^>]*data-metric="mix-'+name+'"[\\s\\S]*?<\\/tr>'))[0],/<td class="latest" aria-label="Sin dato"><\/td>/);
  assert.deepEqual(plain(f.sheet().header.slice(5)),months);
  assert.deepEqual(plain(metric(f.sheet(),'Promotores').slice(5)),[1,2,3,4,5,null]);
  assert.deepEqual(plain(metric(f.sheet(),'Neutros').slice(5)),[1,1,1,1,1,null]);
  assert.deepEqual(plain(metric(f.sheet(),'Detractores').slice(5)),[2,2,2,2,2,null]);
  assert.deepEqual(plain(metric(f.sheet(),'Promotores · % de reseñas').slice(5)),[25,40,50,57,63,null]);
  assert.match(f.node('monthly-mix-note').textContent,/cobertura parcial/);
  assert.match(f.sheet().filters.find(row=>row[0]==='Estado de reseñas')[1],/Cobertura parcial/);
  assert.equal(f.watches.length,1);assert.match(html,/monthly-voice-share/);
});
