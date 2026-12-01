import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {clientScript} from './client-script.mjs';

const read=name=>fs.readFileSync(new URL('../src/'+name+'.html',import.meta.url),'utf8');
const row=(countryCode,platform,appName,rating,extra={})=>({countryCode,platform,appName,rating,
  appKey:[countryCode,platform,appName].join('|'),segment:'BANK',rankingComplete:true,ratingCount:100,
  delta30d:0.02,storeUrl:'https://example.test/store',...extra});
const snapshot=[row('ES','iOS','Banco <Rival>',4.7),row('ES','iOS','BBVA',4.7,{isBbva:true}),
  row('ES','iOS','Tercero',3.9),row('ES','Android','BBVA',4.5,{isBbva:true,rankingComplete:false}),
  row('ES','Android','Banco <Rival>',4.3,{rankingComplete:false}),row('ES','Huawei','BBVA',5,{isBbva:true}),
  row('MX','iOS','BBVA',4.8,{isBbva:true}),row('ES','iOS','Sin rating',null)];

function fixture(rows=snapshot,language='es-ES'){
  const nodes=new Map(),calls=[];
  const node=id=>{
    if(!nodes.has(id)){
      const classes=new Set();
      nodes.set(id,{id,innerHTML:'',textContent:'',children:[],classList:{add:(...args)=>args.forEach(v=>classes.add(v)),
        remove:(...args)=>args.forEach(v=>classes.delete(v)),contains:v=>classes.has(v),toggle:(v,on)=>on?classes.add(v):classes.delete(v)},querySelector:()=>null});
    }
    return nodes.get(id);
  };
  const window={matchMedia:()=>({matches:false}),MarketRadarFlags:{},MarketPlatformIcons:{iOS:'data:image/svg+xml,ios',Android:'data:image/svg+xml,android',Huawei:'data:image/svg+xml,huawei'},requestAnimationFrame:cb=>cb()};
  const bootstrap={meta:{countries:[{code:'ES'},{code:'MX'}],dataDate:'2026-12-01',webVersion:'test',codeVersion:'test',logos:{}},snapshot:rows,trends:[],userContext:{isAdmin:false}};
  const ctx=vm.createContext({window,navigator:{languages:[language],connection:{saveData:true}},performance,
    document:{addEventListener(){},getElementById:node,querySelectorAll:()=>[],visibilityState:'visible'},
    calls,bootstrap});
  for(const name of ['Domain','Components','Charts'])vm.runInContext(clientScript(read(name)),ctx);
  // Exercise the real loadBootstrap -> renderDashboard -> renderBenchmark -> renderPlatformBoard path.
  // Stub only the RPC, the already-bound filter UI and telemetry; never replace the renderers.
  const script=clientScript(read('App')).replace(/\}\)\(\);\s*$/,`
    callServer=async method=>{calls.push(method);return bootstrap;};
    radarFilters.benchmark={render(){}};trackUsage=()=>{};
    globalThis.ui={load:loadBootstrap,select:(country,weighted)=>{state.country=country;state.benchmarkWeighted=weighted;renderDashboard()},sheets:exportSheets.benchmark};
  })();`);
  vm.runInContext(script,ctx);
  return {node,calls,ui:ctx.ui};
}
const count=(html,pattern)=>(html.match(pattern)||[]).length;

test('non-empty bootstrap unlocks the real benchmark screen; markets, logos, links and tied ranks render and export consistently',async()=>{
  const f=fixture();await f.ui.load();
  assert.ok(f.node('loader').classList.contains('done'),f.node('loader-detail').textContent);
  assert.equal(f.node('loader').classList.contains('failed'),false);
  const html=f.node('benchmark-grid').innerHTML;
  assert.equal(count(html,/class="platform-board"/g),3);
  assert.equal(count(html,/class="rank-item"/g),6);
  assert.match(html,/Banco &lt;Rival&gt;/);assert.match(html,/class="rank-row bbva market-link"/);
  assert.match(html,/class="platform-logo"/);assert.match(html,/target="_blank" rel="noopener noreferrer"/);
  assert.match(html,/Ranking parcial · datos disponibles/);assert.doesNotMatch(html,/Sin rating/);
  assert.deepEqual(Array.from(f.ui.sheets.get('iOS').rows,r=>r[0]),[1,1,3]);
  assert.match(html,/<span class="rank-number">3<\/span>/);
  assert.deepEqual(f.calls,['bootstrap']);
});

test('weighted and all-market benchmark reuse the renderer without extra RPCs or artificial store links',async()=>{
  const f=fixture();await f.ui.load();f.ui.select('ES',true);
  let html=f.node('benchmark-grid').innerHTML;
  assert.equal(count(html,/class="platform-board"/g),1);assert.equal(count(html,/class="rank-item"/g),3);
  assert.match(html,/Ponderado/);assert.doesNotMatch(html,/class="rank-row[^\"]*market-link/);
  assert.equal(f.ui.sheets.get('Ponderado').rows.length,3);assert.equal(f.ui.sheets.has('iOS'),false);
  f.ui.select('ALL',false);html=f.node('benchmark-grid').innerHTML;
  assert.equal(count(html,/class="benchmark-country"/g),2);assert.equal(count(html,/class="platform-board"/g),4);
  assert.match(html,/España/);assert.match(html,/México/);
  f.ui.select('ES',false);assert.equal(count(f.node('benchmark-grid').innerHTML,/class="platform-board"/g),3);
  assert.deepEqual(f.calls,['bootstrap']);
});

test('empty bootstrap is still usable and the partial-ranking notice is translated',async()=>{
  const empty=fixture([]);await empty.ui.load();assert.ok(empty.node('loader').classList.contains('done'));
  assert.match(empty.node('benchmark-grid').innerHTML,/Benchmark sin datos/);
  const english=fixture(snapshot,'en-GB');await english.ui.load();
  assert.ok(english.node('loader').classList.contains('done'),english.node('loader-detail').textContent);
  assert.match(english.node('benchmark-grid').innerHTML,/Partial ranking · available data/);
});
