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
const options={format:(v,n)=>v.toFixed(n),integer:String,compactInteger:String,signed:v=>v.toFixed(2),monthLabel:String,currentMonth:"2026-11",showScopes:true};
const plain=x=>JSON.parse(JSON.stringify(x));
const render=(rows,snapshot,selected,period,history,opts=options,limit=6,mobile=false)=>C.monthlyVoice(D.monthlyRatingMatrix(rows,snapshot,selected,period,limit,mobile),history,opts);
const platformSection=(html,platform)=>html.match(new RegExp(`<tbody data-platform="${platform}">[\\s\\S]*?<\\/tbody>`))?.[0]||"";
const newVoiceRows=html=>[...html.matchAll(/<tr class="monthly-voice-new" data-metric="[^"]+">[\s\S]*?<\/tr>/g)].map(match=>match[0]).join("");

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
  const html=render(rows,[],scope,"2026-11",history);
  assert.match(html,/data-platform="iOS"/);assert.match(html,/En curso/);assert.doesNotMatch(html,/2026-12|data-platform="Android"|Cobertura|Balance|Estables/);
  assert.match(render(rows,[],scope,"2026-11",history,{...options,currentMonth:"2026-12"}),/Cierre seleccionado/);
});

test("calendar gaps, missing bases, rounded rating, count resets and no growth never become false estimates",()=>{
  const rows=[...pair("ios","iOS","ES","2026-05","2026-06"),
    close("ios","iOS","ES","2026-08",4.1,150),close("ios","iOS","ES","2026-09",4.1,150),
    close("ios","iOS","ES","2026-10",4.1,140),close("ios","iOS","ES","2026-11",4.1,160),
    ...pair("android","Android","ES","2026-10","2026-11").map(row=>({...row,ratingCountEom:row.ratingCountEom+1000000})),
    ...pair("huawei","Huawei","ES","2026-10","2026-11")];
  const h=D.monthlyNewReviewHistory(rows,[],scope,"2026-11",6);
  assert.deepEqual(plain(h.periods),["2026-06","2026-07","2026-08","2026-09","2026-10","2026-11"]);
  assert.deepEqual(plain(h.blocks.map(b=>b.platform)),["iOS","Android","Huawei"]);
  assert.equal(h.blocks[2].rows[0].cells.at(-1).available,true);
  assert.equal(h.blocks[1].rows[0].cells.at(-1).newReviews,20);
  assert.equal(h.blocks[1].rows[0].cells.at(-1).rating,null);
  const cells=h.blocks[0].rows[0].cells;
  assert.equal(cells[0].available,true);assert.equal(cells[1],null);assert.equal(cells[2].reason,"MISSING_BASE");
  assert.equal(cells[3].reason,"NO_NEW_REVIEWS");assert.equal(cells[4].reason,"COUNT_DECREASE");assert.equal(cells[5].available,true);
  const html=render(rows,[],scope,"2026-11",h);
  assert.equal((html.match(/<table\b/g)||[]).length,1);
  assert.match(platformSection(html,"Huawei"),/Rating AppGallery/);
  assert.match(platformSection(html,"Huawei"),/Rating medio de las valoraciones del mes/);
  assert.doesNotMatch(html,/N\/D|>—</);
  assert.match(platformSection(html,"Android"),/El redondeo del rating acumulado impide una estimación fiable/);
  const empty=D.monthlyNewReviewHistory(rows,[],{...scope,country:"TR"},"2026-11");
  assert.match(render(rows,[],{...scope,country:"TR"},"2026-11",empty),/Sin cierres mensuales/);
});

test("shared listings are excluded from local and global history and platform totals; independent Android remains",()=>{
  const shared={volumeScope:"SHARED_LISTING",volumeKey:"shared-android"};
  const androidPair=(key,country)=>[close(key,"Android",country,"2026-09",4.2,100,shared),close(key,"Android",country,"2026-10",4.25,120,shared)];
  const rows=[...androidPair("a-es","ES"),...androidPair("a-co","CO"),
    close("a-es","Android","ES","2026-11",4.2,140,shared),close("a-co","Android","CO","2026-11",4.3,140,shared),
    ...pair("ios-es","iOS","ES","2026-09","2026-10"),...pair("ios-co","iOS","CO","2026-09","2026-10"),
    ...pair("a-tr","Android","TR","2026-09","2026-10"),...pair("a-mx","Android","MX","2026-09","2026-10"),
    ...pair("a-tr-hidden","Android","TR","2026-09","2026-10")];
  for(const row of rows.filter(r=>["a-tr","a-mx","a-tr-hidden"].includes(r.appKey)))row.ratingEom+=.012345;
  const snapshot=[{appKey:"a-tr-hidden",volumeScope:"SHARED_LISTING"}];
  const h=D.monthlyNewReviewHistory(rows,snapshot,scope,"2026-11",2);
  assert.deepEqual(plain(h.blocks.map(b=>b.platform)),["iOS","Android"]);
  const [ios,android]=h.blocks;
  assert.equal(ios.total[0].newReviews,40);assert.equal(android.total[0].newReviews,40);
  assert.deepEqual(plain(android.rows.map(row=>row.appKey)),["a-mx","a-tr"]);
  const local=D.monthlyNewReviewHistory(rows,snapshot,{...scope,country:"ES",inferGeography:"NO"},"2026-11",2);
  assert.deepEqual(plain(local.blocks.map(b=>b.platform)),["iOS"]);
  const localHtml=render(rows,snapshot,{...scope,country:"ES",inferGeography:"NO"},"2026-11",local,options,2);
  assert.match(platformSection(localHtml,"Android"),/Rating Google Play/);
  assert.doesNotMatch(platformSection(localHtml,"Android"),/Valoraciones acumuladas|Valoraciones del mes|Rating medio de las valoraciones del mes|Brecha vs. rating previo/);
  const tr=D.monthlyNewReviewHistory(rows,snapshot,{...scope,country:"TR"},"2026-11",2);
  assert.equal(tr.blocks[0].rows[0].appKey,"a-tr");
});

test("known count survives invalid rating precision; zero and counter resets stay distinct",()=>{
  const rows=[close("ios","iOS","MX","2026-05",4.83,76501),close("ios","iOS","MX","2026-06",4.82,76819),
    close("ios","iOS","MX","2026-07",4.820123,76819),close("ios","iOS","MX","2026-08",4.820123,76800),
    close("ios","iOS","MX","2026-09",4.820124,77200),close("ios","iOS","MX","2026-10",null,77300)];
  const h=D.monthlyNewReviewHistory(rows,[],{...scope,country:"MX"},"2026-10",5);
  const cells=h.blocks[0].rows[0].cells;
  assert.equal(cells[0].reason,"ROUNDING");assert.equal(cells[0].newReviews,318);assert.equal(cells[0].rating,null);
  assert.equal(cells[1].reason,"NO_NEW_REVIEWS");assert.equal(cells[1].newReviews,0);
  assert.equal(cells[2].reason,"COUNT_DECREASE");assert.equal(cells[2].newReviews,null);
  assert.equal(cells[3].available,true);assert.equal(cells[4].reason,"MISSING_BASE");assert.equal(cells[4].newReviews,100);
  const html=render(rows,[],{...scope,country:"MX"},"2026-10",h,options,5);
  assert.match(html,/El redondeo del rating acumulado impide una estimación fiable/);
  assert.match(newVoiceRows(html),/>318<\/b>/);
  assert.match(newVoiceRows(html),/>0<\/b>/);
  assert.doesNotMatch(newVoiceRows(html),/N\/D|>—<|Contador reducido/);
  const index=fs.readFileSync(new URL("../src/Index.html",import.meta.url),"utf8");
  assert.match(index,/Los chips son % de reseñas capturadas, no de valoraciones/);
  assert.match(index,/<h3 id="monthly-pulse-title">Voz nueva mes a mes<\/h3>/);
  assert.doesNotMatch(index,/id="new-review-impact"/);
});

test("history never calls server APIs and keeps one listing row per month",()=>{
  const app=fs.readFileSync(new URL("../src/App.html",import.meta.url),"utf8");
  const render=app.slice(app.indexOf("    let monthlyVoiceCache,"),app.indexOf("    async function loadMonthlyMix("));
  assert.doesNotMatch(render,/callServer|fetchReviewData|fetchTrends|google\.script/);
  const rows=Array.from({length:10},(_,i)=>pair(`i-${i}`,"iOS","ES","2026-10","2026-11")).flat();
  const h=D.monthlyNewReviewHistory(rows,[],scope,"2026-11",6);
  assert.equal(h.blocks[0].rows.length,10);assert.equal(h.blocks[0].total.at(-1).newReviews,200);
});


test("one aligned month header, omitted values, separate platform subtotal and listing scopes",()=>{
  const rows=[...pair("ios-es","iOS","ES","2026-10","2026-11"),...pair("ios-es2","iOS","ES","2026-10","2026-11"),...pair("ios-mx","iOS","MX","2026-10","2026-11"),...pair("android-es","Android","ES","2026-10","2026-11",{volumeScope:"SHARED_LISTING"})];
  const history=D.monthlyNewReviewHistory(rows,[],scope,"2026-11",2);
  const matrix=D.monthlyRatingMatrix(rows,[],scope,"2026-11",2);
  const html=C.monthlyVoice(matrix,history,options);
  assert.equal((html.match(/<table\b/g)||[]).length,1);
  assert.equal((html.match(/<thead>/g)||[]).length,1);
  assert.equal((html.match(/scope="col"/g)||[]).length,3); // Indicator + two calendar months
  const ios=platformSection(html,"iOS"),android=platformSection(html,"Android");
  assert.match(ios,/Total calculable/);assert.match(ios,/ios-es2/);assert.match(ios,/México/);
  assert.match(android,/Rating Google Play/);assert.doesNotMatch(android,/Valoraciones acumuladas|monthly-voice-new/);
  // Deliberately pass a partial history. November must not move to October.
  const partial={periods:["2026-11"],blocks:[{platform:"iOS",rows:[{appKey:"ios-es",countryCode:"ES",country:"España",cells:[{rating:4.83,newReviews:123,impact:.73,confidence:"HIGH"}]}]}]};
  const partialHtml=C.monthlyVoice(matrix,partial,options);
  assert.match(newVoiceRows(partialHtml),/<td class="" aria-label="Sin dato"><\/td><td class="latest">[\s\S]*123[\s\S]*4\.83/);
  assert.doesNotMatch(html,/N\/D|>—</);
});

test("monthly models are reused on async review distribution refresh and responsive window; only data and rating scope invalidate calculations",()=>{
  const app=fs.readFileSync(new URL("../src/App.html",import.meta.url),"utf8");
  const start=app.indexOf("    let monthlyVoiceCache,"),end=app.indexOf("    function renderMonthlyVoice(",start);
  const calls={matrix:0,history:0,published:0};
  const rows=pair("ios","iOS","ES","2026-10","2026-11");
  const sandbox={state:{country:"ES",evolutionApp:"BBVA Empresas",trends:rows,snapshot:[],meta:{dataDate:"2026-11-30"}},mobileViewport:{matches:false},selection:()=>({country:sandbox.state.country,platform:"ALL"}),withPublishedRatings:rows=>{calls.published++;return rows},D:{...D,monthlyRatingMatrix:(...args)=>{calls.matrix++;return D.monthlyRatingMatrix(...args)},monthlyNewReviewHistory:(...args)=>{calls.history++;return D.monthlyNewReviewHistory(...args)}}};
  vm.runInNewContext(app.slice(start,end),sandbox);
  const first=sandbox.monthlyVoiceModels("2026-11",rows);
  assert.equal(sandbox.monthlyVoiceModels("2026-11"),first);
  assert.deepEqual(calls,{matrix:1,history:1,published:0});
  sandbox.mobileViewport.matches=true;const mobile=sandbox.monthlyVoiceModels("2026-11");assert.notEqual(mobile,first);
  assert.equal(sandbox.monthlyVoiceModels("2026-11"),mobile);
  assert.deepEqual(plain(mobile.matrix.periods),["2026-10","2026-11"]);
  assert.deepEqual(calls,{matrix:1,history:1,published:0});
  sandbox.mobileViewport.matches=false;assert.equal(sandbox.monthlyVoiceModels("2026-11"),first);
  sandbox.state.country="MX";sandbox.monthlyVoiceModels("2026-11");
  sandbox.state.trends=[...rows];sandbox.monthlyVoiceModels("2026-11");
  sandbox.state.snapshot=[];sandbox.monthlyVoiceModels("2026-11");
  sandbox.state.meta.dataDate="2026-12-01";sandbox.monthlyVoiceModels("2026-11");
  sandbox.state.evolutionApp="Otra";sandbox.monthlyVoiceModels("2026-11");
  sandbox.monthlyVoiceModels("2026-10");
  assert.deepEqual(calls,{matrix:7,history:7,published:6});
});


test("compact matrix labels each indicator once per group, preserves all values and shares layout across desktop and mobile",()=>{
  const rows=[];
  for(let m=5;m<=11;m++){
    const month=`2026-${String(m).padStart(2,"0")}`;
    rows.push(close("ios-es","iOS","ES",month,4+(m-5)*.021234,100+(m-5)*40),
      close("android-es","Android","ES",month,4.6,10000,{volumeScope:"SHARED_LISTING"}),
      close("huawei-es","Huawei","ES",month,5,0));
  }
  const selected={...scope,country:"ES"};
  const opts={...options,showScopes:false};
  const previousIcons=browser.MarketPlatformIcons;
  browser.MarketPlatformIcons={iOS:"data:image/svg+xml;base64,YQ==",Android:"data:image/svg+xml;base64,Yg==",Huawei:"data:image/svg+xml;base64,Yw=="};
  try{
    for(const mobile of [false,true]){
      const limit=mobile?2:6;
      const matrix=D.monthlyRatingMatrix(rows,[],selected,"2026-11",limit,mobile);
      const history=D.monthlyNewReviewHistory(rows,[],selected,"2026-11",limit,mobile);
      const original=plain({matrix,history});
      const html=C.monthlyVoice(matrix,history,opts);
      const ios=platformSection(html,"iOS"),android=platformSection(html,"Android"),huawei=platformSection(html,"Huawei");
      assert.deepEqual(plain({matrix,history}),original);
      assert.equal((html.match(/scope="col"/g)||[]).length,limit+1);
      assert.equal((html.match(/class="monthly-voice-section"/g)||[]).length,3);
      assert.equal((html.match(/class="platform-logo"/g)||[]).length,3);
      for(const [platform,block,store] of [["iOS",ios,"Rating Apple Store"],["Android",android,"Rating Google Play"],["Huawei",huawei,"Rating AppGallery"]]){
        const heading=block.match(/<tr class="monthly-voice-section">[\s\S]*?<\/tr>/)?.[0];
        assert.ok(heading);
        assert.match(heading,new RegExp(`<strong>${platform}</strong></div>`));
        assert.doesNotMatch(heading,/<small>|Apple Store|App Store|Google Play|AppGallery/);
        assert.ok(block.includes(store));
      }
      for(const [key,name] of [["store-rating","Rating Apple Store"],["store-count","Valoraciones acumuladas"],["new-rating","Rating medio de las valoraciones del mes"],["new-count","Valoraciones del mes"],["new-effect","Brecha vs. rating previo"]]){
        assert.equal((ios.match(new RegExp(`data-metric="${key}"`,"g"))||[]).length,1);
        assert.equal((ios.match(new RegExp(`class="monthly-voice-label">${name}<`,"g"))||[]).length,1);
      }
      assert.equal((html.match(/class="monthly-voice-label">Rating ponderado</g)||[]).length,1);
      assert.doesNotMatch(android,/data-metric="store-count"|data-metric="new-/);
      assert.match(huawei,/>0<\/b>/);
      assert.match(ios,/scope="rowgroup"/);
      assert.doesNotMatch(html,/N\/D|>—<|2026-12/);
    }
  }finally{browser.MarketPlatformIcons=previousIcons;}
  const index=fs.readFileSync(new URL("../src/Index.html",import.meta.url),"utf8");
  assert.match(index,/<details class="monthly-voice-help"><summary>Cómo leerlo<\/summary>/);
});

test("combined rating states the actual weighting method, including simple and mixed histories",()=>{
  const selected={...scope,country:"ES"};
  const month1="2026-09",month2="2026-10",month3="2026-11";
  const rows=[
    close("ios","iOS","ES",month1,4,10,{countryPlatformWeight:3}),
    close("android","Android","ES",month1,5,50,{countryPlatformWeight:1}),
    close("ios","iOS","ES",month2,4,10),close("android","Android","ES",month2,5,30),
    close("ios","iOS","ES",month3,4,null),close("android","Android","ES",month3,5,null)
  ];
  const matrix=D.monthlyRatingMatrix(rows,[],selected,month3,3);
  assert.deepEqual(plain(matrix.rows[0].cells.map(cell=>[cell.rating,cell.ratingMethod])),[[4.25,"CATALOG"],[4.75,"VOLUME"],[4.5,"SIMPLE"]]);
  const html=C.monthlyVoice(matrix,null,{...options,showScopes:false});
  assert.match(html,/class="monthly-voice-label">Rating medio</);
  for(const name of ["Ponderado por pesos del catálogo","Ponderado por volumen de valoraciones","Media simple"])assert.ok(html.includes(`title="${name}"`));
  const weighted=D.monthlyRatingMatrix(rows,[],selected,month2,2);
  assert.match(C.monthlyVoice(weighted,null,options),/class="monthly-voice-label">Rating ponderado</);
  const simple=D.monthlyRatingMatrix(rows,[],selected,month3,1);
  assert.match(C.monthlyVoice(simple,null,options),/class="monthly-voice-label">Rating medio simple</);
});

test("platform order, single listing layout and like-for-like monthly deltas across desktop and mobile",()=>{
  const selected={...scope,country:"ES"};
  const periods=["2026-07","2026-08","2026-09","2026-10","2026-11"];
  const store=[4,4.2,4.3,4.1,4.1],notes=[4.3,4.5,null,4.7,4.5];
  const rows=periods.flatMap((month,i)=>[
    close("a","Android","ES",month,4.5+i*.02,1000+i*10,{volumeScope:"SHARED_LISTING"}),
    close("i","iOS","ES",month,store[i],100+i*10),close("h","Huawei","ES",month,5,1)
  ]);
  const history={periods,blocks:[{platform:"iOS",rows:[{appKey:"i",countryCode:"ES",country:"España",cells:notes.map((rating,i)=>({rating,newReviews:10,impact:rating===null?null:rating-4.1,confidence:"HIGH"}))}]}]};
  const opts={...options,showScopes:false,signed:v=>(v>0?"+":"")+v.toFixed(2)};
  const cells=(html,metric)=>[...html.match(new RegExp(`<tr[^>]*data-metric="${metric}"[^>]*>[\\s\\S]*?<\\/tr>`))[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m=>m[1]);
  const full=C.monthlyVoice(D.monthlyRatingMatrix(rows,[],selected,periods.at(-1),5),history,opts);
  assert.deepEqual([...full.matchAll(/<tbody data-platform="([^"]+)"/g)].map(m=>m[1]),["iOS","Android","Huawei"]);
  const ios=platformSection(full,"iOS");
  assert.deepEqual([...ios.matchAll(/data-metric="([^"]+)"/g)].map(m=>m[1]),["store-rating","store-count","new-count","new-rating","new-effect"]);
  assert.doesNotMatch(ios,/Ficha independiente|monthly-voice-listing/);
  const storeCells=cells(ios,"store-rating"),noteCells=cells(ios,"new-rating");
  assert.doesNotMatch(storeCells[0],/<em/);assert.match(storeCells[1],/class="delta-up"[^>]*>\+0\.20<\/em>/);
  assert.match(storeCells[3],/class="delta-down"[^>]*>-0\.20<\/em>/);assert.doesNotMatch(storeCells[4],/<em/);
  assert.match(noteCells[1],/class="delta-up"[^>]*>\+0\.20<\/em>/);assert.equal(noteCells[2],"");
  assert.doesNotMatch(noteCells[3],/<em/);assert.match(noteCells[4],/class="delta-down"[^>]*>-0\.20<\/em>/);
  assert.doesNotMatch(cells(ios,"new-effect").join(""),/<em/);
  const mobile=platformSection(C.monthlyVoice(D.monthlyRatingMatrix(rows,[],selected,periods.at(-1),2,true),history,opts),"iOS");
  assert.equal(cells(mobile,"new-rating")[1],noteCells[4]);
  assert.equal(cells(mobile,"store-rating")[1],storeCells[4]);
  assert.doesNotMatch(platformSection(full,"Android"),/data-metric="new-/);
  assert.doesNotMatch(platformSection(full,"Huawei"),/<em/);
});


test("monthly help contains the provisional-month note and explains the actual impact formula in every supported language",()=>{
  const index=fs.readFileSync(new URL("../src/Index.html",import.meta.url),"utf8");
  const app=fs.readFileSync(new URL("../src/App.html",import.meta.url),"utf8");
  const start=index.indexOf('<details class="monthly-voice-help">'),end=index.indexOf('</details>',start);
  assert.ok(start>=0&&end>start);
  const help=index.slice(start,end);
  const copies=["Cierre mensual: último dato disponible. El mes en curso es provisional; una celda vacía significa sin dato.", "Rating medio: pesos del catálogo; si no hay, volumen; si tampoco hay volumen, media simple. Chips de rating y nota: cambio vs. mes anterior visible.", "Valoraciones del mes: aumento neto del contador. Su rating medio se estima con los ratings y volúmenes de dos cierres consecutivos, no solo con las reseñas escritas. Los totales se ponderan por las valoraciones de las fichas calculables.", "Brecha vs. rating previo: Diferencia entre el rating medio estimado de las valoraciones del mes y el rating acumulado del mes anterior de la misma ficha. Ejemplo: 4,78 − 4,14 = +0,64 puntos. Una brecha positiva favorece la mejora del rating acumulado; no es su variación.", "Reseñas: promotores (5 estrellas), neutros (4), detractores (1–3). Los chips son % de reseñas capturadas, no de valoraciones. Se aplican Comentarios e Inferir datos; con No se excluyen las geografías inferidas o validadas."];
  for(const copy of copies){
    assert.ok(help.includes(`<span>${copy}</span>`));
    assert.equal(index.split(copy).length,2,"Help copy occurs exactly once");
  }
  assert.equal((help.match(/<span>/g)||[]).length,5);
  assert.match(index.slice(index.indexOf('<div class="monthly-matrix-note">'),start),/id="monthly-shared-note"/);
  const translations=app.slice(app.indexOf('    const interfaceCopy='),app.indexOf('    };',app.indexOf('    const interfaceCopy='))+6);
  const sandbox={};vm.runInNewContext(translations+'\nglobalThis.copy=interfaceCopy;',sandbox);
  for(const copy of copies){
    assert.equal(sandbox.copy[copy].length,2);
    assert.ok(sandbox.copy[copy].every(Boolean));
  }
  const caption='Brecha vs. rating previo';
  const detail='Diferencia entre el rating medio estimado de las valoraciones del mes y el rating acumulado del mes anterior de la misma ficha. Ejemplo: 4,78 − 4,14 = +0,64 puntos. Una brecha positiva favorece la mejora del rating acumulado; no es su variación.';
  assert.ok(app.includes(JSON.stringify([caption,detail])),"Excel metadata uses the exact explanation from the help");
  assert.deepEqual(Array.from(sandbox.copy[caption]),["Gap vs. previous rating","Önceki puana göre fark"]);
  for(const copy of ['Histórico hasta el mes seleccionado · ratings, valoraciones del mes, brecha vs. rating previo y distribución de reseñas por plataforma','Rating medio estimado de las valoraciones del mes menos rating acumulado del mes anterior de la misma ficha.','Media de las brechas de las fichas calculables, ponderada por sus valoraciones del mes.'])assert.ok(sandbox.copy[copy]?.every(Boolean));
  const selected={...scope,country:"ES"};
  // Use integer counts and full precision for the documented example.
  const rows=[close("ios","iOS","ES","2026-10",4.14,100),
    close("ios","iOS","ES","2026-11",(4.14*100+4.78*40)/140,140)];
  const actual=D.monthlyNewReviewImpact(rows,[],selected,"2026-11").rows[0];
  assert.equal(actual.available,true);
  assert.equal(actual.rating.toFixed(2),"4.78");
  assert.equal(actual.impact.toFixed(2),"0.64");
  assert.notEqual(actual.impact.toFixed(2),(actual.currentRating-actual.previousRating).toFixed(2));
  const exportRows=[];
  const html=render(rows,[],selected,"2026-11",D.monthlyNewReviewHistory(rows,[],selected,"2026-11",2),{...options,showScopes:false,exportRows},2);
  assert.match(html,/data-metric="new-effect"[\s\S]*?Brecha vs\. rating previo[\s\S]*?0\.64/);
  assert.doesNotMatch(html,/Efecto vs\. rating previo/);
  const metric=exportRows.find(row=>row[3]===caption&&row[1]==="iOS");
  assert.equal(metric[4],"Puntos");
  assert.equal(metric.at(-1),actual.impact);
});

test('captured review distribution follows effect, keeps zero segments, and exports identical numbers for the same visible months',async()=>{
  const selected={...scope,country:'ES'};
  const rows=[...pair('ios','iOS','ES','2026-10','2026-11'),
    ...pair('shared','Android','ES','2026-10','2026-11',{volumeScope:'SHARED_LISTING'}),
    close('h','Huawei','ES','2026-11',5,1)];
  const points=[{month:'2026-11',country:'ES',platform:'iOS',promoters:3,neutral:2,detractors:2,total:7,percentages:[43,29,29]},
    {month:'2026-10',country:'ES',platform:'Android',promoters:0,neutral:0,detractors:2,total:2,percentages:[0,0,100]},
    {month:'2026-11',country:'ES',platform:'Huawei',promoters:0,neutral:0,detractors:0,total:0,percentages:[]},
    {month:'2026-12',country:'ES',platform:'iOS',promoters:1,neutral:0,detractors:0,total:1,percentages:[100,0,0]}];
  const matrix=D.monthlyRatingMatrix(rows,[],selected,'2026-11',6),history=D.monthlyNewReviewHistory(rows,[],selected,'2026-11',6),exportRows=[];
  const html=C.monthlyVoice(matrix,history,{...options,showScopes:false,reviewMix:points,exportRows});
  const ios=platformSection(html,'iOS'),android=platformSection(html,'Android');
  assert.ok(ios.indexOf('data-metric="new-effect"')<ios.indexOf('data-metric="mix-base"'));
  assert.match(ios,/data-metric="mix-promoters"[\s\S]*?<b>3<\/b><small class="monthly-voice-share">43 %<\/small>/);
  assert.match(ios,/data-metric="mix-detractors"[\s\S]*?<b>2<\/b><small class="monthly-voice-share">29 %<\/small>/);
  assert.match(ios.match(/<tr[^>]*data-metric="mix-neutral"[\s\S]*?<\/tr>/)[0],/<b>2<\/b><small class="monthly-voice-share">29 %<\/small>/);
  assert.match(android,/data-metric="mix-promoters"[\s\S]*?<b>0<\/b><small class="monthly-voice-share">0 %<\/small>/);
  assert.match(android.match(/<tr[^>]*data-metric="mix-neutral"[\s\S]*?<\/tr>/)[0],/<b>0<\/b><small class="monthly-voice-share">0 %<\/small>/);
  assert.match(android.match(/<tr[^>]*data-metric="mix-detractors"[\s\S]*?<\/tr>/)[0],/<b>2<\/b><small class="monthly-voice-share">100 %<\/small>/);
  assert.doesNotMatch(android,/data-metric="store-count"|data-metric="new-count"/);
  assert.doesNotMatch(platformSection(html,'Huawei'),/data-metric="mix-/);
  assert.doesNotMatch(html,/2026-12|N\/D/);
  const metric=(platform,name)=>exportRows.find(row=>row[1]===platform&&row[3]===name);
  assert.deepEqual(plain(metric('iOS','Reseñas capturadas').slice(5)),[null,7]);
  assert.deepEqual(plain(metric('iOS','Promotores').slice(5)),[null,3]);
  assert.deepEqual(plain(metric('iOS','Promotores · % de reseñas').slice(4)),['%',null,43]);
  assert.deepEqual(plain(metric('iOS','Neutros').slice(5)),[null,2]);
  assert.deepEqual(plain(metric('iOS','Detractores · % de reseñas').slice(5)),[null,29]);
  assert.deepEqual(plain(metric('Android','Promotores').slice(5)),[0,null]);
  assert.equal(metric('Android','Valoraciones acumuladas'),undefined);
  assert.deepEqual(plain(metric('iOS','Neutros · % de reseñas').slice(4)),['%',null,29]);
  assert.deepEqual(plain(metric('Android','Neutros · % de reseñas').slice(5)),[0,null]);
  assert.equal(metric('Huawei','Reseñas capturadas'),undefined);
  assert.ok(exportRows.every(row=>row.length===matrix.periods.length+5));
  // Test actual OOXML writer, including blank cells, numeric zero and share.
  const workbook={window:{},Blob,TextEncoder};vm.runInNewContext(clientScript(fs.readFileSync(new URL('../src/Workbook.html',import.meta.url),'utf8')),workbook);
  const sheet={name:'Voz nueva mes a mes',filters:[['Inferir datos','No']],header:['Geografía','Plataforma','Ámbito','Indicador','Unidad',...matrix.periods],rows:exportRows};
  const bytes=Buffer.from(await workbook.window.MarketsWorkbook.build([sheet]).arrayBuffer()),entries=new Map();
  for(let offset=0;bytes.readUInt32LE(offset)===0x04034b50;){const length=bytes.readUInt32LE(offset+18),nameLength=bytes.readUInt16LE(offset+26),start=offset+30+nameLength;entries.set(bytes.toString('utf8',offset+30,start),bytes.toString('utf8',start,start+length));offset=start+length;}
  const xml=entries.get('xl/worksheets/sheet1.xml'),numRow=entry=>exportRows.indexOf(entry)+4;
  assert.match(entries.get('xl/workbook.xml'),/Voz nueva mes a mes/);
  assert.match(xml,/Inferir datos/);
  const n=numRow(metric('iOS','Promotores · % de reseñas'));
  assert.match(xml,new RegExp(`<c r="G${n}"><v>43<\\/v><\\/c>`));assert.doesNotMatch(xml,new RegExp(`r="F${n}"`));
  assert.match(xml,new RegExp(`<c r="F${numRow(metric('Android','Promotores'))}"><v>0<\\/v><\\/c>`));
});


test('all three review segments share the same semantic count and percentage colors',()=>{
  const css=fs.readFileSync(new URL('../src/DesignSystem.html',import.meta.url),'utf8');
  for(const [segment,tone] of [['promoters','positive'],['neutral','warning'],['detractors','alert']]){
    const rule=css.split('.monthly-voice-sentiment[data-metric="mix-'+segment+'"]{')[1].split('}')[0];
    assert.ok(rule.includes('--mix-tone:var(--color-primary-text-'+tone+')'));
    assert.ok(rule.includes('--mix-bg:var(--color-primary-bg-'+tone+'-subtle)'));
  }
  assert.match(css,/\.monthly-voice-mix-value b\{color:var\(--mix-tone\)/);
  assert.match(css,/\.monthly-voice-mix-value \.monthly-voice-share\{[^}]*color:var\(--mix-tone\);background:var\(--mix-bg\)/);
});
