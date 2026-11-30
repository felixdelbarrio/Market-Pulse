import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import {clientScript} from "./client-script.mjs";

const browser={};browser.window=browser;vm.createContext(browser);
for(const name of ["Domain","Components","Charts"]){
  vm.runInContext(clientScript(fs.readFileSync(new URL(`../src/${name}.html`,import.meta.url),"utf8")),browser);
}
const D=browser.MarketsDomain,C=browser.MarketsCharts;
const scope={country:"ALL",platform:"ALL",app:"BBVA Empresas",inferGeography:"YES"};
const close=(appKey,platform,countryCode,month,ratingEom,ratingCountEom,extra={})=>({appKey,platform,countryCode,month,ratingEom,ratingCountEom,isBbva:true,...extra});
const pair=(key,platform,country,prev,month,extra={})=>[
  close(key,platform,country,prev,4,100,extra),close(key,platform,country,month,4.1,120,extra)
];
const options={format:(v,n)=>v.toFixed(n),integer:String,signed:v=>v.toFixed(2),monthLabel:String,currentMonth:"2026-11",showScopes:true};
const plain=x=>JSON.parse(JSON.stringify(x));

// A baseline outside the displayed window must still participate in the first calculation.
test("history aligns to Pulso mensual, preserves the existing per-period calculation, and excludes future months",()=>{
  const rows=[];
  for(let m=4;m<=12;m++)rows.push(close("ios-es","iOS","ES",`2026-${String(m).padStart(2,"0")}`,4.123456,100+(m-4)*20));
  rows.push(...pair("other","iOS","ES","2026-09","2026-10",{isBbva:false,appName:"Other"}));
  const history=D.monthlyNewReviewHistory(rows,[],scope,"2026-11",6);
  assert.deepEqual(plain(history.periods),plain(D.monthlyRatingMatrix(rows,[],scope,"2026-11",6).periods));
  assert.deepEqual(plain(history.periods),["2026-06","2026-07","2026-08","2026-09","2026-10","2026-11"]);
  const [block]=history.blocks;
  assert.equal(block.platform,"iOS");assert.equal(block.rows.length,1);
  history.periods.forEach((month,i)=>{
    const expected=D.monthlyNewReviewImpact(rows,[],scope,month).rows[0];
    assert.deepEqual(plain(block.rows[0].cells[i]),plain(expected));
    assert.equal(expected.available,true);
  });
  const mobile=D.monthlyNewReviewHistory(rows,[],scope,"2026-11",2,true);
  assert.deepEqual(plain(mobile.periods),["2026-10","2026-11"]);
  assert.equal(mobile.blocks[0].rows[0].cells[0].available,true);
  const html=C.newReviewImpact(history,options);
  assert.match(html,/data-platform="iOS"/);assert.match(html,/En curso/);assert.doesNotMatch(html,/2026-12|data-platform="Android"|Cobertura|Balance|Estables/);
  assert.match(C.newReviewImpact(history,{...options,currentMonth:"2026-12"}),/Cierre seleccionado/);
});

test("calendar gaps, missing bases, rounded rating, count resets and no growth never become false estimates",()=>{
  const rows=[...pair("ios","iOS","ES","2026-05","2026-06"),
    close("ios","iOS","ES","2026-08",4.1,150),close("ios","iOS","ES","2026-09",4.1,150),
    close("ios","iOS","ES","2026-10",4.1,140),close("ios","iOS","ES","2026-11",4.1,160),
    ...pair("android","Android","ES","2026-10","2026-11").map(row=>({...row,ratingCountEom:row.ratingCountEom+1000000})),
    ...pair("huawei","Huawei","ES","2026-10","2026-11")];
  const h=D.monthlyNewReviewHistory(rows,[],scope,"2026-11",6);
  assert.deepEqual(plain(h.periods),["2026-06","2026-07","2026-08","2026-09","2026-10","2026-11"]);
  assert.deepEqual(plain(h.blocks.map(b=>b.platform)),["iOS"]);
  const cells=h.blocks[0].rows[0].cells;
  assert.equal(cells[0].available,true);assert.equal(cells[1],null);assert.equal(cells[2].reason,"MISSING_BASE");
  assert.equal(cells[3].reason,"NO_NEW_REVIEWS");assert.equal(cells[4].reason,"NO_NEW_REVIEWS");assert.equal(cells[5].available,true);
  const html=C.newReviewImpact(h,options);
  assert.match(html,/Falta uno de los dos cierres comparables/);assert.doesNotMatch(html,/data-platform="Android"|data-platform="Huawei"/);
  const empty=D.monthlyNewReviewHistory(rows,[],{...scope,country:"TR"},"2026-11");
  assert.match(C.newReviewImpact(empty,options),/Sin estimaciones publicables/);
});

test("shared Android history deduplicates listings globally, preserves unknown local volume, and rejects conflicting inputs",()=>{
  const shared={volumeScope:"SHARED_LISTING",volumeKey:"shared-android"};
  const androidPair=(key,country)=>[close(key,"Android",country,"2026-09",4.2,100,shared),close(key,"Android",country,"2026-10",4.25,120,shared)];
  const rows=[...androidPair("a-es","ES"),...androidPair("a-co","CO"),
    close("a-es","Android","ES","2026-11",4.2,140,shared),close("a-co","Android","CO","2026-11",4.3,140,shared),
    ...pair("ios-es","iOS","ES","2026-09","2026-10"),...pair("ios-co","iOS","CO","2026-09","2026-10")];
  const h=D.monthlyNewReviewHistory(rows,[],scope,"2026-11",2);
  assert.deepEqual(plain(h.blocks.map(b=>b.platform)),["iOS","Android"]);
  const [ios,android]=h.blocks;
  assert.equal(ios.total[0].newReviews,40);assert.equal(ios.total[0].rating,D.monthlyNewReviewImpact(rows,[],scope,"2026-10").summary.platforms.find(r=>r.platform==="iOS").rating);
  assert.equal(android.rows.length,1);assert.equal(android.rows[0].cells[0].newReviews,20);assert.equal(android.rows[0].cells[1].reason,"SHARED_CONFLICT");
  const local=D.monthlyNewReviewHistory(rows,[],{...scope,country:"ES",inferGeography:"NO"},"2026-11",2);
  const localRow=local.blocks.find(b=>b.platform==="Android").rows[0].cells[0];
  assert.equal(localRow.newReviews,null);assert.equal(localRow.volumeReason,"INFERENCE_DISABLED");assert.equal(localRow.rating,android.rows[0].cells[0].rating);
  const html=C.newReviewImpact(local,options);
  assert.match(html,/Ficha Android multipaís/);assert.match(html,/Volumen local N\/D: inferencia desactivada/);
});

test("history never calls server APIs and keeps one listing row per month",()=>{
  const app=fs.readFileSync(new URL("../src/App.html",import.meta.url),"utf8");
  const render=app.slice(app.indexOf("    function renderNewReviewImpact"),app.indexOf("    const benchmarkModels"));
  assert.doesNotMatch(render,/callServer|fetchReviewData|fetchTrends|google\.script/);
  const rows=Array.from({length:10},(_,i)=>pair(`i-${i}`,"iOS","ES","2026-10","2026-11")).flat();
  const h=D.monthlyNewReviewHistory(rows,[],scope,"2026-11",6);
  assert.equal(h.blocks[0].rows.length,10);assert.equal(h.blocks[0].total.at(-1).newReviews,200);
});
