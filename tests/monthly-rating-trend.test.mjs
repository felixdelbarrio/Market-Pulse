// The monthly chart was moved to Annual Analysis; retain the filename so
// applying this incremental ZIP replaces the obsolete monthly regression tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {clientScript} from './client-script.mjs';
const read=name=>fs.readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
const theme={width:1000,height:360,left:64,right:24,top:24,bottom:56,fontSize:12,pointRadius:4,pointStroke:2,lineWidth:2.5,focusLineWidth:4,palette:['#123','#345'],grid:'#ccc',axis:'#222',surface:'#fff'};
const browser={MarketsTheme:{chart:theme}};browser.window=browser;vm.createContext(browser);
for(const name of ['Domain','Components','Charts'])vm.runInContext(clientScript(read(name+'.html')),browser);
const D=browser.MarketsDomain,C=browser.MarketsCharts,plain=value=>JSON.parse(JSON.stringify(value));
const periods=['2026-07','2026-08','2026-09'];
const cell=(rating,currentRating,newReviews,extra={})=>({rating,currentRating,newReviews,available:true,volumeScope:'MARKET',...extra});
const block=(platform,...cells)=>({platform,rows:cells.map((row,i)=>({appKey:platform+i,cells:row}))});
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10,`${actual} != ${expected}`);
const fixture=()=>({periods,blocks:[
  block('iOS',[cell(4.5,4.1,10),cell(4.7,4.2,20),cell(4.8,4.3,30)], [cell(3.5,3.9,10),null,cell(4,4,10)]),
  block('Android',[cell(5,4.6,40),cell(null,4.65,0,{available:false}),cell(4.6,4.67,10)]),
  block('Huawei',[cell(5,4.99,1000),cell(4.8,4.8,10),null])
]});

test('Todos weighs the identical independent cohort on both curves, with volume and weights, excludes Huawei and needs both stores in the same month',()=>{
  const history=fixture(),original=plain(history),model=D.ratingTrendModel(history);
  assert.deepEqual(plain(model.views.map(v=>v.id)),['ALL','iOS','Android']);
  const [all,ios,android]=model.views;
  near(ios.points[0].monthly,4);near(ios.points[0].accumulated,4);
  near(all.points[0].monthly,(4*20+5*40)/60);near(all.points[0].accumulated,(4*20+4.6*40)/60);
  assert.equal(all.points[0].volume,60);assert.equal(all.points[0].iosVolume,20);assert.equal(all.points[0].androidVolume,40);
  near(all.points[0].iosWeight,100/3);near(all.points[0].androidWeight,200/3);near(all.points[0].iosWeight+all.points[0].androidWeight,100);
  assert.equal(all.points[0].iosMonthly,4);assert.equal(all.points[0].androidMonthly,5);
  for(const field of ['monthly','accumulated','volume','iosVolume','androidVolume','iosWeight','androidWeight','iosMonthly','androidMonthly'])assert.equal(all.points[1][field],null);
  assert.equal(android.points[1].monthly,null);assert.equal(android.points[1].accumulated,4.65);
  near(all.points[2].monthly,(4.8*30+4*10+4.6*10)/50);
  assert.deepEqual(plain(history),original);
});

test('selector requires an actual estimate; missing, zero, out-of-range and shared rows never create a choice',()=>{
  const invalid=block('Android',[cell(4.9,4.6,100,{volumeScope:'SHARED_LISTING'}),cell(4.8,4.7,0),cell(5.1,4.8,1)]);
  const history={periods,blocks:[fixture().blocks[0],invalid,block('Huawei',[null,cell(null,5,0,{available:false}),null])]};
  assert.deepEqual(plain(D.ratingTrendModel(history).views.map(v=>v.id)),['iOS']);
  assert.deepEqual(plain(D.ratingTrendModel({periods,blocks:[invalid]}).views),[]);
  const noOverlap={periods,blocks:[block('iOS',[cell(4.5,4,10),null,null]),block('Android',[null,cell(5,4.7,10),null])]};
  assert.deepEqual(plain(D.ratingTrendModel(noOverlap).views.map(v=>v.id)),['iOS','Android']);
});

test('annual window uses December baseline for January, keeps gaps, excludes future months, Huawei, shared listings and other entities',()=>{
  const row=(platform,month,ratingEom,ratingCountEom,extra={})=>({appKey:platform,platform,month,ratingEom,ratingCountEom,isBbva:true,countryCode:'ES',...extra});
  const rows=[row('iOS','2025-12',4,100),row('iOS','2026-01',4.1,120),row('iOS','2026-02',4.2,140),row('iOS','2026-04',4.3,160),row('Android','2025-12',4.000001,100),row('Android','2026-01',(4.000001*100+4.6*20)/120,120),row('Android','2026-02',(4.000001*100+4.6*40)/140,140),row('Android','2026-04',4.300001,160),row('Huawei','2025-12',4,100),row('Huawei','2026-01',4.1,120),row('Android','2025-12',4.5,200,{appKey:'shared',volumeScope:'SHARED_LISTING'}),row('Android','2026-01',4.51,220,{appKey:'shared',volumeScope:'SHARED_LISTING'}),row('iOS','2026-01',4.5,10000,{appKey:'rival',isBbva:false,appName:'Rival'})];
  const model=D.annualRatingTrendModel(rows,[],{country:'ES',platform:'ALL',app:'BBVA Empresas'},'2026-03');
  assert.deepEqual(plain(model.periods),['2026-01','2026-02','2026-03']);
  assert.deepEqual(plain(model.views.map(v=>v.id)),['ALL','iOS','Android']);
  near(model.views[0].points[0].monthly,4.6);assert.equal(model.views[0].points[0].volume,40);assert.equal(model.views[0].points[2].volume,null);
  const late=D.annualRatingTrendModel(rows.filter(r=>r.month>='2026-02'),[],{country:'ES',platform:'ALL',app:'BBVA Empresas'},'2026-12');
  assert.equal(late.periods.length,12);assert.equal(late.periods[0],'2026-01');assert.equal(late.periods.at(-1),'2026-12');
});

test('stacked volume and both rating curves have identical calendar coordinates, preserve gaps and use accessible numeric details',()=>{
  const [all]=D.ratingTrendModel(fixture()).views;
  const series=['monthly','accumulated'].map((field,index)=>({label:field,dashed:index===1,points:all.points.map(p=>({month:p.month,value:p[field],detail:'iOS · Android'}))}));
  for(const compact of [false,true]){
    const opts={months:periods,context:'ES',monthLabel:String,format:(v,n)=>v.toFixed(n),idPrefix:'annual',connectGaps:false,compact,width:290,centerCategories:true,domainValues:[3.8,5],pointType:'annual-rating',integer:String,compactInteger:String,detail:p=>`${p.iosVolume} iOS · ${p.androidVolume} Android`,title:'Peso'};
    const {svg}=C.lineChart(series,opts),bar=C.annualRatingVolumeChart(all.points,opts);
    assert.match(svg,/stroke-dasharray="6 4"/);
    for(const path of svg.matchAll(/<path d="([^"]+)"/g))assert.equal((path[1].match(/M/g)||[]).length,2),assert.doesNotMatch(path[1],/L/);
    assert.equal((svg.match(/class="chart-point"/g)||[]).length,4);
    assert.match(svg,/data-point="annual-rating"/);assert.match(svg,/data-calendar-month="2026-07"/);
    const bands=html=>[...html.matchAll(/data-month-band="([^"]+)" x="([^"]+)"/g)].map(m=>m.slice(1));assert.deepEqual(bands(svg),bands(bar));
    assert.equal((bar.match(/class="chart-point annual-volume-point"/g)||[]).length,2);
    assert.doesNotMatch(bar,/data-calendar-month="2026-08"/);
    assert.match(bar,/data-detail="20 iOS · 40 Android"/);assert.match(bar,/class="annual-volume-ios"/);assert.match(bar,/class="annual-volume-android"/);
    assert.doesNotMatch(svg+bar,/NaN|Infinity|undefined/);
  }
});

test('annual charts are stacked before indicators and removed from monthly; local model and exports use the same points without RPCs',()=>{
  const index=read('Index.html'),app=read('App.html');
  assert.doesNotMatch(index,/id="monthly-rating-trend-panel"/);
  assert.ok(index.indexOf('id="annual-chart"')<index.indexOf('id="annual-volume-panel"'));
  assert.ok(index.indexOf('id="annual-volume-panel"')<index.indexOf('id="review-annual"'));
  const graph=app.slice(app.indexOf('    const annualTrendLabels='),app.indexOf('    function annualPeriodLabel('));
  assert.doesNotMatch(graph,/callServer|fetchReviewData|fetchTrends|await |google\.script/);
  assert.match(graph,/models\.has\(key\)/);assert.match(graph,/D\.annualRatingTrendModel\(annualTrends,state\.snapshot/);
  assert.match(graph,/view\.points\.map\(point=>\[point\.month,point\.monthly,point\.accumulated,annualClosingMethodLabel\(point\.closingMethod\)\]\)/);
  assert.match(graph,/point\.androidVolume,point\.iosVolume,point\.volume,point\.androidWeight,point\.iosWeight/);
  assert.match(graph,/type:"stacked",columns:\[1,2\]/);
  assert.match(app,/annualRatingScopeKey=scope=>JSON\.stringify\(\[scope\.country,state\.meta\?\.dataDate/);
  assert.match(read('60_WebApp.gs'),/cacheSchemaVersion: '2026\.10\.21\.41'/);
});

test('Excel stacked chart references only count columns, preserves exact weight values and missing data, uses zero baseline',async()=>{
  const w={window:{},Blob,TextEncoder};vm.runInNewContext(clientScript(read('Workbook.html')),w);
  const points=D.ratingTrendModel(fixture()).views[0].points;
  const rows=points.map(p=>[p.month,p.androidVolume,p.iosVolume,p.volume,p.androidWeight,p.iosWeight]);
  const blob=w.window.MarketsWorkbook.build([{name:'Peso de las valoraciones',filters:[['Geografía','España']],header:['Mes','Android','iOS','Total','Peso Android (%)','Peso iOS (%)'],rows,chart:{type:'stacked',columns:[1,2],colors:['001391','85C8FF']}}]);
  const data=Buffer.from(await blob.arrayBuffer()),parts=new Map();for(let i=0;data.readUInt32LE(i)===0x04034b50;){const n=data.readUInt32LE(i+18),l=data.readUInt16LE(i+26),start=i+30+l;parts.set(data.toString('utf8',i+30,start),data.toString('utf8',start,start+n));i=start+n;}
  const chart=parts.get('xl/charts/chart1.xml'),sheet=parts.get('xl/worksheets/sheet1.xml');
  assert.match(chart,/<c:barChart><c:barDir val="col"\/><c:grouping val="stacked"\/>/);assert.match(chart,/<c:overlap val="100"\/>/);assert.match(chart,/<c:min val="0"\/>/);
  assert.match(chart,/\$B\$4:\$B\$6/);assert.match(chart,/\$C\$4:\$C\$6/);assert.doesNotMatch(chart,/\$D\$4|\$E\$4/);
  assert.match(sheet,/<c r="B4"><v>40<\/v><\/c>/);assert.match(sheet,/<c r="C4"><v>20<\/v><\/c>/);assert.doesNotMatch(sheet,/r="B5"|r="C5"|r="E5"/);
  assert.match(sheet,new RegExp(`<c r="E4"><v>${rows[0][4]}</v></c>`));
});

const selected={country:'TR',platform:'ALL',app:'BBVA Empresas'};
const closeRow=(platform,month,ratingEom,ratingCountEom,extra={})=>({appKey:platform,platform,month,ratingEom,ratingCountEom,isBbva:true,countryCode:'TR',...extra});
test('annual published closing series survives first observation, unchanged counts, missing base, shared Android and no paired monthly estimates',()=>{
 const rows=[closeRow('iOS','2026-07',4.2,100),closeRow('iOS','2026-08',4.3,120),closeRow('iOS','2026-09',4.3,120),closeRow('iOS','2026-10',4.4,140),closeRow('iOS','2026-11',4.5,160),closeRow('Android','2026-07',4.6,null),closeRow('Android','2026-08',4.65,null),closeRow('Android','2026-09',4.7,null),closeRow('Android','2026-10',4.71,null),closeRow('Android','2026-11',4.75,null),closeRow('Huawei','2026-11',1,9999)];
 const metadata=[{appKey:'Android',volumeScope:'SHARED_LISTING',volumeMarkets:3}];
 const original=plain(rows),model=D.annualRatingTrendModel(rows,metadata,selected,'2026-12');
 assert.deepEqual(plain(model.views.map(v=>v.id)),['ALL','iOS','Android']);
 const [all,ios,android]=model.views;
 for(let i=6;i<=10;i++){
   assert.equal(android.points[i].accumulated,rows[i-1].ratingEom);assert.equal(android.points[i].monthly,null);assert.equal(android.points[i].closingMethod,'DIRECT');
   near(all.points[i].accumulated,(ios.points[i].accumulated+android.points[i].accumulated)/2);assert.equal(all.points[i].closingMethod,'SIMPLE');assert.equal(all.points[i].monthly,null);assert.equal(all.points[i].volume,null);
 }
 assert.equal(all.points[11].accumulated,null);assert.equal(all.points[5].accumulated,null);assert.equal(ios.points[8].monthly,null);assert.deepEqual(plain(rows),original);
});
test('annual rating and weights use independent actual closes and comparable monthly cohort; later missing volumes leave only the closing series',()=>{
 const rows=[closeRow('iOS','2026-07',4,100,{countryPlatformWeight:30}),closeRow('Android','2026-07',4.5,200,{countryPlatformWeight:70}),closeRow('iOS','2026-08',4.1,120,{countryPlatformWeight:30}),closeRow('Android','2026-08',(4.5*200+4*40)/240,240,{countryPlatformWeight:70}),closeRow('iOS','2026-09',4.15,140,{countryPlatformWeight:30}),closeRow('Android','2026-09',4.45,240,{countryPlatformWeight:70})];
 const all=D.annualRatingTrendModel(rows,[],selected,'2026-09').views[0];
 near(all.points[6].accumulated,4*.3+4.5*.7);assert.equal(all.points[6].volume,null);
 near(all.points[7].monthly,(4.6*20+4*40)/60);near(all.points[7].accumulated,4.1*.3+rows[3].ratingEom*.7);assert.equal(all.points[7].volume,60);near(all.points[7].androidWeight,200/3);
 near(all.points[8].accumulated,4.15*.3+4.45*.7);assert.equal(all.points[8].monthly,null);assert.equal(all.points[8].volume,null);assert.equal(all.points[8].closingMethod,'CATALOG');
 const noCatalog=rows.map(({countryPlatformWeight,...row})=>row);const p=D.annualRatingTrendModel(noCatalog,[],selected,'2026-09').views[0].points[8];near(p.accumulated,(4.15*140+4.45*240)/380);assert.equal(p.closingMethod,'VOLUME');
 const missingClose=rows.filter(row=>!(row.platform==='Android'&&row.month==='2026-09'));
 assert.equal(D.annualRatingTrendModel(missingClose,[],selected,'2026-09').views[0].points[8].accumulated,null);
});
test('selector keeps published-rating-only platform and excludes platforms without any observations; accumulated-only line retains green style',()=>{
 const rows=[closeRow('Android','2026-11',4.77,null,{volumeScope:'SHARED_LISTING'}),closeRow('Huawei','2026-11',5,1)];
 const m=D.annualRatingTrendModel(rows,[],selected,'2026-11');assert.deepEqual(plain(m.views.map(v=>v.id)),['Android']);
 const series=[{label:'monthly',color:'#001391',points:[]},{label:'accumulated',dashed:true,color:'#024700',points:m.views[0].points.map(p=>({month:p.month,value:p.accumulated}))}];
 const chart=C.lineChart(series,{months:m.periods,format:(v,n)=>v.toFixed(n),monthLabel:String,centerCategories:true,connectGaps:false});assert.match(chart.svg,/stroke="#024700"/);assert.match(chart.svg,/stroke-dasharray="6 4"/);assert.equal((chart.svg.match(/class="chart-point"/g)||[]).length,1);assert.doesNotMatch(chart.svg,/stroke="#001391"/);
});

test('historical shared counts cannot enter territorial closing weights even if current metadata says independent',()=>{
 const rows=[closeRow('iOS','2026-11',4,100),closeRow('Android','2026-11',5,10000,{volumeScope:'SHARED_LISTING',volumeMarkets:2})];
 const metadata=[{appKey:'Android',volumeScope:'MARKET',volumeMarkets:1}];
 const point=D.annualRatingTrendModel(rows,metadata,selected,'2026-11').views[0].points[10];
 assert.equal(point.accumulated,4.5);assert.equal(point.closingMethod,'SIMPLE');assert.equal(point.volume,null);
});
