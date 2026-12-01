import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {clientScript} from './client-script.mjs';
const read=name=>fs.readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
const plain=x=>JSON.parse(JSON.stringify(x));
const window={};window.window=window;vm.createContext(window);
for(const name of ['Domain','Components','Charts'])vm.runInContext(clientScript(read(name+'.html')),window);
const D=window.MarketsDomain,C=window.MarketsCharts,U=window.MarketsUI;
const periods=['2026-09','2026-10','2026-11'];
const cell=(rating,volume,extra={})=>({rating,currentRating:4.1,newReviews:volume,available:true,volumeScope:'MARKET',...extra});
const block=(platform,...cells)=>({platform,rows:cells.map((row,i)=>({appKey:platform+i,cells:row}))});
const history={periods,blocks:[block('iOS',[cell(4.5,50),cell(4.8,80),cell(4.7,120)]),block('Android',[null,cell(3.8,320),cell(4.4,240)]),block('Huawei',[cell(5,1000),cell(5,1000),cell(5,1000)])]};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,`${x} != ${y}`);
const translate=(s,values={})=>s.replace(/\{(\w+)\}/g,(_,k)=>String(values[k]));
const options={translate,format:(v,n)=>Number(v).toFixed(n),integer:String,method:'Método compartido'};

test('monthly summary uses the annual cohort for the exact selected month, excludes Huawei and preserves exact numeric weights',()=>{
  const original=plain(history),summary=D.monthlyRatingSummary(history,'2026-10');
  assert.deepEqual(plain(summary.platforms),[{id:'iOS',rating:4.8,volume:80,weight:20},{id:'Android',rating:3.8,volume:320,weight:80}]);
  near(summary.weightedRating,4);assert.equal(summary.volume,400);
  const annual=D.ratingTrendModel(history).views.find(v=>v.id==='ALL').points[1];
  near(summary.weightedRating,annual.monthly);near(summary.platforms[0].weight,annual.iosWeight);near(summary.platforms[1].weight,annual.androidWeight);
  assert.deepEqual(plain(history),original);
  const nov=D.monthlyRatingSummary(history,'2026-11');near(nov.platforms[0].weight,100/3);near(nov.platforms[1].weight,200/3);
});

test('partial and missing cohorts never invent weights, show zero, borrow a prior month or include shared geographic volume',()=>{
  const sep=D.monthlyRatingSummary(history,'2026-09');assert.equal(sep.volume,50);assert.equal(sep.weightedRating,null);assert.equal(sep.platforms.length,1);assert.equal(sep.platforms[0].weight,null);
  const absent=D.monthlyRatingSummary(history,'2026-12');assert.deepEqual(plain(absent),{period:'2026-12',platforms:[],volume:null,weightedRating:null});
  const shared={periods,blocks:[history.blocks[0],block('Android',[null,cell(3.8,320,{volumeScope:'SHARED_LISTING'}),cell(4.4,0)])]};
  assert.equal(D.monthlyRatingSummary(shared,'2026-10').weightedRating,null);
  assert.deepEqual(plain(D.monthlyRatingSummary(shared,'2026-11').platforms.map(p=>p.id)),['iOS']);
  const multiple={periods,blocks:[block('iOS',[null,cell(5,5),null],[null,cell(3,15),null]),block('Android',[null,cell(4.5,40),null])]};
  const summary=D.monthlyRatingSummary(multiple,'2026-10');near(summary.platforms[0].rating,3.5);near(summary.platforms[0].weight,100/3);near(summary.weightedRating,(3.5*20+4.5*40)/60);
});

test('monthly card displays rating, exact volume, both shares and weighted result; missing comparisons are not rendered',()=>{
  const html=C.monthlyRatingSummary(D.monthlyRatingSummary(history,'2026-10'),options);
  assert.match(html,/400<\/strong> valoraciones comparables/);assert.match(html,/4\.80/);assert.match(html,/80 valoraciones/);assert.match(html,/3\.80/);assert.match(html,/320 valoraciones/);assert.match(html,/20 %/);assert.match(html,/80 %/);assert.match(html,/width:20%/);assert.match(html,/width:80%/);assert.match(html,/Rating medio ponderado del mes/);assert.match(html,/4\.00/);assert.match(html,/Método compartido/);
  assert.doesNotMatch(html,/Huawei|NaN|undefined/);
  const partial=C.monthlyRatingSummary(D.monthlyRatingSummary(history,'2026-09'),options);
  assert.equal(partial,'');
  const empty=D.monthlyRatingSummary(history,'2026-12');assert.equal(C.monthlyRatingSummary(empty,options),'');assert.equal(C.monthlyRatingSummary(empty,{...options,pending:true}),'');
});

// Exercise the real render and export functions, with a controlled model source.
function renderFixture(){
  const app=read('App.html'),start=app.indexOf('    const monthlyRatingSummarySheet='),end=app.indexOf('    // Independent compact request.',start);
  const nodes=new Map(),reports=new Map(),calls={model:0,render:0,error:0};
  const $=id=>{if(!nodes.has(id)){const classes=new Set();nodes.set(id,{innerHTML:'',textContent:'',classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)}})}return nodes.get(id)};
  const state={country:'MX',evolutionApp:'BBVA Empresas',meta:{dataDate:'2026-11-25'},trendsLoading:false,trendsUnavailable:false};
  const ctx=vm.createContext({state,$,monthlyVoiceCache:{history},monthlyRatingSummaryRendered:undefined,appLanguage:'es',reviewDates:()=>({end:'2026-11-25'}),monthLabel:String,countryLabel:String,fmt:options.format,integer:String,translate,U,
    D:{...D,monthlyRatingSummary:(...args)=>{calls.model++;return D.monthlyRatingSummary(...args)}},C:{monthlyRatingSummary:(...args)=>{calls.render++;return C.monthlyRatingSummary(...args)}},trackUsage:()=>calls.error++,exportSheets:{evolution:reports},setExportSheet:(view,name,country,filters,header,rows)=>reports.set(name,{view,country,filters,header,rows})});
  vm.runInContext(app.slice(start,end),ctx);
  return {ctx,state,$,calls,sheet:()=>reports.get('Rating y peso del mes'),render:period=>ctx.renderMonthlyRatingSummary(period)};
}
test('card and Excel reuse one cached model across review filters, status and language; ratings scope changes invalidate, not review response',()=>{
  const f=renderFixture();f.render('2026-10');const first=f.sheet();assert.deepEqual(f.calls,{model:1,render:1,error:0});
  assert.equal(f.$('monthly-rating-summary-panel').classList.contains('hidden'),false);
  assert.deepEqual(plain(first.rows),[['iOS',4.8,80,20],['Android',3.8,320,80],['Total iOS y Android',4,400,100]]);
  f.ctx.monthlyFilters={audience:'BEI',inferGeography:'NO'};f.render('2026-10');assert.equal(f.sheet(),first);assert.deepEqual(f.calls,{model:1,render:1,error:0});
  f.state.trendsLoading=true;f.render('2026-10');assert.equal(f.calls.model,1);assert.equal(f.calls.render,2);assert.match(f.$('monthly-rating-summary-status').textContent,/en carga/);
  f.ctx.appLanguage='en';f.render('2026-10');assert.equal(f.calls.model,1);assert.equal(f.calls.render,3);
  f.state.country='ES';f.state.trendsLoading=false;f.ctx.monthlyVoiceCache={history:{periods,blocks:[history.blocks[0]]}};f.render('2026-10');assert.equal(f.calls.model,2);assert.equal(f.sheet(),undefined);assert.equal(f.$('monthly-rating-summary-panel').classList.contains('hidden'),true);assert.equal(f.$('monthly-rating-summary').innerHTML,'');assert.equal(f.$('monthly-rating-summary-meta').textContent,'');
  f.ctx.monthlyVoiceCache={history};f.state.country='MX';f.render('2026-11');assert.equal(f.calls.model,3);near(f.sheet().rows[0][3],100/3);assert.match(f.$('monthly-rating-summary-status').textContent,/provisional/);assert.equal(f.$('monthly-rating-summary-panel').classList.contains('hidden'),false);
  assert.match(f.sheet().filters.find(row=>row[0]==='Filtros de reseñas')[1],/no aplican/);
  f.ctx.monthlyVoiceCache={history:{periods:[],blocks:[]}};f.render('2026-12');assert.equal(f.sheet(),undefined);assert.equal(f.$('monthly-rating-summary-panel').classList.contains('hidden'),true);assert.equal(f.$('monthly-rating-summary').innerHTML,'');
});

test('failure in isolated summary cannot retain stale Excel data or prevent other monthly loads',()=>{
  const f=renderFixture();f.render('2026-10');assert.ok(f.sheet());
  f.ctx.C.monthlyRatingSummary=()=>{throw new Error('test failure')};f.ctx.monthlyVoiceCache={history};f.render('2026-11');assert.equal(f.sheet(),undefined);assert.equal(f.calls.error,1);assert.equal(f.$('monthly-rating-summary').innerHTML,'');assert.equal(f.$('monthly-rating-summary-panel').classList.contains('hidden'),true);
  const app=read('App.html'),index=read('Index.html');assert.ok(index.indexOf('id="monthly-rating-summary-panel"')<index.indexOf('id="monthly-pulse-title"'));
  const render=app.slice(app.indexOf('    function renderEvolution('),app.indexOf('    function renderSeriesSummary('));assert.equal((render.match(/renderMonthlyRatingSummary\(month\)/g)||[]).length,2);
  assert.match(render,/loadMonthlyMix\(month\);loadMonthlyReviews\(month\);}\s*renderMonthlyRatingSummary\(month\)/);
  const card=app.slice(app.indexOf('    function renderMonthlyRatingSummary('),app.indexOf('    // Independent compact request.'));
  assert.doesNotMatch(card,/callServer|fetchReviewData|fetchTrends|await |monthlyFilters/);
  assert.match(card,/source\.history/);assert.match(read('60_WebApp.gs'),/cacheSchemaVersion: '2026\.10\.21\.41'/);
});

 test('hidden monthly comparison is memoized and stays hidden until the exact selected month has both valid estimates',()=>{
  const f=renderFixture();f.render('2026-09');assert.equal(f.calls.model,1);assert.equal(f.calls.render,0);assert.equal(f.sheet(),undefined);assert.equal(f.$('monthly-rating-summary-panel').classList.contains('hidden'),true);
  f.render('2026-09');assert.equal(f.calls.model,1);assert.equal(f.calls.render,0);
  f.render('2026-10');assert.equal(f.calls.model,2);assert.equal(f.calls.render,1);assert.ok(f.sheet());assert.equal(f.$('monthly-rating-summary-panel').classList.contains('hidden'),false);
  f.render('2026-09');assert.equal(f.sheet(),undefined);assert.equal(f.$('monthly-rating-summary-panel').classList.contains('hidden'),true);
});
