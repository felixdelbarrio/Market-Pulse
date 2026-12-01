import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { clientScript } from './client-script.mjs';

const read = name => fs.readFileSync(new URL(`../src/${name}.html`, import.meta.url), 'utf8');

function filterBindings({ crypto, sessionStorage, browserCountry = "ES" } = {}) {
  const bindings = {}, calls = [], controls = new Map(), handlers = new Map();
  const context = vm.createContext({
    navigator: { language: 'es' },
    sessionStorage,
    document: {
      addEventListener() {},
      getElementById(id) {
        if (!controls.has(id)) controls.set(id, { id, addEventListener(type, callback) { handlers.set(id + ":" + type, callback); } });
        return controls.get(id);
      }
    },
    window: {
      crypto,
      matchMedia() {},
      MarketsUI: { option() { return ''; } },
      MarketsDomain: { browserMarket: () => browserCountry, config: { countries: { ES: 'España', MX: 'México' }, platforms: ['iOS', 'Android'] } },
      MarketRadarFilters: {
        searchable() { return { refresh() {} }; },
        create(root, binding) {
          bindings[root.id] = binding;
          return { render() {} };
        }
      }
    },
    calls
  });
  const script = clientScript(read('App')).replace(/\}\)\(\);\s*$/, `
    renderEvolution = () => calls.push({...monthlyFilters});
    renderGeographyTabs = (_target,_codes,_country,onSelect) => {globalThis.selectGeography=onSelect};
    trackUsage=()=>{};
    loadTrends=()=>calls.push({country:state.country,app:state.evolutionApp,year:state.periodYear,month:state.periodMonth,...monthlyFilters});
    globalThis.marketTabs=()=>renderDashboardMarkets("evolution");
    globalThis.commentTabs=()=>renderReviewMarkets({},reviewScope());
    loadReviews = () => calls.push({ page: 0, ...reviewScope() });
    loadAnalytics = (localOnly=false) => calls.push({ ...annualScope(), entity: analyticsEntity, localOnly });
    renderAdminSubscribers = rows => calls.push(adminSubscriberFilterRows(rows).map(row => row.email));
    globalThis.setup = ({scope, cohort, rows}) => {
      Object.assign(state,scope);
      if (cohort) reviewDrilldown={scope:cohort,label:"Detalle"};
      if (rows) state.adminCenter={subscribers:rows};
      bindRadarFilters();
      bindEvolutionFilters();
    };
    activateView = view => { if (view === "reviews") loadReviews(); };
    globalThis.openCohort = openReviewCohort;
    globalThis.sessionId = usageSessionId;
  })();`);
  vm.runInContext(script, context);
  return { bindings, calls, handlers, setup: context.setup, openCohort: context.openCohort, sessionId: context.sessionId,marketTabs:context.marketTabs,commentTabs:context.commentTabs,selectGeography:code=>context.selectGeography(code) };
}

const copy = value => JSON.parse(JSON.stringify(value));

test('review chips preserve drill-down context and restore and show all reset the scope', () => {
  const { bindings, calls, setup } = filterBindings();
  const dates = {start:'2026-08-01',end:'2026-09-01'};
  setup({scope:{country:'MX',platform:'Android',meta:{countries:[{code:'ES'},{code:'MX'}]}},cohort:{...dates,country:'ES',platform:'iOS',segment:'NEUTRAL',topic:'01',reviewKey:'a'}});
  const reviews = bindings['review-filters'];
  const initial = reviews.initial(), all = reviews.all();
  reviews.commit({...reviews.applied(),topic:''});
  reviews.commit(initial,'restore');
  reviews.commit(all,'all');
  const [year,month]=initial.end.split('-').map(Number);
  assert.equal((Date.parse(initial.end)-Date.parse(initial.start))/86400000+1,new Date(Date.UTC(year,month,0)).getUTCDate());
  assert.deepEqual(copy(reviews.fixedChips),['start','end']);
  assert.deepEqual(copy(calls), [
    {page:0,...dates,country:'ES',platform:'iOS',segment:'NEUTRAL',topic:'',reviewKey:'a'},
    {page:0,...initial,reviewKey:''},
    {page:0,...all,reviewKey:''}
  ]);
  assert.equal(initial.country,'ES');
  assert.equal(initial.platform,'ALL');
  assert.equal(initial.app,'BBVA Empresas');
  assert.equal(all.country,'ES');
  assert.deepEqual(copy(reviews.omitChips),['country']);
  assert.ok(reviews.alwaysChips.includes('platform'));
  assert.equal(all.segment,'');
});

test('comments resolve an unsupported browser market and global drill-downs to one geography', () => {
  const { bindings, calls, setup, openCohort } = filterBindings({browserCountry:'ALL'});
  setup({scope:{meta:{countries:[{code:'ES'},{code:'MX'}]}}});
  const reviews = bindings['review-filters'];
  assert.equal(reviews.initial().country,'ES');
  reviews.commit({...reviews.applied(),country:'MX'},'apply');
  openCohort({country:'ALL',app:'BBVA Empresas',topic:'01',reviewKey:'aggregate'},'Global');
  assert.deepEqual(copy(calls.at(-1)),{page:0,country:'MX',app:'BBVA Empresas',topic:'01',reviewKey:''});
  openCohort({country:'ES',app:'BBVA Empresas',topic:'01'},'España');
  assert.equal(calls.at(-1).country,'ES');
});

test('annual filters use the browser country and preserve the KPI app until scoped validation', () => {
  const { bindings, calls, handlers, setup } = filterBindings();
  setup({scope:{country:'MX',platform:'Android'}});
  const analytics = bindings['analytics-filters'], initial = analytics.initial();
  assert.equal(initial.country,'ES');
  assert.match(initial.year,/^\d{4}$/);
  assert.deepEqual(copy(analytics.alwaysChips),['country','year','audience','inferGeography']);
  handlers.get('analytics-entity:change')({target:{value:'Banco Central'}});
  const year=String(Number(initial.year)-1);
  analytics.commit({...analytics.applied(),year});
  assert.deepEqual(copy(calls), [
    {...initial,entity:'Banco Central',localOnly:true},
    {...initial,year,entity:'Banco Central',localOnly:false}
  ]);
});

test('subscriber filters distinguish no restriction, exact all and any selected market', () => {
  const { bindings, calls, setup } = filterBindings();
  setup({rows:[
    {email:'all',active:true,countries:['ALL'],platforms:['ALL']},
    {email:'es',active:true,countries:['ES'],platforms:['iOS']},
    {email:'mx',active:false,countries:['MX'],platforms:['Android']}
  ]});
  const admin = bindings['subscriber-filters'];
  const defaults = admin.initial();
  const markets = admin.choose('countries',admin.choose('countries',defaults.countries,'ES'),'MX');
  admin.commit({...defaults,countries:markets});
  admin.commit({...defaults,countries:markets,status:'PAUSED'});
  admin.commit({...defaults,countries:admin.choose('countries',markets,'ALL')});
  admin.commit(admin.all());
  assert.deepEqual(copy(calls), [['es','mx'],['mx'],['all'],['all','es','mx']]);
});

test('market controls follow the review filters and the old return control is absent', () => {
  const index = read('Index');
  assert.match(index,/id="review-filters"[\s\S]+id="review-markets"[\s\S]+id="review-results"/);
  assert.doesNotMatch(index,/review-return|Volver a Analítica/);
});

test('telemetry replaces legacy insecure identifiers and reuses the secure identifier for the tab', () => {
  let stored = '1699999999999-legacy';
  let generated = 0;
  const { sessionId } = filterBindings({
    crypto: { getRandomValues(bytes) { generated++; return bytes.fill(0xa5); } },
    sessionStorage: { getItem: () => stored, setItem: (_, value) => { stored = value; } }
  });
  assert.equal(sessionId(), 'a5'.repeat(16));
  assert.equal(sessionId(), stored);
  assert.equal(generated, 1);
  assert.equal(filterBindings().sessionId(), '');
});

test('comments keep filters editable and ignore out-of-order results and errors after navigation', async () => {
  const nodes = new Map(), pending = [];
  const getNode = id => {
    if (!nodes.has(id)) nodes.set(id, {
      options:[{}], innerHTML:'', busy:'false', replaceChildren(){ this.innerHTML=''; },
      setAttribute(name,value){ if (name==='aria-busy') this.busy=value; }
    });
    return nodes.get(id);
  };
  const context = vm.createContext({
    navigator:{language:'es'}, performance, pending,
    document:{addEventListener(){},getElementById:getNode},
    window:{matchMedia(){}, MarketsDomain:{}, MarketsUI:{loading:()=> 'loading',empty:()=> 'empty'}}
  });
  const script = clientScript(read('App')).replace(/\}\)\(\);\s*$/, `
    renderReviewMarkets=()=>{};
    renderReviewCard=row=>row.key;
    trackReady=()=>{};
    radarFilters.reviews={render(){}};
    fetchReviewData=(_method,scope)=>new Promise((resolve,reject)=>pending.push({scope,resolve,reject}));
    globalThis.select=(country,audience="")=>{
      state.view="reviews";
      reviewSelection={country,audience};
      return loadReviews();
    };
    globalThis.navigate=()=>{state.view="analytics"};
  })();`);
  vm.runInContext(script, context);
  const a=context.select('ES'), b=context.select('MX','BEI_ONLY'), c=context.select('TR','BEI_EXTENDED');
  await Promise.resolve();
  assert.equal(pending.length,1);
  assert.equal(pending[0].scope.country,'TR');
  assert.equal(pending[0].scope.audience,'BEI_EXTENDED');
  const d=context.select('CO');
  await Promise.resolve();
  assert.equal(getNode('review-results').busy,'true');
  pending[1].resolve({topics:{},counts:{CO:1},rows:[{key:'new'}],total:1,size:25});
  await d;
  pending[0].resolve({topics:{},counts:{TR:1},rows:[{key:'old'}],total:1,size:25});
  await Promise.all([a,b,c]);
  assert.equal(getNode('review-results').innerHTML,'new');
  assert.equal(getNode('review-results').busy,'false');
  const e=context.select('ES');
  await Promise.resolve();
  context.navigate();
  pending[2].reject(new Error('late'));
  await e;
  assert.equal(getNode('review-results').innerHTML,'loading');
  assert.equal(getNode('review-results').busy,'false');
});

test('monthly audience and inference are applied and reset independently of annual and comments', () => {
  const {bindings, calls, setup} = filterBindings();
  setup({scope:{evolutionApp:'BBVA Empresas',periodYear:'2026',periodMonth:'11'}});
  const monthly = bindings['evolution-filters'], annual = bindings['analytics-filters'], comments = bindings['review-filters'];
  for (const view of [monthly, annual, comments]) {
    assert.ok(view.alwaysChips.includes('audience'));
    assert.ok(view.alwaysChips.includes('inferGeography'));
  }
  monthly.commit({...monthly.applied(), audience:'BEI_ONLY', inferGeography:'NO'});
  assert.deepEqual(copy(calls.at(-1)), {audience:'BEI_ONLY',inferGeography:'NO'});
  assert.equal(annual.applied().inferGeography, undefined);
  assert.equal(comments.applied().inferGeography, undefined);
  monthly.commit(monthly.all());
  assert.equal(monthly.applied().inferGeography,'YES');
  assert.equal(monthly.applied().audience,'');
});


test('annual and monthly tooltips share one set of dismissal handlers across chart redraws', () => {
  function surface() {
    const listeners = new Map();
    return {
      listeners,
      addEventListener(name, handler) {
        assert.ok(!listeners.has(name), 'duplicate ' + name);
        listeners.set(name, handler);
      },
      contains: () => false,
      emit(name, event = {}) { listeners.get(name)(event); }
    };
  }
  const rating = surface(), nps = surface(), window = surface(), document = surface();
  const observed = [];
  let dismiss, visible = false;
  const node = { getBoundingClientRect: () => ({ left: 4, width: 4, top: 10 }) };
  const target = { closest: () => node };
  const app = clientScript(read('App'));
  const source = app.slice(app.indexOf('    function bindAnnualChartTooltips'), app.indexOf('    function showChartTooltip'));
  vm.runInNewContext(source + '\nbindAnnualChartTooltips();', {
    window, document, $: id => id === 'annual-chart' ? rating : nps,
    showChartTooltip: point => { assert.equal(point, node); visible = true; },
    hideChartTooltip: () => { visible = false; },
    MutationObserver: class {
      constructor(handler) { dismiss = handler; }
      observe(chart) { observed.push(chart); }
    }
  });
  assert.deepEqual(observed, [rating, nps]);
  for (const chart of [rating, nps]) {
    for (const event of ['pointerleave', 'pointercancel', 'touchcancel', 'focusout']) {
      chart.emit('focusin', { target });
      assert.equal(visible, true);
      chart.emit(event);
      assert.equal(visible, false);
    }
  }
  for (const close of [
    () => window.emit('blur'), () => document.emit('visibilitychange'),
    () => document.emit('keydown', { key: 'Escape' }), dismiss
  ]) {
    rating.emit('pointermove', { target, pointerType: 'mouse' });
    assert.equal(visible, true);
    close();
    assert.equal(visible, false);
  }
});

test('monthly geography changes retain selected application, year, month, audience and inference',()=>{
 const {bindings,calls,setup,marketTabs,selectGeography}=filterBindings();
 setup({scope:{country:'ES',meta:{countries:[{code:'ES'},{code:'MX'}]},evolutionApp:'BBVA Empresas',periodYear:'2025',periodMonth:'10'}});
 const monthly=bindings['evolution-filters'];monthly.commit({...monthly.applied(),audience:'BEI',inferGeography:'NO'});
 marketTabs();selectGeography('MX');assert.deepEqual(copy(calls.at(-1)),{country:'MX',app:'BBVA Empresas',year:'2025',month:'10',audience:'BEI',inferGeography:'NO'});
});
test('comment geography tabs preserve audience, dates, inference and sentiment',()=>{
 const {calls,setup,commentTabs,selectGeography}=filterBindings();
 const cohort={country:'ES',app:'BBVA Empresas',platform:'iOS',start:'2026-09-01',end:'2026-09-30',audience:'BEI',inferGeography:'NO',segment:'DETRACTOR',topic:'login',reviewKey:'a'};
 setup({scope:{country:'ES',meta:{countries:[{code:'ES'},{code:'MX'}]}},cohort});commentTabs();selectGeography('MX');
 assert.deepEqual(copy(calls.at(-1)),{page:0,...cohort,country:'MX',reviewKey:''});
});
test('annual geography change retains selected application, year, audience and inference before validation',()=>{
 const {bindings,calls,handlers,setup}=filterBindings();setup({scope:{country:'ES'}});
 const annual=bindings['analytics-filters'];handlers.get('analytics-entity:change')({target:{value:'Banco Central'}});
 annual.commit({...annual.applied(),year:'2025',audience:'BEI',inferGeography:'NO',country:'MX'});
 assert.deepEqual(copy(calls.at(-1)),{country:'MX',year:'2025',audience:'BEI',inferGeography:'NO',entity:'Banco Central',localOnly:false});
});
