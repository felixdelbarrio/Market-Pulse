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
  assert.match(graph,/view\.points\.map\(point=>\[point\.month,point\.monthly,point\.accumulated\]\)/);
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
