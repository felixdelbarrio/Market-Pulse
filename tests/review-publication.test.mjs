import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { reviewSource } from './review-insights-source.mjs';

function runtime(extra = {}) {
  const context = vm.createContext({ console: { log() {}, warn() {} }, ...extra });
  for (const file of ['54_Reviews.gs', '52_ReviewInsights.gs']) {
    vm.runInContext(reviewSource(file), context);
  }
  return context;
}

test('snapshot freshness follows publication and compatible revisions with a bounded clock', () => {
  const api = runtime({ marketsReviewWindow_: () => ({ end: '2026-11-21' }) });
  // Override the real clock/window dependency after loading the implementation.
  api.marketsReviewWindow_ = () => ({ end: '2026-11-21' });
  const now = Date.parse('2026-11-21T10:00:00Z');
  const snapshot = { schema: 15, end: '2026-11-21', publishedAt: '2026-11-21T09:30:00Z',
    hasNpsAttribution: true, hasAnnualNps: true, hasAllSentimentGaps: true, audienceVersion: 2, versions: ['10', 'rules', 'catalog'], npsVersions: ['5', 'geo', 'catalog'] };
  const check = (versions, changes = {}, properties = {}) => api.marketsReviewSnapshotState_(
    { ...snapshot, ...changes }, 'analytics', { analysisMonth: '2026-11' }, {}, versions, properties, now);
  assert.equal(check(snapshot.versions).freshness, 'fresh');
  assert.equal(check(['11', 'rules', 'catalog']).freshness, 'stale');
  assert.equal(check(['11', 'changed-rules', 'catalog']), null);
  assert.equal(check(['11', 'rules', 'changed-catalog']), null);
  assert.equal(check(['11', 'rules', 'catalog'], { schema: 16 }), null);
  assert.equal(check(['11', 'rules', 'catalog'], { publishedAt: undefined }), null);
  assert.equal(check(['11', 'rules', 'catalog'], {}, { MARKETS_REVIEW_STALE_MAX_SECONDS: '1799' }), null);
  assert.equal(check(['11', 'rules', 'catalog'], { end: '2026-11-20' }), null);
  assert.equal(api.marketsReviewSnapshotState_(snapshot, 'nps', {}, {}, snapshot.npsVersions, {}, now).freshness, 'fresh');
  const edited = { ...snapshot, audienceRevision: 'new-rules' };
  const filteredVersions = [...snapshot.npsVersions, ['RELEVANCE_RULES', 'new-rules']];
  assert.equal(api.marketsReviewSnapshotState_(snapshot, 'nps', { audience: 'BEI' }, {}, filteredVersions, {}, now), null);
  assert.equal(api.marketsReviewSnapshotState_(edited, 'nps', { audience: 'BEI' }, {}, filteredVersions, {}, now).freshness, 'fresh');
  assert.equal(api.marketsReviewSnapshotState_(edited, 'nps', {}, {}, snapshot.npsVersions, {}, now).freshness, 'fresh');

});

function publication({ failShard = false, changed = false, competing = false, corrupt = false } = {}) {
  const data = new Map([['MARKETS_REVIEW_SNAPSHOT_POINTER', JSON.stringify({ files: { ES: 'previous' } })]]);
  const files = new Map(), trashed = [], released = [];
  const props = { getProperty: key => data.get(key) ?? null, setProperty: (key, value) => data.set(key, value) };
  const api = runtime({
    safeJsonParse_: JSON.parse, errorToString_: String,
    LockService: { getUserLock: () => ({ tryLock: () => true, releaseLock: () => released.push(true) }) },
    Utilities: { newBlob: text => text, gzip: text => text,
      ungzip: blob => ({ getDataAsString: () => corrupt ? '{}' : blob }) },
    DriveApp: {
      createFile: blob => {
        if (failShard && files.size) throw Error('quota');
        const id = 'file-' + files.size;
        files.set(id, blob);
        if (competing) data.set('MARKETS_REVIEW_SNAPSHOT_POINTER', 'competing');
        return { getId: () => id };
      },
      getFileById: id => ({ getBlob: () => files.get(id), setTrashed: () => trashed.push(id) })
    }
  });
  return { api, props, data, trashed, released, current: () => !changed };
}

test('snapshot validates all shards, commits once and retains the previous publication', () => {
  const p = publication();
  assert.equal(p.api.writeMarketsReviewSnapshot_(p.props, { end: '2026-11-21' },
    { 'analytics:ES': { total: 2 }, 'analytics:TR': { total: 3 } }, p.current), true);
  const pointer = JSON.parse(p.data.get('MARKETS_REVIEW_SNAPSHOT_POINTER'));
  assert.equal(Object.keys(pointer.files).length, 2);
  assert.ok(Number.isFinite(Date.parse(pointer.publishedAt)));
  assert.ok(p.data.has('MARKETS_REVIEW_SNAPSHOT_PREVIOUS'));
  assert.deepEqual(p.trashed, []);
  assert.equal(p.released.length, 1);
});

test('quota, corrupt shard, changed generation and competing commit preserve the pointer', () => {
  for (const options of [{ failShard: true }, { corrupt: true }, { changed: true }, { competing: true }]) {
    const p = publication(options), original = p.data.get('MARKETS_REVIEW_SNAPSHOT_POINTER');
    const run = () => p.api.writeMarketsReviewSnapshot_(p.props, {},
      { 'analytics:ES': { total: 1 }, 'analytics:TR': { total: 2 } }, p.current);
    if (options.failShard || options.corrupt) assert.throws(run);
    else assert.equal(run(), false);
    assert.equal(p.data.get('MARKETS_REVIEW_SNAPSHOT_POINTER'), options.competing ? 'competing' : original);
    assert.ok(p.trashed.length);
    assert.ok(!p.trashed.includes('previous'));
  }
});

test('helpful ordering is numeric and stable across page boundaries, zero and absent votes', () => {
  const api = runtime();
  const rows = Array.from({ length: 30 }, (_, index) => ({ key: String(index).padStart(2, '0'),
    date: '2026-11-21', countries: ['ES'], helpful: index === 29 ? 100 : index === 28 ? 9 : index === 27 ? undefined : 0 }));
  rows.sort(api.compareMarketsHelpfulReviews_);
  assert.equal(api.paginateMarketsReviews_(rows, { country: 'ES', page: 0 }).rows[0].key, '29');
  assert.equal(api.paginateMarketsReviews_(rows, { country: 'ES', page: 0 }).rows[1].key, '28');
  const pages = [0, 1].flatMap(page => Array.from(api.paginateMarketsReviews_(rows, { country: 'ES', page }).rows));
  assert.equal(new Set(pages.map(row => row.key)).size, 30);
  assert.deepEqual(pages.slice(2).map(row => row.key), rows.slice(2).map(row => row.key));
  assert.throws(() => api.normalizeMarketsReviewFilters_({ sort: 'bogus' }), /Orden/);
});

test('an L1 eviction falls back to the same compatible snapshot without reading Sheets', () => {
  const properties = { MARKETS_REVIEWS_GENERATION: '2', MARKETS_FUNCTIONAL_REVISION: 'rules' };
  const manifest = { schema: 15, end: '2026-11-21', publishedAt: new Date().toISOString(),
    hasNpsAttribution: true, hasAnnualNps: true, hasAllSentimentGaps: true, audienceVersion: 2, versions: ['1', 'rules', 'catalog'] };
  properties.MARKETS_REVIEW_SNAPSHOT_POINTER = JSON.stringify(manifest);
  const cache = new Map();
  let reads = 0;
  const api = runtime({ safeJsonParse_: JSON.parse,
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => properties }) } });
  Object.assign(api, {
    marketsReviewWindow_: () => ({ end: '2026-11-21' }), readAppCatalog_: () => [],
    marketsReviewCatalogVersion_: () => 'catalog', marketsReviewDigest_: JSON.stringify, queueMarketsReviewSnapshotRefresh_: () => true,
    marketsReviewCacheKey_: (_ss, operation, filters, window, versions) => JSON.stringify([operation, filters, window, versions]),
    readMarketsWebCache_: (key, builder) => { if (!cache.has(key)) cache.set(key, builder()); return cache.get(key); },
    readMarketsReviewSnapshotShard_: () => { reads++; return {
      'analytics:ES:2026-11:2026-10-01:2026-11-21': { total: 7, window: { start: '2026-10-01', end: '2026-11-21' } }
    }; }
  });
  const ss = { getSheetByName: name => name === "MARKET_REVIEWS" ? { getLastRow: () => 98920 } : null };
  const filters = { country: 'ES', platform: 'ALL', analysisMonth: '2026-11', segment: 'DETRACTOR', entity: 'BBVA Empresas' };
  const window = { start: '2026-10-01', end: '2026-11-21' };
  const read = timing => api.readMarketsReviewCache_(ss, 'analytics', filters, window, () => {
    throw new Error('Unexpected global scan');
  }, timing);
  let timing = {};
  assert.equal(read(timing).total, 7);
  assert.equal(timing.freshness, 'stale');
  timing = {};
  assert.equal(read(timing).total, 7);
  assert.equal(timing.cacheSource, 'L1');
  cache.clear();
  assert.equal(read({}).total, 7);
  assert.equal(reads, 2);
  properties.MARKETS_REVIEW_SNAPSHOT_PREVIOUS = JSON.stringify(manifest);
  properties.MARKETS_REVIEW_SNAPSHOT_POINTER = JSON.stringify({ ...manifest, files: { ES: 'missing' } });
  const readShard = api.readMarketsReviewSnapshotShard_;
  api.readMarketsReviewSnapshotShard_ = (snapshot, country) => snapshot.files ? null : readShard(snapshot, country);
  const queued = [];
  api.queueMarketsReviewSnapshotRefresh_ = (...args) => queued.push(args);
  timing = {};
  assert.equal(read(timing).total, 7);
  assert.equal(timing.freshness, 'stale');
  assert.equal(queued.at(-1)[3], true);
  assert.throws(() => api.readMarketsReviewCache_(ss, 'analytics', { ...filters, strictFreshness: true }, window,
    () => assert.fail('Strict queries cannot scan the dataset')), /se está publicando/);
  properties.MARKETS_FUNCTIONAL_REVISION = 'incompatible';
  assert.throws(() => read({}), /se está publicando/);
});

test('library adapter pins all revisions, preserves Generalista and refuses partial or reordered batches', () => {
  const pins = { expectedRevision: 'catalog', expectedAlgorithmVersion: 'algorithm',
    expectedRulesRevision: 'rules', expectedTranslationsRevision: 'translations' };
  let response;
  const api = runtime({ EDCCatalogClassifier: { classifyBatch(records, options) {
    assert.equal(options.requirePinnedRevisions, true);
    assert.equal(options.failOnRecordError, true);
    assert.equal(options.expectedTranslationsRevision, 'translations');
    return response;
  } } });
  vm.runInContext(fs.readFileSync(new URL('../src/55_ReviewIndex.gs', import.meta.url), 'utf8'), api);
  api.marketsReviewDigest_ = JSON.stringify;
  const rows = [['a'], ['b']];
  response = { revision: 'catalog', algorithmVersion: 'algorithm', rulesRevision: 'rules', translationsRevision: 'translations',
    results: [{ id: 'a', assignments: [] }, { id: 'b', assignments: [{ id: '03.13' }, { id: '03.13' }] }] };
  assert.deepEqual(JSON.parse(JSON.stringify(api.classifyMarketsFunctionalBatch_(rows, pins))), [[], ['03.13']]);
  response.results.reverse();
  assert.throws(() => api.classifyMarketsFunctionalBatch_(rows, pins), /inválida/);
  response.results = response.results.slice(0, 1);
  assert.throws(() => api.classifyMarketsFunctionalBatch_(rows, pins), /incompleto/);
  response.translationsRevision = 'new';
  assert.throws(() => api.classifyMarketsFunctionalBatch_(rows, pins), /cambió/);
});

test('functional labels are immutable per pinned revision and historical versions remain readable', () => {
  const cells = [];
  let created = false, writes = 0, invalidations = 0;
  const api = runtime({
    PropertiesService: { getScriptProperties: () => ({}) },
    SpreadsheetApp: { flush() {} },
    ensureSheetCapacity_() {}, requireCurrentSheetContract_() {}
  });
  vm.runInContext(reviewSource('55_ReviewIndex'), api);
  api.marketsReviewDigest_ = JSON.stringify;
  api.advanceMarketsReviewGeneration_ = () => invalidations++;
  const sheet = {
    getLastRow: () => cells.length,
    getRange: (row, _col, count) => ({
      getDisplayValues: () => cells.slice(row - 1, row - 1 + count),
      setNumberFormat: () => ({
        setValues(values) {
          assert.equal(row, cells.length + 1);
          cells.push(...values);
          writes++;
        }
      })
    })
  };
  const ss = {
    getSheetByName: () => created ? sheet : null,
    insertSheet: () => { created = true; return sheet; }
  };
  const pins = { expectedRevision: 'catalog', expectedAlgorithmVersion: 'algorithm',
    expectedRulesRevision: 'rules', expectedTranslationsRevision: 'translations' };
  const assignment = { id: '03.13', blockId: '03', blockName: 'Pagos', suboperationName: 'Transferencias' };
  api.persistMarketsFunctionalLabels_(ss, pins, [{ id: '03.13' }]);
  assert.equal(created, false);
  api.persistMarketsFunctionalLabels_(ss, pins, [assignment, assignment]);
  api.persistMarketsFunctionalLabels_(ss, pins, [assignment]);
  assert.deepEqual([writes, invalidations], [1, 1]);
  assert.throws(() => api.persistMarketsFunctionalLabels_(ss, pins, [{ ...assignment, blockName: 'Distinto' }]), /incompatible/);
  const newer = { ...pins, expectedRulesRevision: 'rules-2' };
  api.persistMarketsFunctionalLabels_(ss, newer, [{ ...assignment, suboperationName: 'Nueva etiqueta' }]);
  assert.equal(api.marketsFunctionalLabelRows_(ss, pins)[0][4], 'Transferencias');
  assert.equal(api.marketsFunctionalLabelRows_(ss, newer)[0][4], 'Nueva etiqueta');
  assert.equal(cells.length, 3);
});

test('featured newsletter reviews share exact scopes, deduplicate keys and escape replies', () => {
  const api = runtime({ trimString_: value => String(value ?? '').trim(), escapeMarketsAlertHtml_: value =>
    String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    marketsAlertScopeMatches_: (preferences, row) => preferences.countries.includes(row.countryCode) && preferences.platforms.includes(row.platform) });
  vm.runInContext(fs.readFileSync(new URL('../src/56_Newsletter.gs', import.meta.url), 'utf8'), api);
  const row = (key, helpful, country = 'ES') => ({ key, helpful, countries: [country], platform: 'Android',
    date: '2026-10-12', rating: 4, app: 'BBVA Empresas', original: '<script>unsafe</script>', reply: '<reply>', replyAuthor: 'BBVA' });
  const preferences = { countries: ['ES'], platforms: ['Android'] };
  assert.deepEqual(Object.keys(api.selectMarketsNewsletterFeatured_([row('zero', 0), row('missing', undefined)], preferences)), []);
  const selected = api.selectMarketsNewsletterFeatured_([row('a', 4), row('b', 9), row('c', 9), row('d', 2), row('b', 9), row('co', 100, 'CO')], preferences);
  assert.deepEqual(Array.from(selected.ES, row => row.key), ['b', 'c', 'a']);
  const html = api.renderMarketsNewsletterFeatured_({ featuredReviews: selected, language: 'es', featuredHistorical: true }, 'ES');
  assert.ok(html.includes('Ejemplos históricos'));
  assert.ok(html.includes('2026-10-12'));
  assert.ok(html.includes('cid:reviewAndroid'));
  assert.ok(html.includes('&lt;reply&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.equal(api.renderMarketsNewsletterFeatured_({ featuredReviews: selected }, 'CO'), '');
});

test('NPS ranking usa el mismo balance mensual con las muestras de iOS y Android por país y aplicación', () => {
  const api = runtime();
  const entity = 'Example';
  const row = (platform, rating) => ({ platform, rating, entities: [entity], date: '2026-11-01' });
  const android = [row('Android', 1), row('Android', 1), row('Android', 4)];
  const ios = [row('iOS', 5)];
  const monthly = api.summarizeMarketsReviewNps_([...android, ...ios])[0];
  const platformPoints = [android, ios, [row('Huawei', 5)]].flatMap(rows =>
    api.summarizeMarketsReviewNps_(rows).map(point => ({ ...point, platform: rows[0].platform, country: 'ES' })));
  const ranked = api.consolidateMarketsReviewRanking_([...platformPoints,
    { ...platformPoints[1], country: 'MX' }, { ...platformPoints[1], entity: 'Other' }]);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].total, monthly.total);
  assert.equal(ranked[0].balance, monthly.balance);
  assert.equal(ranked[0].balance, -25);
  assert.equal(ranked[1].balance, 100);
  assert.equal(ranked[2].balance, 100);
});

test('NPS ranking keeps zero and negative scores, deterministic ties and absent samples', () => {
  const window = {};
  const html = fs.readFileSync(new URL('../src/Domain.html', import.meta.url), 'utf8');
  const source = html.match(/^<script>([\s\S]*)<\/script>\s*$/i)[1];
  vm.runInNewContext(source, { window });
  const rows = [
    { appName: 'Missing', rating: 0, total: 0 }, { appName: 'Negative', rating: -60, total: 5 },
    { appName: 'Zero', rating: 0, total: 8 }, { appName: 'Positive B', rating: 40, total: 5 },
    { appName: 'Positive A', rating: 40, total: 10 }
  ];
  const ranked = window.MarketsDomain.rankReviewNpsRows(rows);
  assert.deepEqual(Array.from(ranked, row => row.appName), ['Positive A', 'Positive B', 'Zero', 'Negative', 'Missing']);
  assert.deepEqual(Array.from(ranked, row => row.computedRank), [1, 1, 3, 4, null]);
  assert.equal(ranked.at(-1).rating, null);
  assert.equal(window.MarketsDomain.rankReviewNpsRows(rows.filter(row => row.total === 8))[0].computedRank, 1);
});

function migrationFixture() {
  const properties = new Map([['MARKETS_REVIEW_SOURCE_GENERATION', 'source-1']]);
  const props = { getProperty: key => properties.get(key) ?? null, setProperty: (key, value) => properties.set(key, value),
    deleteProperty: key => properties.delete(key) };
  const sheets = new Map();
  function sheet(name, rows) {
    const value = { rows, getName: () => name, getLastRow: () => rows.length,
      getRange: (start, column, height, width) => ({
        getValues: () => Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => rows[start - 1 + i]?.[column - 1 + j] ?? '')),
        setValues: values => values.forEach((row, i) => { rows[start - 1 + i] = [...row]; })
      }),
      setName: next => { sheets.delete(name); name = next; sheets.set(name, value); return value; },
      copyTo: () => sheet('copy', JSON.parse(JSON.stringify(rows))), setFrozenRows() {},
      getMaxRows: () => rows.length, getMaxColumns: () => 9
    };
    sheets.set(name, value);
    return value;
  }
  const source = sheet('MARKET_REVIEWS', [Array(11).fill('header'), ...['a', 'b'].map((key, i) =>
    [key, 'app', 'ES', 'iOS', '123', key, '2026-10-01', i + 1, '', '', 'original ' + key])]);
  sheet('MARKET_REVIEW_INDEX', [Array(9).fill('header'), ['a', 'old', 'old', '[]'], ['b', 'old', 'old', '[]']]);
  const ss = { getSheetByName: name => sheets.get(name), insertSheet: name => sheet(name, []), getSheets: () => [...sheets.values()] };
  let failFlush = false, locked = true, classifyCalls = 0;
  const pins = { expectedRevision: 'catalog', expectedAlgorithmVersion: 'algorithm',
    expectedRulesRevision: 'rules', expectedTranslationsRevision: 'translations' };
  const api = runtime({ safeJsonParse_: JSON.parse, errorToString_: String,
    PropertiesService: { getScriptProperties: () => props },
    LockService: { getUserLock: () => ({ tryLock: () => locked, releaseLock() {} }) },
    SpreadsheetApp: { flush: () => { if (failFlush) throw Error('transient'); } },
    EDCCatalogClassifier: { fcPreflight: () => ({ ok: true }), getClassifierRevisions: () => pins,
      classifyBatch: records => {
        classifyCalls++;
        return { revision: 'catalog', algorithmVersion: 'algorithm', rulesRevision: 'rules', translationsRevision: 'translations',
          results: records.map(row => ({ id: row.id, assignments: row.id === 'a' ? [] : [{ id: '03.13' }] })) };
      } }
  });
  vm.runInContext(fs.readFileSync(new URL('../src/55_ReviewIndex.gs', import.meta.url), 'utf8'), api);
  Object.assign(api, { requireMarketsReviewOwner_: () => ({ ss }), openMarketsSpreadsheet_: () => ss,
    marketsReviewSheet_: () => source, marketsAppendSheetHeaders_: sheet => ({ sheet }),
    marketsReviewDigest_: JSON.stringify, marketsReviewClassification_: () => ({ rules: {}, version: 'old' }),
    marketsReviewLiteral_: String, ensureSheetCapacity_() {},
    classifyMarketsReviewAudience_: () => ({ audience: 'BUSINESS', sharedOperation: false, relevance: 'BUSINESS', reason: 'evidence', evidence: [] })
  });
  return { api, properties, source, sheets, classifyCalls: () => classifyCalls, setFail: value => { failFlush = value; }, setLock: value => { locked = value; } };
}

test('historical migration retries a failed chunk and activates only after complete verification', () => {
  const f = migrationFixture(), original = JSON.stringify(f.source.rows);
  const started = f.api.startMarketsFunctionalMigration();
  assert.ok(f.sheets.has(started.backup));
  assert.ok(started.backupDigest);
  f.setLock(false);
  assert.equal(f.api.advanceMarketsFunctionalMigration_().deferred, true);
  f.setLock(true);
  f.setFail(true);
  assert.throws(() => f.api.advanceMarketsFunctionalMigration_(), /transient/);
  assert.equal(JSON.parse(f.properties.get('MARKETS_FUNCTIONAL_MIGRATION')).next, 2);
  f.setFail(false);
  const built = f.api.advanceMarketsFunctionalMigration_();
  assert.equal(built.processedEligible, 2);
  assert.equal(f.api.marketsFunctionalEngine_({}), null);
  assert.equal(f.api.advanceMarketsFunctionalMigration_().complete, false);
  const ready = f.api.advanceMarketsFunctionalMigration_();
  assert.equal(ready.ready, true);
  assert.equal(ready.complete, false);
  assert.ok(!f.properties.has('MARKETS_REVIEW_SNAPSHOT_POINTER'));
  f.properties.set('MARKETS_REVIEW_SNAPSHOT_POINTER', JSON.stringify({ publishedAt: new Date().toISOString(),
    engine: { engine: 'EDCCatalogClassifier', sheet: started.sheet, pins: started.pins, libraryVersion: started.libraryVersion } }));
  const done = f.api.advanceMarketsFunctionalMigration_();
  assert.equal(done.complete, true);
  assert.equal(done.after.general, 1);
  assert.equal(done.after['03'], 1);
  assert.equal(f.api.marketsFunctionalEngine_({ MARKETS_REVIEW_SNAPSHOT_POINTER: f.properties.get('MARKETS_REVIEW_SNAPSHOT_POINTER') }).sheet, started.sheet);
  assert.equal(JSON.stringify(f.source.rows), original);
  assert.equal(f.properties.get('MARKETS_REVIEW_SOURCE_GENERATION'), 'source-1');
});

test('a numbered upgrade stages a new index, retains rollback and reuses verified classifications', () => {
  const f = migrationFixture();
  const old = { complete: true, sheet: 'MARKET_REVIEW_INDEX', libraryVersion: '1' };
  const pointer = JSON.stringify({ engine: { sheet: old.sheet, libraryVersion: old.libraryVersion } });
  f.properties.set('MARKETS_FUNCTIONAL_MIGRATION', JSON.stringify(old));
  f.properties.set('MARKETS_REVIEW_SNAPSHOT_POINTER', pointer);
  const started = f.api.startMarketsFunctionalMigration();
  assert.equal(started.libraryVersion, '5');
  assert.equal(started.backup, old.sheet);
  assert.notEqual(started.sheet, old.sheet);
  assert.equal(f.properties.get('MARKETS_FUNCTIONAL_MIGRATION_PREVIOUS'), JSON.stringify(old));
  assert.equal(f.properties.get('MARKETS_REVIEW_SNAPSHOT_POINTER'), pointer);
  assert.equal(f.api.startMarketsFunctionalMigration().sheet, started.sheet);
  assert.equal(f.api.advanceMarketsFunctionalMigration_().processedEligible, 2);
  const calls = f.classifyCalls();
  f.properties.set('MARKETS_REVIEW_SOURCE_GENERATION', 'source-2');
  assert.equal(f.api.advanceMarketsFunctionalMigration_().next, 2);
  assert.equal(f.api.advanceMarketsFunctionalMigration_().processedEligible, 2);
  assert.equal(f.classifyCalls(), calls);
  assert.equal(f.properties.get('MARKETS_REVIEW_SNAPSHOT_POINTER'), pointer);
});

test('a full production workbook keeps the shadow in a separate index workbook', () => {
  const f = migrationFixture();
  const old = { complete: true, sheet: 'MARKET_REVIEW_INDEX', libraryVersion: '1' };
  f.properties.set('MARKETS_FUNCTIONAL_MIGRATION', JSON.stringify(old));
  f.properties.set('MARKETS_REVIEW_SNAPSHOT_POINTER', JSON.stringify({ engine: old }));
  f.source.getMaxRows = () => 1000000;
  f.source.getMaxColumns = () => 10;
  const other = new Map();
  const target = { getId: () => 'isolated-id', getSheets: () => [draft], getSheetByName: name => other.get(name) };
  const draft = f.api.openMarketsSpreadsheet_().insertSheet('unassigned');
  f.sheets.delete('unassigned');
  draft.setName = name => { other.set(name, draft); draft.getName = () => name; return draft; };
  f.api.SpreadsheetApp.create = (_title, rows, width) => { assert.equal(rows, 1000); assert.equal(width, 9); return target; };
  f.api.SpreadsheetApp.openById = id => { assert.equal(id, 'isolated-id'); return target; };
  const migration = f.api.startMarketsFunctionalMigration();
  assert.equal(migration.indexSpreadsheetId, 'isolated-id');
  assert.equal(migration.backup, old.sheet);
  assert.ok(!f.sheets.has(migration.sheet));
  assert.equal(f.api.advanceMarketsFunctionalMigration_().done, 2);
});

test('the operator advances several checkpoints and stops before activation', () => {
  const f = migrationFixture();
  f.api.startMarketsFunctionalMigration();
  const result = f.api.advanceMarketsFunctionalMigration();
  assert.equal(result.ready, true);
  assert.equal(result.complete, false);
  assert.ok(!f.properties.has('MARKETS_REVIEW_SNAPSHOT_POINTER'));
});

test('retirement preserves rollback metadata until both live snapshots use v5', () => {
  const f = migrationFixture();
  const sheet = 'MARKET_REVIEW_INDEX', indexSpreadsheetId = 'isolated';
  const state = { complete: true, sheet, indexSpreadsheetId, libraryVersion: '5', backup: 'index-v1', previousSnapshot: '{}' };
  f.api.SpreadsheetApp.openById = () => f.api.openMarketsSpreadsheet_();
  f.properties.set('MARKETS_FUNCTIONAL_MIGRATION', JSON.stringify(state));
  f.properties.set('MARKETS_FUNCTIONAL_MIGRATION_PREVIOUS', JSON.stringify({ sheet: 'index-v1', backup: 'pre-v1' }));
  const snapshot = { engine: { libraryVersion: '5', sheet, indexSpreadsheetId }, files: { ES: 'shard' } };
  f.properties.set('MARKETS_REVIEW_SNAPSHOT_POINTER', JSON.stringify(snapshot));
  assert.throws(() => f.api.retireMarketsFunctionalV1References(), /dos punteros/);
  assert.equal(JSON.parse(f.properties.get('MARKETS_FUNCTIONAL_MIGRATION')).backup, 'index-v1');
  f.properties.set('MARKETS_REVIEW_SNAPSHOT_PREVIOUS', JSON.stringify(snapshot));
  assert.deepEqual(Array.from(f.api.retireMarketsFunctionalV1References().retired), ['index-v1', 'pre-v1']);
  assert.equal(f.properties.has('MARKETS_FUNCTIONAL_MIGRATION_PREVIOUS'), false);
  assert.ok(JSON.parse(f.properties.get('MARKETS_FUNCTIONAL_MIGRATION')).retiredLegacyAt);
  assert.throws(() => f.api.rollbackMarketsFunctionalMigration(), /No hay una migración/);
});

test('monthly windows contain exactly six calendar months across years and leap days', () => {
  const api = runtime({ Utilities: { formatDate: () => '2026-11-21' }, MARKETS_CONFIG: { timeZone: 'Europe/Madrid' } });
  for (const [month, start, end] of [['2026-11', '2026-06-01', '2026-11-21'],
    ['2025-01', '2024-08-01', '2025-01-31'], ['2024-02', '2023-09-01', '2024-02-29']]) {
    const window = api.marketsReviewAnalyticsWindow_({ analysisMonth: month }, '2026-11-21');
    assert.equal(window.start, start);
    assert.equal(window.end, end);
    assert.equal(window.recent, month + '-01');
  }
});

test('requested scopes are deduplicated, bounded and never persist free text', () => {
  const values = new Map();
  const api = runtime({ safeJsonParse_: JSON.parse, PropertiesService: { getScriptProperties: () => ({
    getProperty: key => values.get(key), setProperty: (key, value) => values.set(key, value)
  }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) } });
  api.marketsReviewDigest_ = JSON.stringify;
  const filters = { country: 'ES', platform: 'ALL', year: '2026', audience: 'BEI' };
  const window = { start: '2026-01-01', end: '2026-11-21', recent: '2026-01-01' };
  api.queueMarketsReviewSnapshotRefresh_(filters, window, 'nps');
  api.queueMarketsReviewSnapshotRefresh_({ ...filters }, window, 'nps');
  assert.equal(JSON.parse(values.get('MARKETS_REVIEW_REQUESTED_SCOPES')).length, 1);
  for (let year = 2025; year > 2013; year--) api.queueMarketsReviewSnapshotRefresh_({ ...filters, year: String(year) }, window, 'nps');
  assert.equal(JSON.parse(values.get('MARKETS_REVIEW_REQUESTED_SCOPES')).length, 8);
  api.queueMarketsReviewSnapshotRefresh_({ ...filters, search: 'private text' }, window);
  assert.ok(!values.get('MARKETS_REVIEW_REQUESTED_SCOPES').includes('private text'));
  assert.ok(values.has('MARKETS_REVIEW_MANUAL:publish'));
});

test('a published library engine decouples local label translations from analytical generations', () => {
  const api = runtime({ safeJsonParse_: JSON.parse });
  const properties = { MARKETS_REVIEWS_GENERATION: 'derived', MARKETS_REVIEW_SOURCE_GENERATION: 'source',
    MARKETS_FUNCTIONAL_REVISION: 'catalog', MARKETS_FUNCTIONAL_TRANSLATIONS_REVISION: 'labels-1' };
  const legacy = api.marketsReviewVersions_(properties, 'apps');
  const nps = api.marketsReviewNpsVersions_(properties, 'apps');
  properties.MARKETS_FUNCTIONAL_TRANSLATIONS_REVISION = 'labels-2';
  assert.notEqual(JSON.stringify(api.marketsReviewVersions_(properties, 'apps')), JSON.stringify(legacy));
  properties.MARKETS_REVIEW_SNAPSHOT_POINTER = JSON.stringify({ engine: { engine: 'EDCCatalogClassifier', pins: { expectedRulesRevision: 'pinned' } } });
  const active = api.marketsReviewVersions_(properties, 'apps');
  properties.MARKETS_FUNCTIONAL_TRANSLATIONS_REVISION = 'labels-3';
  assert.equal(JSON.stringify(api.marketsReviewVersions_(properties, 'apps')), JSON.stringify(active));
  assert.equal(JSON.stringify(api.marketsReviewNpsVersions_(properties, 'apps')), JSON.stringify(nps));
});

test('a failed metadata write invalidates the in-flight build without invalidating source NPS', () => {
  const api = runtime({ safeJsonParse_: JSON.parse, trimString_: value => String(value ?? '').trim() });
  vm.runInContext(fs.readFileSync(new URL('../src/53_PlayReviews.gs', import.meta.url), 'utf8'), api);
  const row = [JSON.stringify(['Android', 'package', 'review']), '', 'ES', 'Android', 'package', 'review',
    '2026-11-21', 4, '', '', 'Text', '', '', '', '', JSON.stringify({ helpful: 0 })];
  const sheet = { getLastRow: () => 2, getRange: (_start, column, _count, width) => ({
    getValues: () => [row.slice(column - 1, column - 1 + width)],
    setValues: () => { throw new Error('partial write'); }
  }) };
  const invalidations = [];
  api.advanceMarketsReviewGeneration_ = (_properties, sourceChanged = false) => invalidations.push(sourceChanged);
  const listing = { platform: 'Android', packageName: 'package', countryCode: 'ES' };
  assert.throws(() => api.refreshMarketsReviewMetadataBatch_(sheet, {}, listing,
    [api.marketsAndroidMetadataObservation_(listing, { id: 'review', metadata: { helpful: 8 } })]), /partial write/);
  assert.deepEqual(invalidations, [false, false]);
});

test('manual email acceptance survives a later failure and retries do not send again', () => {
  const values = new Map();
  const api = runtime({ safeJsonParse_: JSON.parse, MARKETS_CONFIG: { lockTimeoutMs: 1000 },
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => values.get(key), setProperty: (key, value) => values.set(key, value) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }
  });
  vm.runInContext(fs.readFileSync(new URL('../src/56_Newsletter.gs', import.meta.url), 'utf8'), api);
  let sends = 0;
  api.sendMarketsNewsletterPreview_ = (_ss, recipient, _preferences, _configuredFor, _requestId, options) => {
    sends++;
    options.onAccepted({ accepted: true, recipient, messageId: 'provider-accepted', auditLogged: false });
    throw new Error('later audit failure');
  };
  const run = id => api.withMarketsNewsletterPreviewLock_({}, 'admin@bbva.com', {}, 'admin@bbva.com', id, { edition: 'featured' });
  assert.throws(() => run('request-1'), /later audit/);
  assert.equal(run('request-1').alreadyAccepted, true);
  assert.equal(sends, 1);
  assert.throws(() => run('request-2'), /un minuto/);
  assert.equal(sends, 1);
});

test('library metadata uses the numbered version pinned in the manifest', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../src/appsscript.json', import.meta.url), 'utf8'));
  const library = manifest.dependencies.libraries.find(entry => entry.userSymbol === 'EDCCatalogClassifier');
  assert.equal(vm.runInContext('MARKETS_REVIEW_LIBRARY_VERSION', runtime()), library.version);
  assert.equal(library.developmentMode, false);
});

function featuredNewsletterFixture() {
  const api = runtime({
    trimString_: value => String(value ?? '').trim(), safeJsonParse_: JSON.parse,
    escapeMarketsAlertHtml_: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    marketsAlertScopeMatches_: (preferences, row) => preferences.countries.includes(row.countryCode) && preferences.platforms.includes(row.platform),
    MARKETS_CONFIG: { timeZone: 'Europe/Madrid' }, MARKETS_WEB: { countryCodes: ['MX', 'TR'] }
  });
  vm.runInContext(fs.readFileSync(new URL('../src/56_Newsletter.gs', import.meta.url), 'utf8'), api);
  const catalog = ['MX', 'TR'].map(countryCode => ({ appKey: 'ANDROID|' + countryCode + '|BBVA',
    platform: 'Android', countryCode, packageName: 'example.' + countryCode.toLowerCase(), isBbva: true, appName: 'BBVA' }));
  const row = (key, country, votes, date = '2026-11-19') => {
    const app = catalog.find(app => app.countryCode === country);
    return [key, app.appKey, country, 'Android', app.packageName, key, date, 3, '1.0', 'Title ' + key,
      'Original ' + key, 'Español ' + key, 'English ' + key, 'Türkçe ' + key, '2026-11-30',
      JSON.stringify({ helpful: votes, reply: 'Reply ' + key, replyAuthor: 'BBVA', replyTranslations: { es: 'Respuesta ' + key } })];
  };
  const rows = Array.from({ length: 401 }, (_, i) => row('filler-' + i, 'MX', 0));
  const cases = [[0, 'mx4', 'MX', 4], [80, 'tr35', 'TR', 35], [160, 'mx9', 'MX', 9],
    [240, 'tr11', 'TR', 11], [320, 'mx8', 'MX', 8], [400, 'mx1', 'MX', 1]];
  for (const [i, key, country, votes] of cases) rows[i] = row(key, country, votes);
  rows[200] = row('old', 'MX', 100, '2026-10-19');
  const reads = [], cache = new Map(), props = { MARKETS_REVIEWS_GENERATION: 'g1' };
  const sheet = { getLastRow: () => rows.length + 1, getRange: (start, column, count, width) => ({
    getValues: () => { reads.push({ start, column, count, width });
      return rows.slice(start - 2, start - 2 + count).map(row => row.slice(column - 1, column - 1 + width)); }
  }) };
  const ss = { getId: () => 'featured-fixture', getSheetByName: name => name === 'MARKET_REVIEWS' ? sheet : null };
  Object.assign(api, {
    marketsReviewSheet_: () => sheet, marketsReviewWidth_: () => 16, marketsReviewDigest_: JSON.stringify,
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...props }) }) },
    readMarketsWebCache_: (key, build) => { if (!cache.has(key)) cache.set(key, build()); return cache.get(key); }
  });
  return { api, catalog, ss, rows, reads, cache, props };
}

test('featured live query hydrates sparse metadata rows after selection and bounds full-width reads', () => {
  const { api, catalog, ss, reads } = featuredNewsletterFixture();
  const result = api.loadMarketsNewsletterFeatured_(ss, catalog, '2026-11');
  assert.deepEqual(Array.from(result, row => row.key), ['tr35', 'tr11', 'mx9', 'mx8', 'mx4']);
  for (const row of result) {
    assert.equal(row.original, 'Original ' + row.key);
    assert.equal(row.translations.es, 'Español ' + row.key);
    assert.equal(row.translations.tr, 'Türkçe ' + row.key);
    assert.equal(row.title, 'Title ' + row.key);
    assert.equal(row.reply, 'Respuesta ' + row.key);
    assert.equal(row.capturedAt, '2026-11-30');
  }
  assert.deepEqual(reads.slice(0, 2).map(({ column, count, width }) => [column, count, width]), [[1, 401, 8], [16, 401, 1]]);
  const wide = reads.filter(read => read.width === 16);
  assert.equal(wide.reduce((total, read) => total + read.count, 0), 5, 'only hydrate the five selected rows, not their intervening gaps');
  const preferences = { countries: ['MX', 'TR'], platforms: ['Android'] };
  const model = { language: 'es', featuredReviews: api.selectMarketsNewsletterFeatured_(result, preferences) };
  for (const [country, key] of [['MX', 'mx9'], ['TR', 'tr35']]) {
    const html = api.renderMarketsNewsletterFeatured_(model, country);
    assert.ok(html.includes('Español ' + key));
    assert.ok(html.includes('Respuesta ' + key));
    assert.ok(html.indexOf('Español ' + key) < html.indexOf('Respuesta ' + key));
  }
  const plain = api.marketsNewsletterFeaturedPlain_(model);
  assert.ok(plain.includes('Español mx9') && plain.includes('Respuesta mx9'));
  const full = api.queryMarketsReviews_(ss, { country: 'ALL', platform: 'ALL', app: 'BBVA Empresas',
    deferBlocks: true, sort: 'HELPFUL', helpfulLimit: 3, fullRead: true }, { start: '2026-11-01', end: '2026-11-30' }, true, catalog);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), JSON.parse(JSON.stringify(full)));
});

test('featured cache ignores the old key, rejects incomplete snapshots and reuses complete snapshots', () => {
  const { api, catalog, ss, reads, cache, props } = featuredNewsletterFixture();
  const period = '2026-11', versions = api.marketsReviewVersions_(props, api.marketsReviewCatalogVersion_(catalog));
  const oldKey = api.marketsReviewCacheKey_(ss, 'newsletter-featured', { period }, {}, versions);
  cache.set(oldKey, [{ key: 'old-cache', reply: 'Missing original' }]);
  props.MARKETS_REVIEW_SNAPSHOT_POINTER = JSON.stringify({ schema: 15, versions });
  let snapshotRows = [{ key: 'broken-snapshot', reply: 'Missing original' }];
  api.readMarketsReviewSnapshotShard_ = () => ({ ['featured:ALL:' + period]: snapshotRows });
  const loaded = api.loadMarketsNewsletterFeatured_(ss, catalog, period);
  assert.ok(loaded.every(row => row.original));
  assert.ok(reads.length > 0);
  reads.length = 0;
  assert.equal(api.loadMarketsNewsletterFeatured_(ss, catalog, period), loaded);
  assert.equal(reads.length, 0, 'cache hit requires no Sheet read');
  cache.clear(); snapshotRows = loaded;
  assert.equal(api.loadMarketsNewsletterFeatured_(ss, catalog, period), loaded);
  assert.equal(reads.length, 0, 'a valid snapshot requires no Sheet read');
});

test('featured rendering preserves original text, title-only reviews and explicit missing text in every language', () => {
  const { api } = featuredNewsletterFixture();
  const common = { app: 'BBVA', platform: 'Android', rating: 4, date: '2026-11-19', helpful: 4, reply: 'Bank reply' };
  const rows = [{ ...common, original: 'Original <customer>', translations: { es: '  ', en: 'English review', tr: 'Türkçe yorum' } },
    { ...common, title: 'Title only', original: '' }, { ...common, original: '  ' }];
  for (const [language, body, missing] of [['es', 'Original <customer>', 'Texto de la reseña no disponible.'],
    ['en', 'English review', 'Review text unavailable.'], ['tr', 'Türkçe yorum', 'Yorum metni mevcut değil.']]) {
    const model = { language, featuredReviews: { MX: rows } };
    const html = api.renderMarketsNewsletterFeatured_(model, 'MX'), plain = api.marketsNewsletterFeaturedPlain_(model);
    assert.ok(html.includes(api.escapeMarketsAlertHtml_(body)) && plain.includes(body));
    assert.ok(html.includes('Title only') && plain.includes('Title only'));
    assert.equal(html.split(missing).length - 1, 1);
    assert.equal(plain.split(missing).length - 1, 1);
    assert.ok(html.includes('Bank reply') && plain.includes('Bank reply'));
    assert.ok(!html.includes('<customer>'));
  }
});

test('newsletter stars match Web App segments and design tokens, including the final email color treatment', () => {
  const { api } = featuredNewsletterFixture();
  vm.runInContext(fs.readFileSync(new URL('../src/50_Alerts.gs', import.meta.url), 'utf8'), api);
  const css = fs.readFileSync(new URL('../src/DesignSystem.html', import.meta.url), 'utf8');
  const segments = vm.runInContext('MARKETS_DEFAULT_REVIEW_SEGMENTS', api);
  const tokens = { DETRACTOR: 'alert', NEUTRAL: 'warning', PROMOTER: 'positive' };
  const row = { app: 'BBVA', platform: 'Android', date: '2026-11-19', helpful: 4, original: 'Review', reply: 'Reply' };
  for (const language of ['es', 'en', 'tr']) for (const rating of [1, 2, 3, 4, 5]) {
    const segment = segments.find(group => group.stars.includes(rating));
    const color = css.match(new RegExp('--color-primary-text-' + tokens[segment.id] + ':(#[0-9a-f]{6});', 'i'))[1];
    const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
    const model = { language, featuredReviews: { MX: [{ ...row, rating }] } };
    const html = api.protectMarketsEmailColors_(api.renderMarketsNewsletterFeatured_(model, 'MX'));
    const plain = api.marketsNewsletterFeaturedPlain_(model);
    const label = { es: `${rating} de 5 estrellas`, en: `${rating} out of 5 stars`, tr: `5 üzerinden ${rating} yıldız` }[language];
    const marker = html.match(/<span role="img"[^>]*>[^<]*<\/span>/)[0];
    assert.ok(marker.includes('aria-label="' + label + '"'));
    assert.ok(marker.toLowerCase().includes('color:' + color.toLowerCase() + ';'));
    assert.ok(marker.endsWith('>' + stars + '</span>'));
    assert.ok(html.includes('2026-11-19') && html.includes('4 votos útiles'));
    assert.ok(html.includes('Review') && html.includes('Reply'));
    assert.ok(plain.includes(stars));
    assert.doesNotMatch(html, new RegExp('>' + rating + '/5'));
    assert.doesNotMatch(plain, new RegExp('\\b' + rating + '/5'));
  }
  for (const rating of [undefined, null, '', '4', 0, 6, 2.5, NaN, Infinity]) {
    const model = { language: 'es', featuredReviews: { MX: [{ ...row, rating }] } };
    const html = api.renderMarketsNewsletterFeatured_(model, 'MX');
    assert.match(html, /aria-label="Sin valoración"[^>]*>—<\/span>/);
    assert.doesNotMatch(html, /[★☆]/);
    assert.ok(api.marketsNewsletterFeaturedPlain_(model).includes(' · — · '));
  }
});
