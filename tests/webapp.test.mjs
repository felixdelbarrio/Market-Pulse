import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { clientScript } from "./client-script.mjs";
import { gzipSync, gunzipSync } from "node:zlib";

const sources = ["../src/99_Core.gs", "../src/35_Dashboard.gs", "../src/60_WebApp.gs"]
  .map(file => fs.readFileSync(new URL(file, import.meta.url), "utf8"))
  .join("\n");
const Utilities = {
  formatDate(value, _zone, pattern) {
    const iso = value.toISOString();
    if (pattern === "yyyy-MM-dd") return iso.slice(0, 10);
    return iso;
  }
};
const context = {
  console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, isFinite, isNaN, Utilities,
  MARKETS_CONFIG: { timeZone: "Europe/Madrid", codeVersion: "test" }
};
vm.createContext(context);
vm.runInContext(sources, context);

test("web trend request is bounded and normalized", () => {
  const request = context.normalizeDashboardTrendRequest_({
    countryCode: "mx", platform: "Android", segment: "bank", months: 999, bbvaOnly: "true"
  });
  assert.equal(request.countryCode, "MX");
  assert.equal(request.platform, "Android");
  assert.equal(request.segment, "BANK");
  assert.equal(request.months, 36);
  assert.equal(request.bbvaOnly, true);
  assert.equal(context.normalizeDashboardTrendRequest_({ segment: "all" }).segment, "ALL");
});

test("bootstrap carries the initial chart without a second RPC", () => {
  context.readLatestCompetitionDateForWeb_ = () => "2026-07-17";
  context.readCompetitionSnapshotForWeb_ = () => [{ appKey: "ANDROID|ES|BBVA" }];
  context.buildMarketsWebMeta_ = () => ({ dataDate: "2026-07-17" });
  const allTrends = [
    { month: "2026-07", platform: "Android", countryCode: "ES", segment: "BANK", isBbva: true },
    { month: "2026-07", platform: "Android", countryCode: "ES", segment: "BANK", isBbva: false },
    { month: "2026-07", platform: "Android", countryCode: "ES", segment: "FINTECH", isBbva: false }
  ];
  const bootstrap = context.buildMarketsDashboardBootstrap_({}, allTrends, []);
  assert.equal(bootstrap.trends.length, 1);
  assert.equal(bootstrap.trends[0].isBbva, true);
});

test("web cache identity advances when bootstrap semantics change", () => {
  assert.equal(context.marketsBootstrapCacheKey_(), "markets-web:bootstrap:2026.10.21.41");
  assert.match(context.marketsTrendCacheKey_({ segment: "BANK" }), /2026\.10\.21\.41/);
});

test("persistent cache failures never block serving calculated data", () => {
  context.PropertiesService = {
    getScriptProperties() {
      return { getProperty() { return null; }, setProperties() { throw new Error("quota"); } };
    }
  };
  context.Utilities.getUuid = () => "12345678-1234-1234-1234-123456789abc";
  context.Utilities.newBlob = value => ({ getBytes() { return Buffer.from(String(value)); } });
  context.Utilities.gzip = blob => blob;
  context.Utilities.base64Encode = bytes => Buffer.from(bytes).toString("base64");
  const result = context.tryWriteMarketsPersistentCache_("bootstrap", { ready: true }, "run-1");
  assert.equal(result.ok, false);
  assert.match(result.error, /quota/);
});

test("web operational status ignores unavailable Huawei captures", () => {
  const headers = ["RUN_ID", "REFERENCE_DATE", "FETCHED_AT", "APP_KEY", "PLATFORM",
    "COUNTRY_CODE", "MARKET_SEGMENT", "STATUS", "HTTP_STATUS", "RATING",
    "RATING_COUNT", "RETRYABLE", "DETAIL", "SOURCE"];
  context.MARKETS_CONFIG.sheets = { fetchLog: "FETCH_LOG" };
  context.MARKETS_CONFIG.headers = { fetchLog: headers };
  const rows = [
    ["run-1", "", "", "ANDROID|MX|BBVA", "Android", "MX", "BANK", "OK", 200, 4.2, 10, false, "", ""],
    ["run-1", "", "", "IOS|MX|BBVA", "iOS", "MX", "BANK", "OK", 200, 4.8, 10, false, "", ""],
    ["run-1", "", "", "HUAWEI|MX|BBVA", "Huawei", "MX", "BANK", "ERROR", 503, "", "", true, "No disponible", ""]
  ];
  const sheet = {
    getLastRow: () => rows.length + 1,
    getRange: () => ({ getValues: () => rows })
  };
  const summary = JSON.parse(JSON.stringify(context.readRunFetchSummaryForWeb_({
    getSheetByName: () => sheet
  }, "run-1", 3)));
  assert.deepEqual(summary, { total: 2, ok: 2, incidents: [] });
});

test("warm trend cache avoids opening the spreadsheet", () => {
  let spreadsheetOpens = 0;
  context.openMarketsSpreadsheet_ = () => { spreadsheetOpens += 1; throw new Error("cache miss"); };
  context.CacheService = {
    getScriptCache() {
      return { get() { return "[]"; } };
    }
  };
  assert.deepEqual(Array.from(context.getMarketsDashboardTrends({ segment: "BANK", bbvaOnly: true })), []);
  assert.equal(spreadsheetOpens, 0);
});

test("persistent shared cache survives L1 expiry and swaps generations", () => {
  const values = new Map();
  let bulkReads = 0;
  const properties = {
    getProperty(key) { return values.get(key) ?? null; },
    getProperties() { bulkReads += 1; return Object.fromEntries(values); },
    setProperty(key, value) { values.set(key, String(value)); return this; },
    setProperties(entries) { Object.entries(entries).forEach(([key, value]) => values.set(key, String(value))); return this; },
    deleteProperty(key) { values.delete(key); return this; }
  };
  const asBlob = (buffer, contentType = null) => ({
    getBytes() { return Array.from(buffer); },
    getDataAsString() { return buffer.toString("utf8"); },
    getContentType() { return contentType; }
  });
  context.PropertiesService = { getScriptProperties() { return properties; } };
  context.Utilities.newBlob = (value, contentType) => asBlob(Buffer.isBuffer(value) ? value : Buffer.from(value), contentType);
  context.Utilities.gzip = blob => asBlob(gzipSync(Buffer.from(blob.getBytes())), "application/gzip");
  context.Utilities.ungzip = blob => {
    assert.equal(blob.getContentType(), "application/gzip");
    return asBlob(gunzipSync(Buffer.from(blob.getBytes())), "application/json");
  };
  context.Utilities.base64Encode = bytes => Buffer.from(bytes).toString("base64");
  context.Utilities.base64Decode = value => Array.from(Buffer.from(value, "base64"));
  let uuidCounter = 0;
  context.Utilities.getUuid = () => `${String(++uuidCounter).padStart(8, "0")}-1234-1234-1234-123456789abc`;

  const first = { revision: "run-1", rows: Array.from({ length: 250 }, (_, index) => ({ index, name: `México ${index}` })) };
  const firstMeta = context.writeMarketsPersistentCache_("bootstrap", first, "run-1");
  assert.deepEqual(JSON.parse(JSON.stringify(context.readMarketsPersistentCache_("bootstrap"))), first);
  const second = { revision: "run-2", rows: [{ index: 1, name: "España" }] };
  const secondMeta = context.writeMarketsPersistentCache_("bootstrap", second, "run-2");
  assert.deepEqual(JSON.parse(JSON.stringify(context.readMarketsPersistentCache_("bootstrap"))), second);
  assert.equal(secondMeta.revision, "run-2");
  assert.equal([...values.keys()].some(key => key.includes(firstMeta.generation)), false);
  assert.equal(bulkReads, 2);
});

test("compressed cache survives a fragmented entry and safely rebuilds after eviction", () => {
  let seed = 137;
  const contents = Array.from({ length: 220000 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return String.fromCharCode(33 + (seed >>> 16) % 90);
  }).join("");
  const entries = new Map();
  const cache = {
    get: key => entries.get(key),
    getAll: keys => Object.fromEntries(keys.map(key => [key, entries.get(key)])),
    put: (key, value) => entries.set(key, value),
    putAll: values => Object.entries(values).forEach(([key, value]) => entries.set(key, value))
  };
  context.CacheService = { getScriptCache: () => cache };
  context.writeMarketsWebCache_(cache, "large", contents, 6);
  assert.match(entries.get("large"), /^gzip:/);
  assert.equal(context.readMarketsWebCache_("large", () => assert.fail("cache miss"), 6), contents);
  entries.delete([...entries.keys()].find(key => key.startsWith("large:")));
  assert.equal(context.readMarketsWebCache_("large", () => "recovered", 6), "recovered");
});

test("doGet builds an HtmlService response using supported metadata", () => {
  const calls = [];
  const output = {
    setTitle(value) { calls.push(["title", value]); return this; },
    addMetaTag(name, value) { calls.push(["meta", name, value]); return this; },
    setFaviconUrl(value) { calls.push(["favicon", value]); return this; }
  };
  context.HtmlService = {
    createTemplateFromFile(file) {
      calls.push(["template", file]);
      return { evaluate() { calls.push(["evaluate"]); return output; } };
    }
  };
  assert.equal(context.doGet({ parameter: {} }), output);
  assert.deepEqual(calls, [
    ["template", "Index"],
    ["evaluate"],
    ["title", "EDC Market Pulse · BBVA Banca de Empresas e Instituciones"],
    ["meta", "viewport", "width=device-width, initial-scale=1, viewport-fit=cover"],
    ["favicon", calls.at(-1)[1]]
  ]);
  assert.match(calls.at(-1)[1], /^https:\/\/raw\.githubusercontent\.com\/felixdelbarrio\/Market-Pulse\/[a-f0-9]{40}\/assets\/favicon\.png$/);
});

test("latest snapshot bounds avoid scanning the full competition column", () => {
  const dates = ["2026-07-15", "2026-07-15", "2026-07-16", "2026-07-16", "2026-07-16", "2026-07-17", "2026-07-17"];
  const sheet = {
    getLastRow() { return dates.length + 1; },
    getRange(row, _column, rowCount = 1) {
      return {
        getValue() { return dates[row - 2]; },
        getValues() { return dates.slice(row - 2, row - 2 + rowCount).map(value => [value]); }
      };
    }
  };
  const plain = value => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(context.findLatestCompetitionBoundsForWeb_(sheet, "2026-07-17")), { firstRow: 7, lastRow: 8 });
  assert.equal(context.findLatestCompetitionBoundsForWeb_(sheet, "2026-07-14"), null);
});

test("competition rows map to a serializable dashboard contract", () => {
  const headers = [
    "OBSERVED_DATE", "PLATFORM", "COUNTRY_CODE", "COUNTRY", "MARKET_SEGMENT", "DASHBOARD_SECTION",
    "PRODUCT_SCOPE", "APP_KEY", "APP_NAME", "IS_BBVA", "DISPLAY_ORDER", "RATING", "RATING_COUNT",
    "RANKING", "RANKING_EXPECTED_APPS", "RANKING_OBSERVED_APPS", "RANKING_COVERAGE",
    "RANKING_IS_COMPLETE", "PREVIOUS_RATING_30D", "DELTA_30D", "IS_FRESH_THIS_RUN", "FETCH_STATUS", "RUN_ID",
    "PREVIOUS_RATING_COUNT_30D", "RATING_COUNT_DELTA_30D", "STORE_WEB_URL"
  ];
  const indexes = context.indexHeaders_(headers);
  const row = [
    new Date("2026-07-17T12:00:00Z"), "Android", "MX", "Mexico", "BANK", "COUNTRY_BANKS", "BUSINESS",
    "ANDROID|MX|BBVA", "BBVA", true, 0, 4.21, 1200, 2, 5, 5, 1, true, 4.25, -0.04, true, "OK", "run-1", 1130, 70,
    "https://play.google.com/store/apps/details?id=com.bbva.empresas&hl=es&gl=MX"
  ];
  const mapped = context.mapCompetitionRowForWeb_(row, indexes);
  assert.equal(mapped.rating, 4.21);
  assert.equal(mapped.delta30d, -0.04);
  assert.equal(mapped.rankingComplete, true);
  assert.equal(mapped.fresh, true);
  assert.equal(mapped.ratingCountDelta30d, 70);
  assert.equal(mapped.storeUrl, "https://play.google.com/store/apps/details?id=com.bbva.empresas&hl=es&gl=MX");
});

test("compact competition and trend rows map to the web contract", () => {
  const competitionHeaders = ["OBSERVED_DATE", "PLATFORM", "COUNTRY_CODE", "COUNTRY", "MARKET_SEGMENT", "APP_KEY", "APP_NAME", "IS_BBVA", "DISPLAY_ORDER", "RATING", "RATING_COUNT", "RANKING_IS_COMPLETE", "DELTA_30D", "IS_FRESH_THIS_RUN", "RATING_COUNT_DELTA_30D", "STORE_WEB_URL"];
  const competition = context.mapCompetitionRowForWeb_([
    new Date("2026-07-17T12:00:00Z"), "iOS", "ES", "España", "BANK", "IOS|ES|BBVA", "BBVA", true, 0, 4.8, 500, true, 0.02, true, 20, "https://apps.apple.com/es/app/id1590189082"
  ], context.indexHeaders_(competitionHeaders));
  assert.equal(competition.appKey, "IOS|ES|BBVA");
  assert.equal(competition.ratingCountDelta30d, 20);
  assert.equal(competition.storeUrl, "https://apps.apple.com/es/app/id1590189082");

  const trendHeaders = ["PERIOD_MONTH", "PLATFORM", "COUNTRY_CODE", "COUNTRY", "APP_KEY", "APP_NAME", "IS_BBVA", "RATING_EOM", "MARKET_SEGMENT", "RATING_COUNT_EOM"];
  const trend = context.mapTrendRowForWeb_([
    new Date("2026-07-01T12:00:00Z"), "iOS", "ES", "España", "IOS|ES|BBVA", "BBVA", true, 4.8, "BANK", 640
  ], context.indexHeaders_(trendHeaders));
  assert.equal(trend.month, "2026-07");
  assert.equal(trend.ratingEom, 4.8);
  assert.equal(trend.ratingCountEom, 640);
});

test("catalog URL supplies links when the materialized column is absent", () => {
  const headers = ["OBSERVED_DATE", "PLATFORM", "APP_KEY"];
  const indexes = context.indexHeaders_(headers);
  const row = [new Date("2026-07-17T12:00:00Z"), "iOS", "IOS|MX|BBVA"];
  const url = "https://apps.apple.com/mx/app/id925436649";
  assert.equal(context.mapCompetitionRowForWeb_(row, indexes, url).storeUrl, url);
});

test("catalog builds canonical store links without another spreadsheet read", () => {
  const apps = [
    { appKey: "ANDROID|MX|BBVA", platform: "Android", countryCode: "MX", packageName: "com.bbva.empresas", locale: "es" },
    { appKey: "IOS|MX|BBVA", platform: "iOS", countryCode: "MX", appId: "925436649", locale: "es" }
  ];
  const metadata = context.buildStoreMetadataByAppKeyForWeb_(apps);
  assert.equal(metadata["ANDROID|MX|BBVA"].storeUrl, "https://play.google.com/store/apps/details?id=com.bbva.empresas&hl=es&gl=MX");
  assert.equal(metadata["IOS|MX|BBVA"].storeUrl, "https://apps.apple.com/mx/app/id925436649");
  assert.equal(metadata["ANDROID|MX|BBVA"].volumeScope, "MARKET");
});

test("Android shared packages are one volume while territorial stores remain independent", () => {
  const apps = [
    { appKey: "ANDROID|AR|BBVA", platform: "Android", countryCode: "AR", packageName: "com.bbva.empresas", locale: "es" },
    { appKey: "ANDROID|CO|BBVA", platform: "Android", countryCode: "CO", packageName: "com.bbva.empresas", locale: "es" },
    { appKey: "ANDROID|MX|BBVA", platform: "Android", countryCode: "MX", packageName: "com.bbva.netcash", locale: "es" },
    { appKey: "IOS|AR|BBVA", platform: "iOS", countryCode: "AR", appId: "1590189082", locale: "es" },
    { appKey: "IOS|CO|BBVA", platform: "iOS", countryCode: "CO", appId: "1590189082", locale: "es" }
  ];
  const metadata = JSON.parse(JSON.stringify(context.buildStoreMetadataByAppKeyForWeb_(apps)));
  assert.equal(metadata["ANDROID|AR|BBVA"].volumeKey, metadata["ANDROID|CO|BBVA"].volumeKey);
  assert.equal(metadata["ANDROID|AR|BBVA"].volumeScope, "SHARED_LISTING");
  assert.equal(metadata["ANDROID|AR|BBVA"].volumeMarkets, 2);
  assert.equal(metadata["ANDROID|MX|BBVA"].volumeScope, "MARKET");
  assert.notEqual(metadata["IOS|AR|BBVA"].volumeKey, metadata["IOS|CO|BBVA"].volumeKey);
  assert.equal(metadata["IOS|AR|BBVA"].volumeScope, "MARKET");
});

test("snapshot includes missing catalog apps so coverage has a real denominator", () => {
  const catalog = [
    { appKey: "ANDROID|AR|BBVA", platform: "Android", countryCode: "AR", country: "Argentina", appName: "BBVA", isBbva: true, displayOrder: 0, marketSegment: "BANK" },
    { appKey: "IOS|AR|BBVA", platform: "iOS", countryCode: "AR", country: "Argentina", appName: "BBVA", isBbva: true, displayOrder: 0, marketSegment: "BANK" }
  ];
  const observed = [{ appKey: "ANDROID|AR|BBVA", platform: "Android", countryCode: "AR", rating: 4.5 }];
  const metadata = {
    "ANDROID|AR|BBVA": { storeUrl: "https://play.google.com/store/apps/details?id=x", volumeKey: "ANDROID|x", volumeScope: "MARKET", volumeMarkets: 1 },
    "IOS|AR|BBVA": { storeUrl: "https://apps.apple.com/ar/app/id1", volumeKey: "IOS|AR|1", volumeScope: "MARKET", volumeMarkets: 1 }
  };
  const snapshot = JSON.parse(JSON.stringify(context.completeCompetitionSnapshotForWeb_(observed, catalog, metadata)));
  assert.equal(snapshot.length, 2);
  assert.equal(snapshot[0].rating, 4.5);
  assert.equal(snapshot[1].rating, null);
  assert.equal(snapshot[1].fresh, false);
  assert.equal(snapshot[1].volumeKey, "IOS|AR|1");
});

test("web consolidated metrics are computed directly from the snapshot", () => {
  const catalog = [
    { appKey: "ANDROID|VE|BBVA", countryCode: "VE", isBbva: true, marketSegment: "BANK", countryPlatformWeight: 0.6, groupUserWeight: 0.75, weightSource: "users", weightEffectiveDate: new Date() },
    { appKey: "IOS|VE|BBVA", countryCode: "VE", isBbva: true, marketSegment: "BANK", countryPlatformWeight: 0.4, groupUserWeight: 0.25, weightSource: "users", weightEffectiveDate: new Date() }
  ];
  const snapshot = [
    { appKey: "ANDROID|VE|BBVA", isBbva: true, segment: "BANK", rating: 4, delta30d: 0.2 },
    { appKey: "IOS|VE|BBVA", isBbva: true, segment: "BANK", rating: 5, delta30d: 0.1 }
  ];
  const result = JSON.parse(JSON.stringify(context.buildConsolidatedSnapshotForWeb_(snapshot, catalog)));
  assert.deepEqual(result.group, { rating: 4.25, delta30d: 0.18, coverage: 1 });
  assert.deepEqual(result.countries.VE, { rating: 4.4, delta30d: 0.16, coverage: 1 });
});

test("store URL sanitizer rejects native schemes and foreign domains", () => {
  assert.equal(context.sanitizeStoreWebUrl_("itms-apps://itunes.apple.com/app/id1", "iOS"), "");
  assert.equal(context.sanitizeStoreWebUrl_("https://example.com/store/apps/details?id=x", "Android"), "");
  assert.equal(context.sanitizeStoreWebUrl_("https://apps.apple.com/mx/app/id925436649", "iOS"), "https://apps.apple.com/mx/app/id925436649");
});

test("modular client JavaScript compiles and Index composes every layer", () => {
  const names = ["DesignSystem", "Domain", "Components", "Charts", "Workbook", "RadarFilterAssets", "RadarFilters", "App"];
  names.forEach(name => {
    const html = fs.readFileSync(new URL(`../src/${name}.html`, import.meta.url), "utf8");
    assert.doesNotThrow(() => new Function(clientScript(html)), `${name} must compile`);
  });
  const index = fs.readFileSync(new URL("../src/Index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  const assets = fs.readFileSync(new URL("../src/BrandAssets.html", import.meta.url), "utf8");
  const identity = fs.readFileSync(new URL("../src/BrandIdentity.html", import.meta.url), "utf8");
  assert.match(index, /includeMarketsWebPartial_\('BrandAssets'\)/);
  assert.match(index, /includeMarketsWebPartial_\('BrandIdentity'\)/);
  assert.match(identity, /--asset-bbva-bei-logo:url\("data:image\/png;base64,/);
  assert.match(index, /EDC Market Pulse/);
  assert.doesNotMatch(index, /Markets Data Studio/);
  assert.match(index, /name="mobile-web-app-capable" content="yes"/);
  assert.match(index, /name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(index, /name="application-name" content="EDC Market Pulse"/);
  assert.match(index, /name="apple-mobile-web-app-title" content="EDC Market Pulse"/);
  names.forEach(name => assert.match(index, new RegExp(`includeMarketsWebPartial_\\('${name}'\\)`)));
  assert.match(app, /MarketsWorkbook\.build/);
  assert.match(app, /const request=trendRequest\(\)/);
  assert.match(app, /mobileViewport\.matches\?null/);
  assert.equal((index.match(/class="report-slot"/g)||[]).length,4);
  assert.doesNotMatch(fs.readFileSync(new URL("../src/DesignSystem.html", import.meta.url), "utf8"), /\.view,\.view\.hidden\{display:block!important/);
  assert.match(app, /target=\"_blank\"/);
  assert.match(app, /rel=\"noopener noreferrer\"/);
  assert.match(app, /function renderRankRow/);
  assert.doesNotMatch(index, /id="(?:country-filter|platform-control|benchmark-weighted)"/);
  assert.match(index, /id="benchmark-filters"[\s\S]+name="segment"[\s\S]+name="ranking"[\s\S]+id="benchmark-markets"/);
  assert.match(index, /id="evolution-filters"[\s\S]+id="evolution-markets"/);
  assert.match(index, /<label for="segment-filter">Tipo de entidad<\/label>/);
  assert.match(index, /id="evolution-filters"[\s\S]+name="app"[\s\S]+name="year"[\s\S]+name="month"/);
  assert.deepEqual([...index.matchAll(/<button[^>]+data-view="([^"]+)"/g)].map(match => match[1]),
    ["benchmark", "reviews", "evolution", "analytics", "alerts", "admin"]);
  assert.match(index, /id="view-alerts"/);
  assert.match(index, /Privado para tu cuenta/);
  assert.match(index, /class="nav-button hidden" id="admin-nav"/);
  assert.match(index, /id="view-admin"/);
  assert.match(index, /id="admin-tabs"[^>]*role="tablist"/);
  assert.match(index, /data-admin-log="performance"/);
  assert.match(index, /data-admin-tab="usage"/);
  assert.match(index, /id="admin-country-pills"[^>]*role="group"/);
  assert.match(index, /id="admin-platform-pills"[^>]*role="group"/);
  assert.doesNotMatch(index, /admin-subscriber-countries|admin-subscriber-platforms/);
  assert.match(app, /normalizeAdminScope\("country",adminScopeSelection\("country"\)\)/);
  assert.match(app, /normalizeAdminScope\("platform",adminScopeSelection\("platform"\)\)/);
  assert.doesNotMatch(app, /function adminScopeValue/);
  assert.match(app, /function activateAdminTab/);
  assert.match(app, /function handleAdminTabKeydown/);
  assert.match(app, /if\(view==="admin"&&!state\.userContext\?\.isAdmin\)return/);
  assert.match(app, /getMarketsAdminDashboard\(false\)/);
  assert.doesNotMatch(app, /localStorage|markets-voc-preferences|market-pulse-language/);
  assert.doesNotMatch(index, /id="view-overview"/);
  const evolutionMarkup = index.slice(index.indexOf('id="view-evolution"'), index.indexOf('id="view-alerts"'));
  const analyticsMarkup = index.slice(index.indexOf('id="view-analytics"'), index.indexOf('id="view-reviews"'));
  assert.doesNotMatch(evolutionMarkup + app, /evolution-kpis/);
  assert.doesNotMatch(evolutionMarkup, /monthly-review-segment|review-gap-controls/);
  assert.doesNotMatch(app, /monthly-review-segment/);
  assert.match(evolutionMarkup, /id="review-gap-panel"[\s\S]*id="review-gap-title"[\s\S]*id="review-deltas"/);
  assert.match(evolutionMarkup, /id="evolution-filters"[\s\S]*name="audience"[\s\S]*name="inferGeography"[\s\S]*<\/form>/);
  assert.match(evolutionMarkup, /id="monthly-matrix"[\s\S]*id="review-deltas"[\s\S]*id="review-examples"[\s\S]*id="new-review-impact"/);
  assert.match(analyticsMarkup, /class="annual-chart-layout">\s*<div id="annual-chart"[^>]*><\/div>\s*<aside id="annual-series"[^>]*><\/aside>/);
  assert.match(analyticsMarkup, /id="review-heatmap"[\s\S]*id="analytics-entity"[\s\S]*id="annual-chart"[\s\S]*id="annual-nps-chart"[\s\S]*id="review-annual"/);
  const charts = fs.readFileSync(new URL("../src/Charts.html", import.meta.url), "utf8");
  assert.match(charts, /class="rating-bar-metric"/);
  assert.match(charts, /<\/span><b aria-label="Rating/);
  assert.match(charts, /function monthlyMatrix/);
  assert.match(charts, /function newReviewImpact/);
  assert.match(charts, /class="new-review-platform"/);
  assert.doesNotMatch(charts, /new-review-mini|new-review-unavailable|new-review-platform-card/);
  assert.match(app, /monthlyNewReviewHistory\(trends,state\.snapshot,[^\n]+mobileViewport\.matches\?2:6,mobileViewport\.matches\)/);
  assert.doesNotMatch(charts, /platformBadge/);
  assert.match(app, /const mobileViewport=window\.matchMedia\("\(max-width:780px\)"\)/);
  assert.match(app, /monthlyRatingMatrix\(trends,state\.snapshot,selected,period,mobileViewport\.matches\?2:6,mobileViewport\.matches\)/);
  assert.match(app, /const compactInteger=/);
  assert.doesNotMatch(charts, /Cierre mensual|<span>\/ 5<\/span>/);
  const components = fs.readFileSync(new URL("../src/Components.html", import.meta.url), "utf8");
  assert.doesNotMatch(components, /platformBadge|platformSymbol|aria-label="Android"|aria-label="iOS"|Huawei AppGallery|#34A853/);
  assert.match(index, /id="alert-country-scope-summary"/);
  assert.match(index, /id="alert-platform-scope-summary"/);
  assert.match(index, /id="review-warning"[^>]*disabled/);
  assert.match(index, /id="review-critical"[^>]*disabled/);
  assert.match(app, /\$\("review-warning"\)\.value=draft\.reviewWarningPct/);
  assert.match(app, /\$\("review-critical"\)\.value=draft\.reviewCriticalPct/);
  assert.match(index, /id="review-rule-card" class="alert-rule-card hidden"/);
  assert.match(index, /id="review-enabled"/);
  assert.match(index, /id="daily-enabled"/);
  assert.match(index, /id="mtd-enabled"/);
  assert.match(index, /id="ytd-enabled"/);
  assert.match(index, /id="repeat-enabled"/);
  assert.match(index, /Activa por defecto/);
  assert.match(index, /Toda la base activa/);
  assert.match(app, /draft\[period\+"DropEnabled"\]/);
  assert.doesNotMatch(index, /Probar alertas/);
  assert.doesNotMatch(index, /id="newsletter-test-button"/);
  assert.match(index, /id="loader-retry"/);
  assert.doesNotMatch(app, /sendMarketsNewsletterTestEmail/);
  assert.match(app, /admin:newsletter:test"\?120000/);
  assert.match(app, /form\.dataset\.requestId/);
  assert.match(app, /state\.userContext=data\.userContext/);
  assert.match(app, /EDC Market Pulse no ha respondido a tiempo/);
  assert.doesNotMatch(app, /Promise\.all\\(\\[callServer\\("bootstrap"\\),callServer\\("user:context"\\)\\]\\)/);
  assert.match(app, /function renderDashboard\(\)\{if\(state\.view==="benchmark"\)/);
  assert.doesNotMatch(index, /id="alert-test-(?:result|button)"/);
  assert.match(app, /result\.deliveryId/);
  assert.match(index, /Restaurar valores/);
  assert.match(index, /Guardar mis alertas/);
  assert.match(app, /saveMarketsAlertPreferences\(argument\)/);
  assert.doesNotMatch(app, /email:\$\(/);
  const alertServer = fs.readFileSync(new URL("../src/55_AlertPreferences.gs", import.meta.url), "utf8");
  assert.match(alertServer, /function currentMarketsUserEmail_\(\)/);
  assert.match(alertServer, /function saveMarketsAlertPreferences\(payload\) \{\s*const email\s*=\s*currentMarketsUserEmail_/);
  assert.doesNotMatch(index, /(?:1|2|3|4) · (?:Mercado|Plataforma|Benchmark|Periodo)/);
  assert.equal((index.match(/class="bbva-logo"/g) || []).length, 2);
  assert.doesNotMatch(index, /(?:brand-mark|loader-mark)">BBVA/);
  assert.equal((assets.match(/@font-face/g) || []).length, 3);
  assert.match(assets, /font-family:"BBVA Benton Sans"/);
  assert.match(assets, /data:font\/woff2;base64,/);
  assert.match(assets, /--asset-bbva-logo:url\("data:image\/png;base64,/);
  assert.doesNotMatch(index + app, /(?:market|itms-apps|appmarket):\/\//);
});

test("Excel export keeps filters, numeric ratings and chart references and omits empty sections", async () => {
  const browser = { window: {}, Blob, TextEncoder };
  const html = fs.readFileSync(new URL("../src/Workbook.html", import.meta.url), "utf8");
  // HtmlService can interpret URL slashes inside XML template literals as comments.
  for (const line of html.split("\n")) if (line.includes("`")) assert.doesNotMatch(line, /https?:\/\//);
  vm.runInNewContext(clientScript(html), browser);
  const filters = [["Geografía", "España"], ["Desde", "2026-01-01"]];
  const result = browser.window.MarketsWorkbook.build([
    { name: "Mapa de calor", filters, header: ["Entidad", "Acceso"], rows: [] },
    { name: "Rating mensual", filters, header: ["Mes", "Android"], rows: [["2026-01", 4.8], ["2026-02", null]], chart: true },
    { name: "Comentarios", filters, header: ["Comentario"], rows: [["=2+2 <texto>"]] }
  ]);
  const bytes = Buffer.from(await result.arrayBuffer()), entries = new Map();
  for (let offset = 0; bytes.readUInt32LE(offset) === 0x04034b50;) {
    const length = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const start = offset + 30 + nameLength;
    entries.set(bytes.toString("utf8", offset + 30, start), bytes.toString("utf8", start, start + length));
    offset = start + length;
  }
  assert.doesNotMatch(entries.get("xl/workbook.xml"), /Mapa de calor/);
  assert.match(entries.get("xl/worksheets/sheet2.xml"), /España/);
  assert.match(entries.get("xl/worksheets/sheet2.xml"), /<c r="B5"><v>4.8<\/v><\/c>/);
  assert.doesNotMatch(entries.get("xl/worksheets/sheet2.xml"), /r="B6"/);
  assert.match(entries.get("xl/charts/chart2.xml"), /&apos;Rating mensual&apos;!\$B\$5:\$B\$6/);
  assert.match(entries.get("xl/worksheets/sheet3.xml"), /t="inlineStr".*?=2\+2 &lt;texto&gt;/);
  assert.throws(() => browser.window.MarketsWorkbook.build([]), /No hay datos/);
});

test("client domain deduplicates shared Android volumes and excludes competitors", () => {
  const html = fs.readFileSync(new URL("../src/Domain.html", import.meta.url), "utf8");
  const script = clientScript(html);
  const browser = {};
  browser.window = browser;
  vm.createContext(browser);
  vm.runInContext(script, browser);
  const rows = [
    { appKey: "ANDROID|AR|BBVA", volumeKey: "ANDROID|shared", volumeScope: "SHARED_LISTING", isBbva: true, rating: 4.2, ratingCount: 1000, ratingCountDelta30d: 100, fresh: true },
    { appKey: "ANDROID|CO|BBVA", volumeKey: "ANDROID|shared", volumeScope: "SHARED_LISTING", isBbva: true, rating: 4.2, ratingCount: 999, ratingCountDelta30d: 99, fresh: true },
    { appKey: "ANDROID|MX|BBVA", volumeKey: "ANDROID|mexico", volumeScope: "MARKET", isBbva: true, rating: 4.7, ratingCount: 200, ratingCountDelta30d: 20, fresh: true },
    { appKey: "ANDROID|MX|PEER", volumeKey: "ANDROID|peer", volumeScope: "MARKET", isBbva: false, rating: 4.9, ratingCount: 9000, ratingCountDelta30d: 900, fresh: true }
  ];
  const unique = browser.MarketsDomain.uniqueStoreRows(rows.filter(row => row.isBbva));
  const summary = browser.MarketsDomain.volumeSummary(rows);
  assert.equal(unique.length, 2);
  assert.equal(summary.accumulated, 1200);
  assert.equal(summary.period, 120);
  assert.equal(summary.shared, 1);
  const incomplete = [
    { appKey: "BBVA", countryCode: "MX", platform: "Android", appName: "BBVA", isBbva: true, rating: 4.8, rankingComplete: false },
    { appKey: "PEER", countryCode: "MX", platform: "Android", appName: "Peer", isBbva: false, rating: 4.5, rankingComplete: false }
  ];
  assert.deepEqual(JSON.parse(JSON.stringify(browser.MarketsDomain.countBbvaLeaders(incomplete))),
    { value: 0, comparable: 0, sole: 0, shared: 0 });
  incomplete.forEach(row => { row.rankingComplete = true; });
  assert.deepEqual(JSON.parse(JSON.stringify(browser.MarketsDomain.countBbvaLeaders(incomplete))),
    { value: 1, comparable: 1, sole: 1, shared: 0 });
  const transparent = incomplete.concat([
    { appKey: "FINTECH", countryCode: "MX", platform: "Android", segment: "FINTECH",
      appName: "Fintech", isBbva: false, rating: 5, rankingComplete: true },
    { appKey: "BBVA-IOS", countryCode: "MX", platform: "iOS", segment: "BANK",
      appName: "BBVA", isBbva: true, rating: 4.8, rankingComplete: true },
    { appKey: "PEER-IOS", countryCode: "MX", platform: "iOS", segment: "BANK",
      appName: "Peer", isBbva: false, rating: 4.8, rankingComplete: true }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(browser.MarketsDomain.countBbvaLeaders(
    transparent.filter(row => (row.segment || "BANK") === "BANK")))),
    { value: 2, comparable: 2, sole: 1, shared: 1 });
});

test("monthly summary matrix respects filters and marks shared Android volume as unavailable", () => {
  const html = fs.readFileSync(new URL("../src/Domain.html", import.meta.url), "utf8");
  const script = clientScript(html);
  const browser = {};
  browser.window = browser;
  vm.createContext(browser);
  vm.runInContext(script, browser);
  const snapshot = [
    { appKey: "ANDROID|CO|BBVA", isBbva: true, volumeScope: "SHARED_LISTING" },
    { appKey: "IOS|CO|BBVA", isBbva: true, volumeScope: "MARKET" }
  ];
  const trends = [
    { appKey: "ANDROID|CO|BBVA", platform: "Android", countryCode: "CO", country: "Colombia", isBbva: true, month: "2026-06", ratingEom: 4.5, ratingCountEom: 1000 },
    { appKey: "IOS|CO|BBVA", platform: "iOS", countryCode: "CO", country: "Colombia", isBbva: true, month: "2026-06", ratingEom: 4.7, ratingCountEom: 500 },
    { appKey: "ANDROID|CO|BBVA", platform: "Android", countryCode: "CO", country: "Colombia", isBbva: true, month: "2026-07", ratingEom: 4.6, ratingCountEom: 1100 },
    { appKey: "IOS|CO|BBVA", platform: "iOS", countryCode: "CO", country: "Colombia", isBbva: true, month: "2026-07", ratingEom: 4.8, ratingCountEom: 640 },
    { appKey: "PEER", platform: "iOS", countryCode: "CO", country: "Colombia", isBbva: false, month: "2026-07", ratingEom: 5, ratingCountEom: 99999 }
  ];
  const matrix = browser.MarketsDomain.monthlyRatingMatrix(trends, snapshot, { country: "ALL", platform: "ALL" }, "2026-07", 8);
  assert.deepEqual(Array.from(matrix.periods), ["2026-06", "2026-07"]);
  assert.deepEqual(Array.from(matrix.platforms), ["Android", "iOS", "Huawei"]);
  assert.equal(matrix.rows.length, 1);
  assert.ok(Math.abs(matrix.rows[0].cells[1].rating - (4.6*1100+4.8*640)/1740) < 1e-10);
  assert.ok(Math.abs(matrix.rows[0].cells[1].delta - ((4.6*1100+4.8*640)/1740-(4.5*1000+4.7*500)/1500)) < 1e-10);
  assert.equal(matrix.rows[0].cells[1].platforms[0].unavailable, true);
  assert.equal(matrix.rows[0].cells[1].platforms[0].value, null);
  assert.equal(matrix.rows[0].cells[1].platforms[0].rating, 4.6);
  assert.equal(matrix.rows[0].cells[1].platforms[2].rating, null);
  assert.equal(matrix.rows[0].cells[1].platforms[2].value, null);
  assert.equal(matrix.rows[0].cells[1].platforms[1].value, 640);
  assert.equal(matrix.hasSharedAndroid, true);
  const ios = browser.MarketsDomain.monthlyRatingMatrix(trends, snapshot, { country: "CO", platform: "iOS" }, "2026-07", 8);
  assert.deepEqual(Array.from(ios.platforms), ["iOS"]);
  assert.equal(ios.rows[0].cells[1].rating, 4.8);
  assert.equal(ios.rows[0].cells[1].platforms[0].value, 640);
  const june = browser.MarketsDomain.monthlyRatingMatrix(trends, snapshot, { country: "ALL", platform: "ALL" }, "2026-06", 8);
  assert.deepEqual(Array.from(june.periods), ["2026-06"]);
  assert.ok(Math.abs(june.rows[0].cells[0].rating - (4.5*1000+4.7*500)/1500) < 1e-10);
});

test("new-review impact reproduces the GEMA month-rating calculation and protects unreliable scopes", () => {
  const html = fs.readFileSync(new URL("../src/Domain.html", import.meta.url), "utf8");
  const script = clientScript(html);
  const browser = {};
  browser.window = browser;
  vm.createContext(browser);
  vm.runInContext(script, browser);
  const snapshot = [
    { appKey: "IOS|ES|BBVA", isBbva: true, volumeScope: "MARKET" },
    { appKey: "ANDROID|AR|BBVA", isBbva: true, volumeScope: "SHARED_LISTING" },
    { appKey: "HUAWEI|VE|BBVA", isBbva: true, volumeScope: "MARKET" }
  ];
  const trends = [
    { appKey: "IOS|ES|BBVA", platform: "iOS", countryCode: "ES", country: "España", isBbva: true, month: "2026-05", ratingEom: 3.9, ratingCountEom: 1519 },
    { appKey: "IOS|ES|BBVA", platform: "iOS", countryCode: "ES", country: "España", isBbva: true, month: "2026-06", ratingEom: 3.97, ratingCountEom: 1670 },
    { appKey: "ANDROID|AR|BBVA", platform: "Android", countryCode: "AR", country: "Argentina", isBbva: true, month: "2026-05", ratingEom: 2.6, ratingCountEom: 7000 },
    { appKey: "ANDROID|AR|BBVA", platform: "Android", countryCode: "AR", country: "Argentina", isBbva: true, month: "2026-06", ratingEom: 2.61, ratingCountEom: 7100 },
    { appKey: "HUAWEI|VE|BBVA", platform: "Huawei", countryCode: "VE", country: "Venezuela", isBbva: true, month: "2026-06", ratingEom: 4.1, ratingCountEom: 50 }
  ];
  const model = browser.MarketsDomain.monthlyNewReviewImpact(trends, snapshot, { country: "ALL", platform: "ALL" }, "2026-06");
  const spain = model.rows.find(row => row.countryCode === "ES");
  const argentina = model.rows.find(row => row.platform === "Android");
  assert.equal(spain.newReviews, 151);
  assert.ok(Math.abs(spain.rating - 4.674172185430463) < 1e-10);
  assert.ok(Math.abs(spain.impact - (4.674172185430463 - 3.9)) < 1e-10);
  assert.equal(argentina.rating, null);
  assert.equal(argentina.country, "Ficha compartida multipaís");
  assert.deepEqual(Array.from(argentina.reasons), ["ROUNDING"]);
  assert.equal(model.summary.platforms.find(item => item.platform === "iOS").newReviews, 151);
  assert.equal(model.summary.availableSeries, 1);
  assert.equal(model.summary.totalSeries, 2);
  assert.equal(model.rows.some(row => row.countryCode === "VE"), false);
  const ios = browser.MarketsDomain.monthlyNewReviewImpact(trends, snapshot, { country: "ES", platform: "iOS" }, "2026-06");
  assert.equal(ios.rows.length, 1);
  assert.ok(Math.abs(ios.summary.platforms[0].rating - 4.674172185430463) < 1e-10);
});

test("new-review impact rejects the real rounded Mexico and Turkey closes but accepts preserved source precision", () => {
  const html = fs.readFileSync(new URL("../src/Domain.html", import.meta.url), "utf8");
  const script = clientScript(html);
  const browser = {};
  browser.window = browser;
  vm.createContext(browser);
  vm.runInContext(script, browser);
  const snapshot = [
    { appKey: "ANDROID|MX|BBVA", isBbva: true, volumeScope: "MARKET" },
    { appKey: "IOS|MX|BBVA", isBbva: true, volumeScope: "MARKET" },
    { appKey: "ANDROID|TR|BBVA", isBbva: true, volumeScope: "MARKET" },
    { appKey: "IOS|TR|BBVA", isBbva: true, volumeScope: "MARKET" }
  ];
  const trends = [
    { appKey: "ANDROID|MX|BBVA", platform: "Android", countryCode: "MX", country: "México", isBbva: true, month: "2026-06", ratingEom: 4.24, ratingCountEom: 55676 },
    { appKey: "ANDROID|MX|BBVA", platform: "Android", countryCode: "MX", country: "México", isBbva: true, month: "2026-07", ratingEom: 4.2, ratingCountEom: 56090 },
    { appKey: "IOS|MX|BBVA", platform: "iOS", countryCode: "MX", country: "México", isBbva: true, month: "2026-06", ratingEom: 4.83, ratingCountEom: 76501 },
    { appKey: "IOS|MX|BBVA", platform: "iOS", countryCode: "MX", country: "México", isBbva: true, month: "2026-07", ratingEom: 4.82, ratingCountEom: 76819 },
    { appKey: "ANDROID|TR|BBVA", platform: "Android", countryCode: "TR", country: "Turquía", isBbva: true, month: "2026-06", ratingEom: 4.61, ratingCountEom: 2231649 },
    { appKey: "ANDROID|TR|BBVA", platform: "Android", countryCode: "TR", country: "Turquía", isBbva: true, month: "2026-07", ratingEom: 4.6, ratingCountEom: 2252920 },
    { appKey: "IOS|TR|BBVA", platform: "iOS", countryCode: "TR", country: "Turquía", isBbva: true, month: "2026-06", ratingEom: 4.68, ratingCountEom: 2091394 },
    { appKey: "IOS|TR|BBVA", platform: "iOS", countryCode: "TR", country: "Turquía", isBbva: true, month: "2026-07", ratingEom: 4.68, ratingCountEom: 2124232 }
  ];
  const model = browser.MarketsDomain.monthlyNewReviewImpact(trends, snapshot, { country: "ALL", platform: "ALL" }, "2026-07");
  for (const row of model.rows) {
    assert.equal(row.rating, null);
    assert.deepEqual(Array.from(row.reasons), ["ROUNDING"]);
  }
  assert.deepEqual(Array.from(model.rows.filter(item => item.countryCode === "MX").map(item => item.newReviews)), [414, 318]);
  assert.deepEqual(Array.from(model.rows.filter(item => item.countryCode === "TR").map(item => item.newReviews)), [21271, 32838]);
  assert.equal(browser.MarketsDomain.ratingRoundingHalfStep(4.2, "Android"), 0.05);
  assert.equal(browser.MarketsDomain.ratingRoundingHalfStep(4.82, "iOS"), 0.005);

  const previousCount = 2091394;
  const currentCount = 2124232;
  const previousRating = 4.680123;
  const expectedNewRating = 4.5;
  const currentRating = Math.round(((previousCount * previousRating +
    (currentCount - previousCount) * expectedNewRating) / currentCount) * 1000000) / 1000000;
  const precise = browser.MarketsDomain.monthlyNewReviewImpact([
    { appKey: "IOS|TR|BBVA", platform: "iOS", countryCode: "TR", country: "Turquía", isBbva: true, month: "2026-06", ratingEom: previousRating, ratingCountEom: previousCount },
    { appKey: "IOS|TR|BBVA", platform: "iOS", countryCode: "TR", country: "Turquía", isBbva: true, month: "2026-07", ratingEom: currentRating, ratingCountEom: currentCount }
  ], [{ appKey: "IOS|TR|BBVA", isBbva: true, volumeScope: "MARKET" }], { country: "TR", platform: "iOS" }, "2026-07");
  assert.ok(Math.abs(precise.summary.platforms[0].rating - expectedNewRating) < 0.001);
  assert.equal(precise.summary.availableSeries, 1);
});

test("new-review impact never blends Android, iOS or Huawei and deduplicates a shared Android listing", () => {
  const html = fs.readFileSync(new URL("../src/Domain.html", import.meta.url), "utf8");
  const script = clientScript(html);
  const browser = {};
  browser.window = browser;
  vm.createContext(browser);
  vm.runInContext(script, browser);
  const snapshot = [
    { appKey: "ANDROID|ES|BBVA", isBbva: true, volumeScope: "SHARED_LISTING", volumeKey: "ANDROID|shared" },
    { appKey: "ANDROID|CO|BBVA", isBbva: true, volumeScope: "SHARED_LISTING", volumeKey: "ANDROID|shared" },
    { appKey: "IOS|ES|BBVA", isBbva: true, volumeScope: "MARKET", volumeKey: "IOS|ES|1" }
  ];
  const pair = (appKey, platform, countryCode, country, previousRating, currentRating, previousCount, currentCount) => [
    { appKey, platform, countryCode, country, isBbva: true, month: "2026-06", ratingEom: previousRating, ratingCountEom: previousCount },
    { appKey, platform, countryCode, country, isBbva: true, month: "2026-07", ratingEom: currentRating, ratingCountEom: currentCount }
  ];
  const trends = [
    ...pair("ANDROID|ES|BBVA", "Android", "ES", "España", 4.2, 4.25, 100, 120),
    ...pair("ANDROID|CO|BBVA", "Android", "CO", "Colombia", 4.2, 4.25, 100, 120),
    ...pair("IOS|ES|BBVA", "iOS", "ES", "España", 3.8, 4.0, 100, 120)
  ];
  const global = browser.MarketsDomain.monthlyNewReviewImpact(
    trends, snapshot, { country: "ALL", platform: "ALL" }, "2026-07");
  assert.equal(global.rows.length, 2);
  assert.deepEqual(Array.from(global.rows.map(row => row.platform).sort()), ["Android", "iOS"]);
  assert.equal(global.rows.find(row => row.platform === "Android").country, "Ficha compartida multipaís");
  assert.equal(global.rows.find(row => row.platform === "Android").newReviews, 20);
  assert.equal(global.summary.platforms.find(item => item.platform === "Android").newReviews, 20);
  assert.equal(global.summary.platforms.find(item => item.platform === "iOS").newReviews, 20);
  assert.notEqual(global.summary.platforms.find(item => item.platform === "Android").rating,
    global.summary.platforms.find(item => item.platform === "iOS").rating);
  const voice = (country, inferGeography, period="2026-07", app) => browser.MarketsDomain.monthlyNewReviewImpact(
    trends, snapshot, {country,platform:"ALL",app,inferGeography}, period);
  const android = model => model.rows.find(row=>row.platform==="Android");
  for (const country of ["ES","CO"]) {
    const yes = voice(country,"YES"), no = voice(country,"NO");
    assert.equal(android(yes).countryCode,country);
    assert.equal(android(yes).available,true);
    assert.equal(android(yes).volumeScope,"SHARED_LISTING");
    assert.equal(android(yes).newReviews,null);
    assert.equal(android(no).newReviews,null);
    assert.equal(android(yes).estimatedCountryRatingVolume,null);
    assert.equal(android(yes).volumeReason,"NO_REPRESENTATIVE_SAMPLE");
    assert.equal(android(no).volumeReason,"INFERENCE_DISABLED");
    assert.equal(android(yes).rating,android(no).rating);
    assert.equal(android(yes).impact,android(no).impact);
    assert.equal(yes.summary.platforms.find(item=>item.platform==="Android").rating,android(yes).rating);
  }
  assert.equal(android(voice("CO","YES","2026-06")).rating,null);
  assert.equal(android(voice("CO","YES","2026-06")).impact,null);
  assert.equal(voice("CO","YES","2026-07","Otra aplicación").rows.length,0);

  const app = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  const render = app.slice(app.indexOf("    function renderNewReviewImpact"),app.indexOf("    const benchmarkModels"));
  const elements = {"new-review-meta":{},"new-review-impact":{}};
  let sheet;
  Object.assign(browser,{
    state:{country:"ES",snapshot}, monthlyFilters:{inferGeography:"YES"},
    D:browser.MarketsDomain, $:id=>elements[id], selection:()=>({country:browser.state.country,platform:"ALL"}),
    fmt:value=>String(value), integer:value=>String(value), signed:value=>String(value),
    translate:String, countryLabel:String, monthLabel:String, reviewFilterLabel:(_key,value)=>value,
    MarketsUI:{esc:String,empty:(title,detail)=>title+" "+detail}, mobileViewport:{matches:false}, reviewDates:()=>({end:"2026-07-31"}), setExportSheet:(_view,_title,country,filters,header,rows)=>{sheet={country,filters,header,rows};}
  });
  vm.runInContext(clientScript(fs.readFileSync(new URL("../src/Charts.html", import.meta.url), "utf8")), browser);
  browser.C=browser.MarketsCharts;
  vm.runInContext(render,browser);
  for (const [country, setting, month] of [["ES","YES","2026-07"],["CO","NO","2026-07"],["CO","YES","2026-06"]]) {
    browser.state.country=country;
    browser.monthlyFilters.inferGeography=setting;
    browser.renderNewReviewImpact(month,trends);
    const row=sheet.rows.find(row=>row[0]===month&&row[2]==="Android");
    assert.equal(sheet.country,country);
    assert.equal(sheet.filters[0][1],month);
    if(month==="2026-06"){
      assert.equal(sheet.rows.length,0);
      assert.doesNotMatch(elements["new-review-impact"].innerHTML,/data-platform="Android"/);
    }else{
      assert.equal(row[4],"Ficha Android multipaís");
      assert.equal(row[8],"N/D");
      assert.equal(row[7],android(voice(country,setting)).rating);
      assert.ok(elements["new-review-impact"].innerHTML.includes(row[4]));
      assert.ok(elements["new-review-impact"].innerHTML.includes(row[10]));
      assert.equal(sheet.rows.filter(row=>row[2]==="Android").length,2);
    }
  }
});

test("evolution includes all apps by default and supports filtering by app", () => {
  const html = fs.readFileSync(new URL("../src/Domain.html", import.meta.url), "utf8");
  const script = clientScript(html);
  const browser = {};
  browser.window = browser;
  vm.createContext(browser);
  vm.runInContext(script, browser);
  const snapshot = [
    { appKey: "BBVA", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: true },
    { appKey: "BANK", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: false },
    { appKey: "MP", platform: "Android", countryCode: "MX", segment: "FINTECH", isBbva: false }
  ];
  const trends = [
    { appKey: "BBVA", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: true, month: "2026-07", ratingEom: 4.6 },
    { appKey: "BANK", appName: "Banco Uno", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: false, month: "2026-07", ratingEom: 4.5 },
    { appKey: "MP", appName: "Fintech Uno", platform: "Android", countryCode: "MX", segment: "FINTECH", isBbva: false, month: "2026-07", ratingEom: 4.4 },
    { appKey: "BBVA-CO", platform: "Android", countryCode: "CO", segment: "BANK", isBbva: true, month: "2026-07", ratingEom: 4.7 }
  ];
  assert.deepEqual(Array.from(browser.MarketsDomain.trendRows(trends, { country: "ALL", platform: "ALL" }), row => row.appKey), ["BBVA", "BANK", "MP", "BBVA-CO"]);
  assert.deepEqual(Array.from(browser.MarketsDomain.trendRows(trends, { country: "MX", platform: "ALL" }), row => row.appKey), ["BBVA", "BANK", "MP"]);
  assert.deepEqual(Array.from(browser.MarketsDomain.trendRows(trends, { country: "MX", platform: "ALL", app: "Banco Uno" }), row => row.appKey), ["BANK"]);
  const labels = Array.from(browser.MarketsDomain.prepareSeries(browser.MarketsDomain.trendRows(trends, { country: "ALL", platform: "ALL" }), { country: "ALL", platform: "ALL" }), series => series.label).sort();
  assert.deepEqual(labels, ["BBVA Empresas Colombia", "BBVA Empresas México", "Banco Uno México", "Fintech Uno México"]);
  assert.deepEqual(Array.from(browser.MarketsDomain.selectionRows(snapshot, { country: "MX", platform: "ALL" }, "FINTECH", true), row => row.appKey), ["BBVA", "MP"]);
  const app = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  assert.match(app, /const annualTrendRequest=[^\n]*segment:"ALL"/);
  assert.match(app, /function activeTrendRows\(trends\)\{return D\.trendRows\(trends,\{\.\.\.selection\(\),app:state\.evolutionApp\}\)\}/);
  assert.doesNotMatch(app, /activeTrendRows\(\).*benchmarkSegment/);
});

test("summary comparison uses BBVA by geography and banks within one country", () => {
  const html = fs.readFileSync(new URL("../src/Domain.html", import.meta.url), "utf8");
  const script = clientScript(html);
  const browser = {};
  browser.window = browser;
  vm.createContext(browser);
  vm.runInContext(script, browser);
  const rows = [
    { appKey: "BBVA-CO-A", appName: "BBVA", platform: "Android", countryCode: "CO", segment: "BANK", isBbva: true, rating: 4.8 },
    { appKey: "PEER-CO-A", appName: "Banco Colombia", platform: "Android", countryCode: "CO", segment: "BANK", isBbva: false, rating: 4.6 },
    { appKey: "BBVA-PE-A", appName: "BBVA", platform: "Android", countryCode: "PE", segment: "BANK", isBbva: true, rating: 4.7 },
    { appKey: "BBVA-CO-I", appName: "BBVA", platform: "iOS", countryCode: "CO", segment: "BANK", isBbva: true, rating: 4.9 }
  ];
  const all = JSON.parse(JSON.stringify(browser.MarketsDomain.ratingComparison(rows, { country: "ALL", platform: "ALL" })));
  assert.deepEqual(all.map(group => [group.platform, group.rows.map(row => row.appKey)]), [
    ["Android", ["BBVA-CO-A", "BBVA-PE-A"]], ["iOS", ["BBVA-CO-I"]]
  ]);
  const country = JSON.parse(JSON.stringify(browser.MarketsDomain.ratingComparison(rows, { country: "CO", platform: "Android" })));
  assert.deepEqual(country[0].rows.map(row => row.appKey), ["BBVA-CO-A", "PEER-CO-A"]);
  assert.deepEqual(Array.from(browser.MarketsDomain.exclusiveScopeSelection(["ALL", "AR"], "AR", true)), ["AR"]);
  assert.deepEqual(Array.from(browser.MarketsDomain.exclusiveScopeSelection(["AR", "PE"], "PE", true)), ["AR", "PE"]);
  assert.deepEqual(Array.from(browser.MarketsDomain.exclusiveScopeSelection(["AR", "ALL"], "ALL", true)), ["ALL"]);
  assert.deepEqual(Array.from(browser.MarketsDomain.exclusiveScopeSelection([], "AR", false)), ["ALL"]);
});

test("all-markets benchmark keeps every market on one page", () => {
  const app = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  assert.match(app, /function renderBenchmark\(\)[\s\S]+D\.selectionRows\(state\.snapshot,selection\(\),state\.benchmarkSegment,true\)/);
  assert.match(app, /Object\.keys\(groups\)\.sort\(\)\.map/);
  assert.match(app, /alwaysChips:\["segment","ranking"\]/);
  assert.doesNotMatch(app, /vista agregada está reservada|Selecciona un mercado · BBVA Empresas/);
});

test("evolution KPIs use BBVA closes for the selected period", () => {
  const html = fs.readFileSync(new URL("../src/Domain.html", import.meta.url), "utf8");
  const script = clientScript(html);
  const browser = {};
  browser.window = browser;
  vm.createContext(browser);
  vm.runInContext(script, browser);
  const trends = [
    { appKey: "BBVA-A", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: true, month: "2025-12", ratingEom: 4 },
    { appKey: "BBVA-A", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: true, month: "2026-06", ratingEom: 4.2 },
    { appKey: "BBVA-A", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: true, month: "2026-07", ratingEom: 4.3 },
    { appKey: "PEER", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: false, month: "2025-12", ratingEom: 5 },
    { appKey: "PEER", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: false, month: "2026-07", ratingEom: 5 }
  ];
  const snapshot = [
    { appKey: "BBVA-A", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: true },
    { appKey: "BBVA-I", platform: "iOS", countryCode: "MX", segment: "BANK", isBbva: true },
    { appKey: "BBVA-H", platform: "Huawei", countryCode: "MX", segment: "BANK", isBbva: true },
    { appKey: "PEER", platform: "Android", countryCode: "MX", segment: "BANK", isBbva: false }
  ];
  const result = browser.MarketsDomain.evolutionKpis(trends, snapshot, { country: "MX", platform: "ALL" }, "2026-07");
  assert.equal(result.yearClose, 4);
  assert.equal(result.monthClose, 4.2);
  assert.ok(Math.abs(result.annual - 0.3) < 1e-10);
  assert.ok(Math.abs(result.monthly - 0.1) < 1e-10);
  assert.equal(result.coverage, 0.5);
  assert.equal(result.observed, 1);
  assert.equal(result.expected, 2);
});

 test("weighted domain aggregation prioritizes catalog, includes Huawei and deduplicates shared volume", () => {
  const browser={};browser.window=browser;vm.createContext(browser);
  vm.runInContext(clientScript(fs.readFileSync(new URL("../src/Domain.html",import.meta.url),"utf8")),browser);
  const D=browser.MarketsDomain;
  const rows=[{appKey:"a",volumeKey:"shared",volumeScope:"SHARED_LISTING",rating:4,ratingCount:900},{appKey:"b",volumeKey:"shared",volumeScope:"SHARED_LISTING",rating:4,ratingCount:900},{appKey:"h",platform:"Huawei",rating:2,ratingCount:100}];
  assert.equal(D.weightedMean(rows,r=>r.rating,true),3.8);
  rows[2].groupUserWeight=1;
  assert.equal(D.weightedMean(rows,r=>r.rating,true),2);
  assert.equal(D.weightedMean([{rating:3},{rating:5}]),4);
  assert.equal(D.weightedMean([{rating:null}]),null);
  const trends=rows.map(row=>({...row,isBbva:true,countryCode:"CO",month:"2026-10",ratingEom:row.rating,ratingCountEom:row.ratingCount,rating:undefined,ratingCount:undefined}));
  assert.equal(D.prepareSeries(trends,{country:"ALL",platform:"ALL"})[0].points[0].value,D.prepareSeries(trends,{country:"CO",platform:"ALL"})[0].points[0].value);
  assert.equal(D.evolutionKpis(trends,[],{country:"ALL",platform:"ALL"},"2026-10").current,2);
 });


test("performance separates page latency, real calls, reuse and timeouts by release", () => {
  const result = context.summarizeMarketsPerformance_([
    ["PERFORMANCE","reviews","REVIEW:PAGE","RPC 120 OK","56"],
    ["PERFORMANCE","reviews","REVIEW:PAGE","RPC 500 OK","56"],
    ["PERFORMANCE","reviews","REVIEW:PAGE","RPC 60000 TIMEOUT","56"],
    ["PERFORMANCE","reviews","REVIEW:PAGE","CACHE 0 OK","56"],
    ["PERFORMANCE","reviews","REVIEW:PAGE","SHARED 0 OK","56"],
    ["PERFORMANCE","reviews","REVIEW:PAGE","RPC 40 OK","57"],
    ["PERFORMANCE","reviews","READY","UI 900 OK","57"]
  ]);
  const previous = result.find(row => row.version === "56");
  assert.equal(previous.calls, 2);
  assert.equal(previous.p50, 120);
  assert.equal(previous.p95, 500);
  assert.equal(previous.timeouts, 1);
  assert.equal(previous.hits, 1);
  assert.equal(previous.shared, 1);
  assert.equal(result.find(row => row.operation === "READY").uiP95, 900);
});

test("Spanish review labels use reseñas in the UI, charts, exports and communications", () => {
  for (const name of [
    "Index.html", "App.html", "Charts.html", "Workbook.html", "AlertFeedback.html",
    "50_Alerts.gs", "56_Newsletter.gs", "58_Admin.gs"
  ]) {
    const source = fs.readFileSync(new URL("../src/" + name, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\b(?:opniones|opiniones|opini[oó]n)\b/iu, name);
  }
  const app = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  assert.match(app, /"Reseñas del año seleccionado":\["Reviews from the selected year"/);
  assert.match(app, /setExportSheet\("evolution","NPS de reseñas"/);
});

test("doGet opens the dashboard for authenticated newsletter access and overlays verified votes", () => {
  const runtime = vm.createContext({
    currentMarketsUserEmail_: () => "recipient@bbva.com",
    parseMarketsNewsletterInteraction_: token => ({ action: token }),
    parseMarketsAlertFeedback_: token => ({ vote: token }),
    requireMarketsNewsletterInteractionLink_: (_token, email) => assert.equal(email, "recipient@bbva.com"),
    requireMarketsAlertFeedbackLink_: () => { throw new Error("wrong account"); },
    renderMarketsAlertFeedbackPage_: token => ({ route: "alert", token }),
    renderMarketsNewsletterInteractionPage_: token => ({ route: "newsletter", token })
  });
  runtime.HtmlService = {
    createHtmlOutput: html => ({ html }),
    createTemplateFromFile: name => ({
      evaluate() { return {
        name, feedback: this.feedback, newsletterOpen: this.newsletterOpen, initialView: this.initialView,
        setTitle() { return this; }, addMetaTag() { return this; }, setFaviconUrl() { return this; }
      }; }
    })
  };
  vm.runInContext(sources, runtime);
  const verified = runtime.doGet({ parameter: { newsletterInteraction: "negative", view: "alerts" } });
  assert.equal(verified.name, "Index");
  assert.equal(verified.feedback.vote, "negative");
  assert.equal(verified.feedback.newsletter, true);
  assert.equal(verified.initialView, "alerts");
  assert.match(runtime.doGet({ parameter: { alertFeedback: "positive" } }).html, /cuenta conectada/);
  const open = runtime.doGet({ parameter: { newsletterInteraction: "open" } });
  assert.equal(open.name, "Index");
  assert.equal(open.newsletterOpen, "open");
  assert.equal(open.feedback, null);
  assert.equal(runtime.doGet({ parameter: { newsletterInteraction: "unsubscribe" } }).route, "newsletter");
  assert.equal(runtime.doGet({ parameter: { alertFeedback: "unsubscribe" } }).route, "alert");
});

test("trend cache reuses a matching global series without another country RPC", async () => {
  const script = clientScript(fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8"));
  const helper = script.slice(script.indexOf("    function trendKey("), script.indexOf("    async function loadTrends("));
  let requests = 0, settle;
  const runtime = vm.createContext({
    state: { trendCache: new Map() },
    callServer: () => { requests++; return new Promise(resolve => { settle = resolve; }); }
  });
  vm.runInContext(helper, runtime);
  const global = { countryCode: "", platform: "", segment: "ALL", months: 36, bbvaOnly: false };
  const argentina = { ...global, countryCode: "AR" };
  const pendingGlobal = runtime.fetchTrends(global);
  const pendingCountry = runtime.fetchTrends(argentina);
  settle([{ countryCode: "ES" }, { countryCode: "AR" }]);
  await pendingGlobal;
  assert.deepEqual(Array.from(await pendingCountry, row => row.countryCode), ["AR"]);
  assert.deepEqual(Array.from(await runtime.fetchTrends(argentina), row => row.countryCode), ["AR"]);
  assert.equal(requests, 1);
  const differentScope = runtime.fetchTrends({ ...argentina, months: 18 });
  settle([]);
  await differentScope;
  assert.equal(requests, 2);
});

test("newsletter access is recorded before bootstrap and a failed RPC retains the token for retry", () => {
  const source = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  const handler = source.slice(source.indexOf("    function recordNewsletterOpen()"), source.indexOf("    function openEmailFeedback()"));
  const timers = [], attempts = [], dataset = { newsletterOpen: "signed-token" };
  let success, failure;
  const run = {
    withSuccessHandler(fn) { success = fn; return this; },
    withFailureHandler(fn) { failure = fn; return this; },
    recordMarketsNewsletterOpen(token) { attempts.push(token); }
  };
  const sandbox = vm.createContext({
    document: { body: { dataset }, visibilityState: "hidden", removeEventListener() {} },
    google: { script: { run } }, setTimeout: (callback, time) => timers.push([callback,time]),
    showToast: () => assert.fail("The first failure should be retried silently")
  });
  vm.runInContext(handler, sandbox);
  sandbox.recordNewsletterOpen();
  assert.deepEqual(attempts, []);
  sandbox.document.visibilityState = "visible";
  sandbox.recordNewsletterOpen();
  failure(new Error("RPC unavailable"));
  assert.equal(dataset.newsletterOpen, "signed-token");
  assert.equal(timers[0][1], 500);
  timers[0][0]();
  success({ open: true });
  assert.equal(dataset.newsletterOpen, undefined);
  assert.deepEqual(attempts, ["signed-token", "signed-token"]);
  const init = source.match(/function initializeApp\(\).*?loadBootstrap\(\)/s)[0];
  assert.match(init, /recordNewsletterOpen\(\).*loadBootstrap\(\)/s);
});

test("review audience keeps its value and localizes the visible BEI filter across review views", () => {
  const index = fs.readFileSync(new URL("../src/Index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  const copy = vm.runInNewContext("(" + app.split("const interfaceCopy=")[1].split("const supportedLanguage=")[0].trim().slice(0,-1) + ")");
  assert.deepEqual([...copy.BEI], ["B&I", "ŞKB"]);
  assert.equal((index.match(/<option value="BEI">BEI<\/option>/g) || []).length, 3);
  assert.match(app, /if\(key==="audience"\)return translate/);
  for (const label of ["Inferir datos", "Incluye geografías inferidas de Android.", "Guardar mis alertas", "Accesos desde newsletters"]) {
    assert.equal(copy[label].length, 2);
    assert.ok(copy[label].every(translation => translation && translation !== label), label);
  }
});

test("review prefetch uses the same scope key and retries only after a snapshot miss", async () => {
  const script = clientScript(fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8"));
  const helper = script.slice(script.indexOf("    const reviewRequests="), script.indexOf("    function trackReady("));
  const calls = [];
  const runtime = vm.createContext({
    state: { view: "benchmark" }, trackUsage() {},
    callServer(method, scope, prefetch) {
      return new Promise(resolve => calls.push({ method, scope, prefetch, resolve }));
    }
  });
  vm.runInContext(helper, runtime);
  const request = { country: "ES", page: 0, language: "es" };
  const background = runtime.fetchReviewData("review:page", request, true);
  const visible = runtime.fetchReviewData("review:page", { language: "es", page: 0, country: "ES" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].prefetch, true);
  const page = { total: 12 };
  calls[0].resolve(page);
  assert.equal(await background, page);
  assert.equal(await visible, page);
  assert.equal(await runtime.fetchReviewData("review:page", request), page);
  assert.equal(calls.length, 1);

  const otherScope = { ...request, country: "PE" };
  const miss = runtime.fetchReviewData("review:page", otherScope, true);
  const one = runtime.fetchReviewData("review:page", otherScope);
  const two = runtime.fetchReviewData("review:page", otherScope);
  calls[1].resolve(null);
  assert.equal(await miss, null);
  await Promise.resolve();
  assert.equal(calls.length, 3);
  assert.equal(calls[2].prefetch, false);
  calls[2].resolve(page);
  assert.equal(await one, page);
  assert.equal(await two, page);
});

test("adoption uses one activity series while usage analytics retains both series", () => {
  const app = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  assert.match(app, /renderAdminActivity\("admin-adoption-chart",trend,"Usuarios",day=>day.users\|\|0,"Usuarios por día"\)/);
  assert.match(app, /function renderUsageTrend\(rows,target="admin-usage-trend"\)[^\n]+class="sessions"/);
  assert.doesNotMatch(app, /activity-secondary/);
});

test("the useful reviews heading follows the year and language selected in annual analysis", () => {
  const source = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  const translations = source.slice(source.indexOf("    const interfaceCopy="), source.indexOf("    const originalCopy="));
  const start = source.indexOf("      const currentYear=scope.year===reviewDates()");
  const end = source.indexOf("      const filters=", start);
  assert.ok(start >= 0 && end > start);
  const heading = vm.runInNewContext(translations + "(year,language='es')=>{ appLanguage=language; const scope={year};" + source.slice(start, end) + "return helpfulTitle; }", {
    navigator: { languages: ["es"] },
    reviewDates: () => ({ end: "2026-11-16" })
  });
  assert.equal(heading("2026"), "Top 3 de reseñas, más útiles para los clientes, del acumulado del año hasta la fecha");
  assert.equal(heading("2025"), "Top 3 de reseñas, más útiles para los clientes, del 2025");
  assert.equal(heading("2024"), "Top 3 de reseñas, más útiles para los clientes, del 2024");
  assert.equal(heading("2026", "en"), "Top 3 most helpful reviews for customers year to date");
  assert.equal(heading("2025", "en"), "Top 3 most helpful reviews for customers in 2025");
  assert.equal(heading("2026", "tr"), "Yılbaşından bugüne müşteriler için en yararlı 3 yorum");
  assert.equal(heading("2025", "tr"), "2025 yılında müşteriler için en yararlı 3 yorum");
  assert.match(source, /annual\.topHelpful\.length\?[^\n]+<h4>\$\{U\.esc\(helpfulTitle\)\}<\/h4>/);
});

test("monthly review headings follow the applied month, language and NPS mode", () => {
  const source = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  const translations = source.slice(source.indexOf("    const interfaceCopy="), source.indexOf("    const originalCopy="));
  const helper = source.slice(source.indexOf("    function renderMonthlyReviewTitles("), source.indexOf("    async function loadMonthlyReviews("));
  const nodes = { "review-gap-title": {}, "review-examples-title": {} };
  const runtime = vm.createContext({
    navigator: { languages: ["es"] }, reviewNpsEnabled: false,
    reviewDates: () => ({ end: "2026-11-26" }), $: id => nodes[id]
  });
  vm.runInContext(translations + helper + `
    globalThis.titles=(month,language,enabled)=>{
      appLanguage=language;reviewNpsEnabled=enabled;renderMonthlyReviewTitles(month);
      return [$("review-gap-title").textContent,$("review-examples-title").textContent];
    };`, runtime);
  const titles = (month, language = "es", enabled = false) => Array.from(runtime.titles(month,language,enabled));
  const current = ["Variaciones de los bloques funcionales en el mes en curso", "Ejemplos de reseñas, de las variaciones identificadas, del mes en curso"];
  assert.deepEqual(titles(""), current);
  assert.deepEqual(titles("2026-11"), current);
  assert.deepEqual(titles("2026-09"), ["Variaciones de los bloques funcionales en septiembre de 2026", "Ejemplos de reseñas, de las variaciones identificadas, de septiembre de 2026"]);
  assert.deepEqual(titles("2025-11"), ["Variaciones de los bloques funcionales en noviembre de 2025", "Ejemplos de reseñas, de las variaciones identificadas, de noviembre de 2025"]);
  assert.deepEqual(titles("2026-09", "es", true), ["Brecha de NPS por bloque", "Ejemplos de reseñas, de las variaciones identificadas, de septiembre de 2026"]);
  assert.deepEqual(titles("2026-11", "en"), ["Functional block changes this month", "Review examples of the changes identified this month"]);
  assert.deepEqual(titles("2026-09", "en"), ["Functional block changes in September 2026", "Review examples of the changes identified in September 2026"]);
  assert.deepEqual(titles("2026-11", "tr"), ["Bu ayın işlev grubu değişimleri", "Bu ay belirlenen değişimlere ilişkin yorum örnekleri"]);
  assert.deepEqual(titles("2026-09", "tr"), ["Eylül 2026 dönemindeki işlev grubu değişimleri", "Eylül 2026 döneminde belirlenen değişimlere ilişkin yorum örnekleri"]);
  assert.deepEqual(titles("2026-11"), current);
  assert.match(source, /async function loadMonthlyReviews\(period\)\{[\s\S]*?renderMonthlyReviewTitles\(analysisMonth,current\);[\s\S]*?if\(key===monthlyReviewKey/);
  assert.match(source, /function applyReviewNpsMode\(enabled,rerender=true\)\{[\s\S]*?renderMonthlyReviewTitles\(state\.periodYear&&state\.periodMonth\?/);
  const index = fs.readFileSync(new URL("../src/Index.html", import.meta.url), "utf8");
  assert.ok(index.includes(`id="review-examples-title">${current[1]}</h3>`));
});

test("functional block chart uses the localized monthly title for accessibility", () => {
  const window = { MarketsUI: { esc: String } };
  vm.runInNewContext(clientScript(fs.readFileSync(new URL("../src/Charts.html", import.meta.url), "utf8")), { window });
  const title = "Variaciones de los bloques funcionales en septiembre de 2026";
  const rows = [{ label: "Pagos", promoters: 2, detractors: 1 }];
  const html = window.MarketsCharts.reviewBlockCounts(rows, String, String, title);
  assert.ok(html.includes(`aria-label="${title}"`));
  const source = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  assert.match(source, /C\.reviewBlockCounts\(deltas,integer,translate,\$\("review-gap-title"\)\.textContent\)/);
});

test("monthly gaps use the same column definitions for the table and workbook", () => {
  const source = fs.readFileSync(new URL("../src/App.html", import.meta.url), "utf8");
  const columns = vm.runInNewContext(source.slice(source.indexOf("    const reviewGapPercent"),
    source.indexOf("    function renderReviewGaps(")) + "reviewGapColumns", { integer: String, fmt: String, signed: String });
  const gap = { label: "Generalista", weight: 100, total: 4, assignedGeography: 3, detractors: 0, promoters: 4, balance: 100, gap: 105 };
  assert.equal(columns[3].label, "Geografía inferida o validada");
  assert.deepEqual(Array.from(columns, column => column.value(gap)), ["Generalista", 100, 4, 3, 0, 100, 0, 100, 105]);
  assert.match(source, /reviewGapColumns\.map\(column=>column\.label\),data\.deltas\.map\(row=>reviewGapColumns\.map\(column=>column\.value\(row\)\)\)/);
});

test('monthly pulse renders independent store ratings and exact counts from cached trend rows, including gaps and zero',()=>{
  const browser={};browser.window=browser;vm.createContext(browser);
  for(const file of ['Domain.html','Components.html','Charts.html'])vm.runInContext(clientScript(fs.readFileSync(new URL('../src/'+file,import.meta.url),'utf8')),browser);
  const D=browser.MarketsDomain,C=browser.MarketsCharts;
  const row=(platform,month,ratingEom,ratingCountEom,extra={})=>({appKey:platform,countryCode:'ES',platform,month,ratingEom,ratingCountEom,isBbva:true,...extra});
  const rows=[row('Android','2026-09',4.73,7955,{volumeScope:'SHARED_LISTING'}),row('iOS','2026-09',4.1,1987),row('Huawei','2026-09',5,0),row('Android','2026-11',4.77,8595,{volumeScope:'SHARED_LISTING'}),row('iOS','2026-11',4.16,2196),row('Huawei','2026-11',5,null),row('iOS','2026-12',5,9999),row('iOS','2026-11',1,9999,{countryCode:'TR',appKey:'TR'})];
  const selected={country:'ES',platform:'ALL',app:'BBVA Empresas'};
  const model=D.monthlyRatingMatrix(rows,[],selected,'2026-11',6);
  assert.deepEqual(Array.from(model.periods),['2026-09','2026-10','2026-11']);
  const [sep,oct,nov]=model.rows[0].cells;
  assert.equal(sep.platforms[2].value,0);assert.equal(oct.rating,null);assert.equal(nov.delta,null);
  assert.equal(nov.platforms[0].rating,4.77);assert.equal(nov.platforms[0].value,null);assert.equal(nov.platforms[2].rating,5);assert.equal(nov.platforms[2].value,null);
  const opts={format:(v,n)=>v.toFixed(n),integer:v=>String(v),compactInteger:v=>v>999?'2,2 mil':String(v),monthLabel:String,signed:String,reviewNpsEnabled:false,currentMonth:'2026-11'};
  // Match the production number formatter's null handling for missing data.
  opts.format=(v,n)=>Number.isFinite(v)?v.toFixed(n):'—';
  const html=C.monthlyMatrix(model,opts);
  assert.match(html,/monthly-review-rating[^>]*>4\.77<\/b>/);assert.match(html,/monthly-review-count unavailable[^>]*>N\/D<\/span>/);assert.match(html,/monthly-review-count[^>]*>0<\/span>/);
  assert.match(html,/App Store · Valoraciones: 2196/);assert.match(html,/monthly-review-count[^>]*>2,2 mil<\/span>/);assert.match(html,/En curso/);assert.doesNotMatch(html,/9999|2026-12|monthly-nps/);
  assert.match(C.monthlyMatrix(model,{...opts,currentMonth:'2026-12'}),/Cierre seleccionado/);
  const mobile=D.monthlyRatingMatrix(rows,[],selected,'2026-11',2,true);assert.deepEqual(Array.from(mobile.periods),['2026-10','2026-11']);
});

test('dashboard warm cache and persistent fallback preserve store close ratings and counts without extra sheet reads',()=>{
  const server={console,Date,Utilities,MARKETS_CONFIG:{timeZone:'Europe/Madrid'}};
  vm.createContext(server);vm.runInContext(sources,server);
  const entries=new Map(),persistent=new Map(),readCounts={sheet:0};
  const cache={get:k=>entries.get(k),put:(k,v)=>entries.set(k,v),remove:k=>entries.delete(k),removeAll:ks=>ks.forEach(k=>entries.delete(k))};
  server.CacheService={getScriptCache:()=>cache};
  const rows=[{countryCode:'ES',platform:'iOS',segment:'BANK',isBbva:true,month:'2026-11',ratingEom:4.16,ratingCountEom:2196},
    {countryCode:'ES',platform:'Huawei',segment:'BANK',isBbva:true,month:'2026-11',ratingEom:5,ratingCountEom:1},
    {countryCode:'TR',platform:'Android',segment:'BANK',isBbva:true,month:'2026-11',ratingEom:4.6,ratingCountEom:2000000}];
  server.openMarketsSpreadsheet_=()=>{throw new Error('Unexpected Sheets access')};
  server.buildAllDashboardTrendsForWeb_=()=>{readCounts.sheet++;return rows};
  server.buildMarketsDashboardBootstrap_=(_ss,trends)=>({meta:{dataDate:'2026-11-30'},snapshot:[],trends});
  server.tryWriteMarketsPersistentCache_=(name,data)=>{persistent.set(name,JSON.stringify(data));return {ok:true}};
  server.readMarketsPersistentCache_=name=>JSON.parse(persistent.get(name)||'null');
  assert.equal(server.refreshMarketsDashboardCache_({}).persistentCacheReady,true);
  const request={countryCode:'ES',segment:'ALL',months:18};
  const expected=rows.filter(r=>r.countryCode==='ES');
  const plain=value=>JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(server.getMarketsDashboardTrends(request,true)),expected);
  entries.clear(); // L1 eviction: existing L2 snapshot still supplies the same fields.
  assert.deepEqual(plain(server.getMarketsDashboardTrends(request,true)),expected);
  assert.equal(readCounts.sheet,1);
  assert.equal(server.MARKETS_WEB.cacheSchemaVersion,'2026.10.21.41');
});
