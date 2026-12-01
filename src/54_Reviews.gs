/** Reseñas de escaparates de App Store, con almacenamiento y activadores propios. */
var MARKETS_REVIEW_HEADERS = Object.freeze([
  'review_key', 'app_key', 'country_code', 'platform', 'store_id', 'review_id',
  'updated_at', 'rating', 'version', 'title', 'original', 'es', 'en', 'tr'
]);

const MARKETS_REVIEW_METADATA_COLUMN = 16;
const MARKETS_REVIEW_METADATA_HEADER = 'store_metadata';

function setupMarketsReviews() {
  const access = requireMarketsReviewOwner_();
  if (!access.ss.getSheetByName('MARKET_REVIEWS')) {
    const sheet = access.ss.insertSheet('MARKET_REVIEWS');
    const headers = [...MARKETS_REVIEW_HEADERS, 'captured_at', MARKETS_REVIEW_METADATA_HEADER];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  const sheet = marketsReviewSheet_(access.ss);
  ensureSheetCapacity_(sheet, 2, 15);
  const captured = sheet.getRange(1, 15);
  if (!captured.getValue()) captured.setValue('captured_at');
  installMarketsReviewSupervisor_();
}

function requireMarketsReviewOwner_() {
  const access = requireMarketsAdministrator_();
  if (access.email !== normalizeEmailForComparison_(Session.getEffectiveUser().getEmail())) {
    throw new Error('Esta operación está reservada al propietario de los activadores.');
  }
  return access;
}

/** Migración explícita y aditiva para instalaciones con el contrato anterior. */
function migrateMarketsReviewMetadata() {
  const { ss } = requireMarketsReviewOwner_();
  const lock = LockService.getUserLock();
  lock.waitLock(5000);
  try {
    const sheet = marketsReviewSheet_(ss);
    if (sheet.getRange(1, 15).getValue() !== 'captured_at') {
      throw new Error('MARKET_REVIEWS no tiene la cabecera esperada captured_at.');
    }
    if (marketsReviewWidth_(sheet) === MARKETS_REVIEW_METADATA_COLUMN) return { changed: false };
    if (sheet.getLastColumn() >= MARKETS_REVIEW_METADATA_COLUMN) {
      throw new Error('La columna de metadatos ya contiene datos con otro contrato.');
    }
    ensureSheetCapacity_(sheet, 2, MARKETS_REVIEW_METADATA_COLUMN);
    sheet.getRange(1, MARKETS_REVIEW_METADATA_COLUMN).setValue(MARKETS_REVIEW_METADATA_HEADER);
    SpreadsheetApp.flush();
    return { changed: true };
  } finally {
    lock.releaseLock();
  }
}

function marketsReviewWidth_(sheet) {
  return sheet.getLastColumn() >= MARKETS_REVIEW_METADATA_COLUMN &&
    sheet.getRange(1, MARKETS_REVIEW_METADATA_COLUMN).getValue() === MARKETS_REVIEW_METADATA_HEADER
    ? MARKETS_REVIEW_METADATA_COLUMN : 15;
}

function marketsReviewMetadata_(row) {
  return parseMarketsReviewMetadata_(row[MARKETS_REVIEW_METADATA_COLUMN - 1]);
}

function parseMarketsReviewMetadata_(value) {
  try { return JSON.parse(value) || {}; }
  catch (ignored) { return {}; }
}

function mergeMarketsReviewMetadata_(previous, source) {
  const out = { ...previous };
  if (source.author) out.author = source.author;
  if (Number.isInteger(source.helpful) && source.helpful >= 0) out.helpful = source.helpful;
  if (source.reply && (!out.replyDate || (source.replyDate && source.replyDate >= out.replyDate))) {
    if (out.reply !== source.reply) delete out.replyTranslations;
    out.reply = source.reply;
    if (source.replyDate) out.replyDate = source.replyDate;
    if (source.replyAuthor) out.replyAuthor = source.replyAuthor;
  }
  return Object.keys(out).length ? JSON.stringify(out) : '';
}

function runMarketsReviewBackfill() {
  requireMarketsReviewOwner_();
  return collectMarketsReviews_();
}

function runMarketsReviewTranslation() {
  requireMarketsReviewOwner_();
  const result = translateMarketsReviews_();
  console.log(JSON.stringify(result));
  return result;
}

function marketsReviewSheet_(ss) {
  const sheet = ss.getSheetByName('MARKET_REVIEWS');
  if (!sheet) throw new Error('La colección de reseñas todavía no está configurada.');
  assertCurrentSheetContract_(sheet, MARKETS_REVIEW_HEADERS,
    sheet.getRange(1, 1, 1, MARKETS_REVIEW_HEADERS.length).getValues()[0]);
  return sheet;
}

function marketsReviewFeedUrl_(app, page) {
  return 'https://itunes.apple.com/' + app.countryCode.toLowerCase() + '/rss/customerreviews/page=' +
    page + '/id=' + app.appId + '/sortby=mostrecent/json';
}

function parseMarketsReviewFeed_(app, page, payload) {
  const feed = JSON.parse(payload).feed;
  const links = feed && Array.isArray(feed.link) ? feed.link.map(link => link.attributes || {}) : [];
  if (!links.some(link => link.rel === 'self' && link.href === marketsReviewFeedUrl_(app, page))) {
    throw new Error('El escaparate devuelto no coincide con el solicitado.');
  }
  const entries = Array.isArray(feed.entry) ? feed.entry : feed.entry ? [feed.entry] : [];
  const rows = entries.flatMap(entry => {
    const id = trimString_(entry.id?.label), original = trimString_(entry.content?.label);
    const rating = Number(entry['im:rating']?.label), updatedAt = trimString_(entry.updated?.label);
    if (!/^\d+$/.test(id) || !original || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        !Number.isFinite(Date.parse(updatedAt))) return [];
    const metadata = mergeMarketsReviewMetadata_({}, { author: trimString_(entry.author?.name?.label) });
    return [[JSON.stringify([app.platform, app.countryCode, app.appId, id]), app.appKey, app.countryCode,
      app.platform, app.appId, id, updatedAt, rating, trimString_(entry['im:version']?.label),
      trimString_(entry.title?.label), original, '', '', '', '', metadata]];
  });
  const more = links.some(link => link.rel === 'next' && String(link.href).split('?')[0].replace(/\/xml$/, '/json') === marketsReviewFeedUrl_(app, page + 1));
  // The feed may include an app header, which is not a customer review.
  const reviewEntries = entries.filter(entry => entry['im:rating'] != null || (entry.updated && entry.content && !entry['im:name']));
  return { rows, more, rejected: Math.max(0, reviewEntries.length - rows.length),
    paginationWarning: links.some(link => link.rel === 'next') && !more };
}

// A bounded, independent reconciliation of the public review feeds. The
// ordinary ingestion owns review insertion/edits; this job audits those
// records and only refreshes store_metadata on unambiguous existing rows.
const MARKETS_IOS_METADATA_REFRESH = 'MARKETS_IOS_METADATA_REFRESH';
const MARKETS_METADATA_AUDIT_VERSION = 2;
const MARKETS_METADATA_AUDIT_FIELDS = Object.freeze([
  'checked', 'matched', 'storefrontMatched', 'missing', 'outdated', 'conflicts', 'duplicates', 'missingStorefront', 'invalidMetadata', 'rejected', 'emptyPages', 'paginationWarnings', 'limitedListings', 'failedListings'
]);

function advanceMarketsIosMetadata_(now = new Date(), manual = false) {
  return advanceMarketsReviewMetadata_('iOS', now, manual);
}

function marketsIosMetadataObservation_(row) {
  return { key: row[0], id: row[5], date: row[6], rating: row[7], title: row[9], original: row[10], metadata: marketsReviewMetadata_(row) };
}

function newMarketsMetadataAudit_() {
  return Object.fromEntries(MARKETS_METADATA_AUDIT_FIELDS.map(field => [field, 0]));
}

function marketsMetadataAuditHasFindings_(audit) {
  return ['missing', 'outdated', 'conflicts', 'duplicates', 'missingStorefront', 'invalidMetadata', 'rejected', 'paginationWarnings', 'failedListings']
    .some(field => audit[field] > 0);
}

/** One compact row per committed batch, not per observed review. No authors, text or review IDs. */
function marketsMetadataAuditRow_(state, platform, listing, diagnostic, details) {
  const { fromPage = '', toPage = '', status, windowStatus = '', updated = 0, affectedMonths = [] } = details;
  return [new Date().toISOString(), marketsReviewDigest_([state.runId, state.listing, fromPage, toPage, status, state.pages]),
    state.runId, state.day, platform, listing.appKey, listing.countryCode, status, fromPage, toPage,
    state.windowPages, windowStatus, updated, affectedMonths.join(','),
    ...MARKETS_METADATA_AUDIT_FIELDS.map(field => Number(diagnostic[field]) || 0)];
}

/** A retry after an uncertain Sheet write must not duplicate a batch or advance its cursor twice. */
function writeMarketsMetadataAudit_(ss, row) {
  const name = MARKETS_CONFIG.sheets.metadataAudit, headers = MARKETS_CONFIG.headers.metadataAudit;
  if (row.length !== headers.length || !row[1]) throw new Error('Registro de conciliación incompatible.');
  const existing = ss.getSheetByName(name);
  const sheet = existing || ss.insertSheet(name);
  ensureCurrentSheetContract_(sheet, headers);
  if (sheet.getLastRow() === 1) applyTableStyle_(sheet, headers.length);
  const total = sheet.getLastRow() - 1;
  const matches = total ? sheet.getRange(2, 2, total, 1).createTextFinder(row[1]).matchEntireCell(true).matchCase(true).findAll() : [];
  if (matches.length > 1) throw new Error('Identificador de conciliación duplicado.');
  const start = matches.length ? matches[0].getRow() : sheet.getLastRow() + 1;
  if (!matches.length) {
    ensureSheetCapacity_(sheet, start, headers.length);
    // Preserve ISO timestamps/months and leading zeros; escape literal strings as in the log archives.
    sheet.getRange(start, 1, 1, headers.length).setNumberFormat('@').setValues([row.map(marketsReviewLiteral_)]);
    SpreadsheetApp.flush();
  }
  if (JSON.stringify(sheet.getRange(start, 1, 1, headers.length).getValues()[0]) !== JSON.stringify(row)) {
    throw new Error('No se pudo verificar el registro de conciliación.');
  }
}

function commitMarketsMetadataAudit_(ss, properties, key, state, day) {
  writeMarketsMetadataAudit_(ss, state.pendingAudit);
  delete state.pendingAudit;
  state.complete = state.done >= state.total;
  if (state.complete) state.completedDay = day;
  properties.setProperty(key, JSON.stringify(state));
}

function advanceMarketsReviewMetadata_(platform, now, manual = false) {
  const android = platform === 'Android';
  const properties = PropertiesService.getScriptProperties();
  const key = android ? MARKETS_PLAY_METADATA_REFRESH : MARKETS_IOS_METADATA_REFRESH;
  const day = Utilities.formatDate(now, MARKETS_CONFIG.timeZone, 'yyyy-MM-dd');
  if (android && Number(properties.getProperty('MARKETS_PLAY_REVIEW_PAUSE')) > now.getTime()) return null;
  // A completed daily job must be a cheap no-op, including on idle supervisor turns.
  const initial = safeJsonParse_(properties.getProperty(key) || 'null');
  if (!manual && initial?.auditVersion === MARKETS_METADATA_AUDIT_VERSION && initial.complete && initial.completedDay === day) return false;
  const lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return null;
  try {
    const previous = safeJsonParse_(properties.getProperty(key) || 'null');
    if (!manual && previous?.auditVersion === MARKETS_METADATA_AUDIT_VERSION && previous.complete && previous.completedDay === day) return false;
    const ss = openMarketsSpreadsheet_();
    // Replay the durable journal before reading another store, even across a day or catalog change.
    if (previous?.pendingAudit) {
      commitMarketsMetadataAudit_(ss, properties, key, previous, day);
      return true;
    }
    const sheet = marketsReviewSheet_(ss);
    if (marketsReviewWidth_(sheet) !== MARKETS_REVIEW_METADATA_COLUMN) throw new Error('Falta la columna store_metadata.');
    const listings = marketsReviewRecoveryListings_(ss).filter(app => app.platform === platform)
      .sort((a, b) => ((android ? a.packageName : a.appId) + '|' + a.countryCode).localeCompare((android ? b.packageName : b.appId) + '|' + b.countryCode));
    const windowPages = Number(properties.getProperty(android ? 'MARKETS_PLAY_METADATA_WINDOW_PAGES' : 'MARKETS_IOS_METADATA_WINDOW_PAGES')) || 3;
    const limit = Math.max(1, Math.min(10, Math.floor(windowPages)));
    const signature = marketsReviewDigest_([limit, listings.map(app => [android ? app.packageName : app.appId, app.countryCode, app.appKey])]);
    const state = previous && !previous.complete && previous.auditVersion === MARKETS_METADATA_AUDIT_VERSION && previous.signature === signature
      ? previous : { auditVersion: MARKETS_METADATA_AUDIT_VERSION, signature, day, listing: 0, page: 0, token: '', pages: 0, done: 0, updated: 0, audit: newMarketsMetadataAudit_() };
    if (!state.runId) state.runId = Utilities.getUuid();
    state.total = listings.length;
    state.windowPages = limit;
    state.audit = { ...newMarketsMetadataAudit_(), ...state.audit };
    const progressBefore = JSON.stringify([state.listing, state.page, state.pages]);
    state.lastAttemptAt = new Date().toISOString();
    if (state.listing >= listings.length) {
      state.done = state.total;
      state.complete = true;
      state.completedDay = day;
      state.updatedAt = new Date().toISOString();
      state.lastProgressAt = state.updatedAt;
      delete state.runningUntil;
      properties.setProperty(key, JSON.stringify(state));
      return true;
    }
    const listing = listings[state.listing];
    state.runningUntil = Date.now() + 7 * 60 * 1000;
    properties.setProperty(key, JSON.stringify(state));
    let readingFeed = true;
    try {
      // Same pages as the old Android refresh; up to three in one turn, with
      // a single key-column read and hydration for their combined observations.
      // iOS uses the same default window, configurable up to ten RSS pages.
      let page = state.page || 0, token = state.token || '', pages = 0, finished = false;
      const visited = new Set(), observations = [], diagnostic = newMarketsMetadataAudit_();
      const deadline = Date.now() + 90000;
      while (pages < 3 && page < limit && !finished && (pages === 0 || Date.now() < deadline)) {
        const result = android ? fetchPlayReviewPage_(listing, token) : fetchMarketsIosReviewPage_(listing, page + 1);
        observations.push(...result.rows.map(review => android ? marketsAndroidMetadataObservation_(listing, review) : marketsIosMetadataObservation_(review)));
        diagnostic.rejected += result.rejected || 0;
        diagnostic.emptyPages += Number(result.rows.length === 0);
        diagnostic.paginationWarnings += Number(Boolean(result.paginationWarning));
        pages++;
        page++;
        const more = android ? Boolean(result.next) : result.more;
        visited.add(token);
        const repeated = android && more && visited.has(result.next);
        if (repeated) diagnostic.paginationWarnings++;
        if (page >= limit && more && !repeated) diagnostic.limitedListings++;
        finished = !more || repeated || Boolean(result.paginationWarning) || page >= limit;
        token = android && !finished ? result.next : '';
      }
      if (!pages) throw new Error('Cursor de auditoría fuera de la ventana configurada.');
      readingFeed = false;
      const batch = refreshMarketsReviewMetadataBatch_(sheet, properties, listing, observations);
      for (const field of MARKETS_METADATA_AUDIT_FIELDS) {
        diagnostic[field] += batch.audit[field];
        state.audit[field] += diagnostic[field];
      }
      state.updated += batch.updated;
      // Bounded per-storefront diagnostics; counts are batch observations, not
      // a census of the entire store. No review identifiers are persisted here.
      const scope = state.currentStorefront || { appKey: listing.appKey, country: listing.countryCode, checked: 0, matched: 0, storefrontMatched: 0, missing: 0, missingStorefront: 0, duplicates: 0, conflicts: 0, rejected: 0, paginationWarnings: 0, limitedListings: 0 };
      for (const field of Object.keys(scope)) if (typeof scope[field] === 'number') scope[field] += diagnostic[field] || 0;
      state.currentStorefront = scope;
      if (finished) {
        state.lastStorefront = { ...scope, checkedAt: new Date().toISOString(), completeWindow: !scope.limitedListings && !scope.paginationWarnings && !scope.rejected };
        delete state.currentStorefront;
      }
      state.pendingAudit = marketsMetadataAuditRow_(state, platform, listing, diagnostic, {
        status: 'CHECKED', fromPage: page - pages + 1, toPage: page, updated: batch.updated,
        affectedMonths: batch.affectedMonths,
        windowStatus: finished ? (state.lastStorefront.completeWindow ? 'END_OF_FEED' : 'PARTIAL_WINDOW') : 'CONTINUATION'
      });
      state.pages += pages;
      state.page = finished ? 0 : page;
      state.token = finished ? '' : token;
      delete state.listingFailures;
      if (finished) state.listing++;
      // Keep aggregate metrics and the latest affected listing, not personal
      // data or unbounded arrays of review IDs, in Script Properties/logs.
      if (marketsMetadataAuditHasFindings_(diagnostic)) state.lastFinding = {
        appKey: listing.appKey, country: listing.countryCode, checkedAt: new Date().toISOString(),
        firstAffectedMonth: batch.affectedMonths[0] || '', lastAffectedMonth: batch.affectedMonths.at(-1) || '',
        ...Object.fromEntries(MARKETS_METADATA_AUDIT_FIELDS.filter(field => diagnostic[field] > 0).map(field => [field, diagnostic[field]]))
      };
      console.log(JSON.stringify({ event: 'review-metadata-audit', platform, appKey: listing.appKey, country: listing.countryCode,
        fromPage: page - pages + 1, toPage: page, updated: batch.updated, affectedMonths: batch.affectedMonths, ...diagnostic }));
    } catch (error) {
      const limited = error.rateLimited || /HTTP (429|503)$/.test(error.message);
      if (android && limited) properties.setProperty('MARKETS_PLAY_REVIEW_PAUSE', String(Date.now() + 60 * 60 * 1000));
      if (android && state.token && /HTTP (400|404)$/.test(error.message)) {
        // Retry the listing from its first page, without touching normal cursors.
        state.page = 0;
        state.token = '';
        state.audit.paginationWarnings++;
      }
      // A broken/unavailable public listing must not block all other markets.
      // Provider throttling and Sheet errors are not listing-specific failures.
      if (!readingFeed || limited) throw error;
      state.listingFailures = (state.listingFailures || 0) + 1;
      if (state.listingFailures < 3) throw error;
      state.audit.failedListings++;
      delete state.currentStorefront;
      state.lastFinding = { appKey: listing.appKey, country: listing.countryCode, checkedAt: new Date().toISOString(), failedListings: 1 };
      state.pendingAudit = marketsMetadataAuditRow_(state, platform, listing, { failedListings: 1 }, {
        status: 'LISTING_FAILED', fromPage: (state.page || 0) + 1, windowStatus: 'UNAVAILABLE'
      });
      console.warn('review-metadata-audit: ' + JSON.stringify({ platform, appKey: listing.appKey, country: listing.countryCode, failedListings: 1 }));
      state.listing++;
      state.page = 0;
      state.token = '';
      delete state.listingFailures;
    } finally {
      delete state.runningUntil;
      state.done = state.listing;
      // Save the next cursor and pending row together. Completion is not reported until the row is durable.
      state.complete = !state.pendingAudit && state.done >= state.total;
      if (state.complete) state.completedDay = day;
      state.updatedAt = new Date().toISOString();
      if (JSON.stringify([state.listing, state.page, state.pages]) !== progressBefore) state.lastProgressAt = state.updatedAt;
      properties.setProperty(key, JSON.stringify(state));
      if (state.pendingAudit) commitMarketsMetadataAudit_(ss, properties, key, state, day);
    }
    return true;
  } finally {
    lock.releaseLock();
  }
}

function refreshMarketsReviewMetadataBatch_(sheet, properties, listing, observations) {
  const audit = newMarketsMetadataAudit_();
  const byKey = new Map();
  for (const review of observations) {
    const previous = byKey.get(review.key);
    // The same review can move between pages. Count each key once per batch.
    if (!previous || Date.parse(review.date) >= Date.parse(previous.date)) byKey.set(review.key, review);
  }
  audit.checked = byKey.size;
  if (!byKey.size) return { updated: 0, audit, affectedMonths: [] };
  const affected = new Set();
  const markFinding = key => {
    const month = String(byKey.get(key)?.date || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(month)) affected.add(month);
  };
  const affectedMonths = () => [...affected].sort();
  const last = sheet.getLastRow();
  const candidates = last < 2 ? [] : sheet.getRange(2, 1, last - 1, 1).getValues().flatMap(([key], offset) =>
    byKey.has(key) ? [{ row: [key], rowNumber: offset + 2 }] : []);
  const counts = new Map();
  for (const candidate of candidates) counts.set(candidate.row[0], (counts.get(candidate.row[0]) || 0) + 1);
  audit.matched = counts.size;
  audit.missing = audit.checked - audit.matched;
  audit.duplicates = [...counts.values()].filter(count => count > 1).length;
  for (const key of byKey.keys()) if (counts.get(key) !== 1) markFinding(key);
  const unique = candidates.filter(candidate => counts.get(candidate.row[0]) === 1);
  if (!hydrateMarketsReviewPage_(sheet, MARKETS_REVIEW_METADATA_COLUMN, unique)) throw new Error('Las reseñas cambiaron durante la lectura.');
  const edits = [];
  let replyChanged = false;
  for (const { row, rowNumber } of unique) {
    const review = byKey.get(row[0]), android = listing.platform === 'Android';
    const identity = row[3] === listing.platform && String(row[4]) === String(android ? listing.packageName : listing.appId) &&
      String(row[5]) === String(review.id) && (android || (row[2] === listing.countryCode && row[1] === listing.appKey));
    if (!identity) { audit.conflicts++; markFinding(row[0]); continue; }
    if (android && listing.countryCode && !String(row[2]).split(',').includes(listing.countryCode)) { audit.missingStorefront++; markFinding(row[0]); }
    else audit.storefrontMatched++;
    const sourceDate = Date.parse(review.date), storedDate = row[6] instanceof Date ? row[6].getTime() : Date.parse(row[6]);
    if (Number.isFinite(sourceDate)) {
      if (!Number.isFinite(storedDate) || sourceDate > storedDate) { audit.outdated++; markFinding(row[0]); }
      else if (sourceDate === storedDate && ((review.rating != null && Number(row[7]) !== review.rating) ||
          (review.original != null && String(row[10]) !== review.original) || (review.title != null && String(row[9]) !== review.title))) { audit.conflicts++; markFinding(row[0]); }
    }
    let previous = {};
    if (row[15] !== '' && row[15] != null) {
      try {
        previous = JSON.parse(row[15]);
        if (!previous || typeof previous !== 'object' || Array.isArray(previous)) throw new Error('Invalid metadata');
      } catch (error) { audit.invalidMetadata++; markFinding(row[0]); continue; }
    }
    const merged = mergeMarketsReviewMetadata_(previous, review.metadata || {});
    if (!merged || merged === row[15]) continue;
    replyChanged = replyChanged || parseMarketsReviewMetadata_(merged).reply !== previous.reply;
    edits.push([rowNumber, merged]);
  }
  if (!edits.length) return { updated: 0, audit, affectedMonths: affectedMonths() };
  // Same metadata-only invalidation as before; no source generation invalidation or
  // ingestion/index cursor changes. Even a partially failed write is fenced.
  advanceMarketsReviewGeneration_(properties);
  if (replyChanged && listing.platform === 'Android') properties.setProperty('MARKETS_ANDROID_GEO_SOURCE_REVISION', Utilities.getUuid());
  try {
    for (let start = 0; start < edits.length;) {
      let end = start + 1;
      while (end < edits.length && edits[end][0] === edits[end - 1][0] + 1) end++;
      sheet.getRange(edits[start][0], MARKETS_REVIEW_METADATA_COLUMN, end - start, 1)
        .setValues(edits.slice(start, end).map(([, metadata]) => [marketsReviewLiteral_(metadata)]));
      start = end;
    }
    SpreadsheetApp.flush();
  } finally {
    advanceMarketsReviewGeneration_(properties);
  }
  return { updated: edits.length, audit, affectedMonths: affectedMonths() };
}

function marketsReviewLiteral_(value) {
  return typeof value === 'string' && /^[=+\-@']/.test(value) ? "'" + value : value;
}

function collectMarketsReviews_(limit = Infinity) {
  // User lock keeps ingestion and translation mutually exclusive for the trigger owner.
  const lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return { deferred: true };
  try {
    const ss = openMarketsSpreadsheet_(), sheet = marketsReviewSheet_(ss);
    const width = marketsReviewWidth_(sheet);
    const apps = marketsIosReviewListings_(readAppCatalog_(ss));
    const lastRow = sheet.getLastRow();
    const stored = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, width).getValues() : [];
    const known = new Map(stored.map((row, index) => [row[0], {
      index: index + 2, row
    }]));
    const properties = PropertiesService.getScriptProperties(), cursorKey = 'MARKETS_REVIEWS_CURSOR';
    const [cursor, cursorPage] = JSON.parse(properties.getProperty(cursorKey) || '["",1]');
    const start = Math.max(0, apps.findIndex(app => app.appKey === cursor));
    const deadline = Date.now() + 240000;
    let added = 0, updated = 0, failures = 0, processed = 0;
    const retryPrefix = 'MARKETS_IOS_REVIEW_RETRY|';
    const scheduled = new Map(apps.map(app => [app.appKey,
      JSON.parse(properties.getProperty(retryPrefix + app.appKey) || 'null')]));
    const priority = cursorPage === 1 && limit > 0 ? apps.filter(app => {
      const retry = scheduled.get(app.appKey);
      return app !== apps[start] && retry?.page > 1 && retry.after <= Date.now();
    }).sort((a, b) => scheduled.get(a.appKey).after - scheduled.get(b.appKey).after)[0] : null;
    let priorityPending = Boolean(priority);
    while (processed < Math.min(apps.length, limit) && Date.now() < deadline) {
      const bonus = priorityPending;
      priorityPending = false;
      const app = bonus ? priority : apps[(start + processed) % apps.length];
      const retryKey = retryPrefix + app.appKey;
      const retry = scheduled.get(app.appKey);
      let page = retry?.page || (app.appKey === cursor ? cursorPage : 1);
      try {
        for (; page <= 10 && !(retry?.after > Date.now()); page++) {
          if (Date.now() >= deadline) {
            if (bonus) break;
            if (retry) properties.setProperty(retryKey, JSON.stringify({ ...retry, page }));
            properties.setProperty(cursorKey, JSON.stringify([app.appKey, page]));
            const summary = { added, updated, failures, processed, eligible: apps.length, deferred: true };
            console.log(JSON.stringify(summary));
            return summary;
          }
          const result = fetchMarketsIosReviewPage_(app, page);
          const summary = { added: 0, updated: 0 };
          storeMarketsIosReviews_(sheet, properties, known, result.rows, summary, width);
          added += summary.added;
          updated += summary.updated;
          if (bonus) {
            const next = result.more && page < 10 ? { ...retry, page: page + 1 } : null;
            if (next) properties.setProperty(retryKey, JSON.stringify(next));
            else properties.deleteProperty(retryKey);
            // Regular rotation will count the listing on its own turn.
            scheduled.set(app.appKey, next || { after: Infinity });
            break;
          }
          if (!result.more) break;
        }
        if (!bonus && retry && !(retry.after > Date.now())) properties.deleteProperty(retryKey);
      } catch (error) {
        const attempts = Math.min((retry?.attempts || 0) + 1, 6);
        const next = { page, attempts, after: Date.now() + 60000 * 2 ** attempts };
        properties.setProperty(retryKey, JSON.stringify(next));
        scheduled.set(app.appKey, next);
        failures++;
        console.warn(app.appKey + ': ' + error.message);
      }
      if (bonus) continue;
      processed++;
      properties.setProperty(cursorKey, JSON.stringify([apps[(start + processed) % apps.length].appKey, 1]));
    }
    const summary = { added, updated, failures, processed, eligible: apps.length };
    console.log(JSON.stringify(summary));
    return summary;
  } finally {
    lock.releaseLock();
  }
}

function marketsIosReviewListings_(catalog) {
  const listings = new Map();
  catalog.filter(app => app.platform === 'iOS' && /^[A-Z]{2}$/.test(app.countryCode) &&
    /^\d+$/.test(app.appId)).forEach(app => {
    const listing = app.countryCode + '|' + app.appId;
    if (!listings.has(listing)) listings.set(listing, []);
    listings.get(listing).push(app);
  });
  const ambiguous = [...listings.values()].filter(group => group.length > 1).length;
  if (ambiguous) console.warn('Escaparates iOS ambiguos excluidos: ' + ambiguous);
  return [...listings.values()].filter(group => group.length === 1).map(group => group[0])
    .sort((a, b) => a.appKey.localeCompare(b.appKey));
}

function fetchMarketsIosReviewPage_(app, page) {
  const response = UrlFetchApp.fetch(marketsReviewFeedUrl_(app, page), {
    muteHttpExceptions: true, followRedirects: false
  });
  if (response.getResponseCode() !== 200) throw new Error('HTTP ' + response.getResponseCode());
  return parseMarketsReviewFeed_(app, page, response.getContentText());
}

function storeMarketsIosReviews_(sheet, properties, known, reviews, summary, width) {
  const previousUpdates = summary.updated;
  const pending = new Map();
  const captured = new Date().toISOString();
  for (const row of reviews) {
    row[14] = captured;
    const previous = known.get(row[0]);
    if (!previous) {
      if (!pending.has(row[0]) || Date.parse(row[6]) > Date.parse(pending.get(row[0])[6])) {
        pending.set(row[0], row.slice(0, width));
      }
      continue;
    }
    const newer = Date.parse(row[6]) > Date.parse(previous.row[6]);
    const textChanged = newer && row[10] !== previous.row[10];
    const merged = width === MARKETS_REVIEW_METADATA_COLUMN ? mergeMarketsReviewMetadata_(
      marketsReviewMetadata_(previous.row), marketsReviewMetadata_(row)) : '';
    if (!newer && (!merged || merged === previous.row[15])) continue;
    const updatedRow = newer ? row.slice(0, width) : previous.row.slice();
    if (newer && !textChanged) updatedRow.splice(11, 3, ...previous.row.slice(11, 14));
    updatedRow[14] = captured;
    if (width === MARKETS_REVIEW_METADATA_COLUMN) updatedRow[15] = merged;
    if (newer && (textChanged || row[9] !== previous.row[9]) && typeof invalidateMarketsReviewIndexFrom_ === 'function') {
      invalidateMarketsReviewIndexFrom_(properties, previous.index);
    }
    const update = updatedRow.slice(6);
    sheet.getRange(previous.index, 7, 1, update.length).setValues([update.map(marketsReviewLiteral_)]);
    known.set(row[0], { index: previous.index, row: updatedRow });
    summary.updated++;
  }
  if (pending.size) {
    const nextRow = sheet.getLastRow() + 1;
    const rows = [...pending.values()];
    ensureSheetCapacity_(sheet, nextRow + rows.length - 1, width);
    sheet.getRange(nextRow, 1, rows.length, width)
      .setValues(rows.map(row => row.map(marketsReviewLiteral_)));
    rows.forEach((row, i) => known.set(row[0], { index: nextRow + i, row }));
    summary.added += rows.length;
  }
  if (pending.size || summary.updated > previousUpdates) {
    SpreadsheetApp.flush();
    advanceMarketsReviewGeneration_(properties, true);
  }
}

/** Auditoría de sólo lectura: devuelve recuentos, nunca textos ni autores. */
function auditMarketsReviewTranslations() {
  const { ss } = requireMarketsReviewOwner_();
  const lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return { deferred: true };
  try {
    const sheet = marketsReviewSheet_(ss), height = sheet.getLastRow() - 1;
    const rows = height > 0 ? sheet.getRange(2, 2, height, 13).getValues() : [];
    const groups = new Map(), totals = new Map();
    const increment = (map, scope, original, values) => {
      const key = JSON.stringify(scope);
      if (!map.has(key)) map.set(key, { scope, total: 0, emptyOriginal: 0, pending: 0, missing: [0,0,0], identical: [0,0,0] });
      const group = map.get(key);
      group.total++;
      group.emptyOriginal += Number(!original);
      group.pending += Number(Boolean(original) && values.some(value => !value));
      values.forEach((value, i) => { group.missing[i] += Number(!value); group.identical[i] += Number(Boolean(original) && value === original); });
    };
    for (const row of rows) {
      const [app, markets, platform, , , date, , , , original, ...values] = row;
      const turkey = String(markets).split(',').includes('TR');
      increment(totals, [turkey ? 'TR' : 'otros', platform], original, values);
      if (turkey) increment(groups, ['TR', platform, marketsReviewRecoveryMonth_(date), app], original, values);
    }
    const summary = [...totals.values()];
    const result = { checked: rows.length, pending: summary.reduce((sum, group) => sum + group.pending, 0),
      languages: ['es', 'en', 'tr'], totals: summary, groups: [...groups.values()] };
    console.log(JSON.stringify({ checked: result.checked, pending: result.pending, languages: result.languages, totals: summary }));
    return result;
  } finally {
    lock.releaseLock();
  }
}

function repairMarketsReviewTranslations() {
  const result = processMarketsReviewTranslations_(true);
  console.log(JSON.stringify(result));
  return result;
}

function translateMarketsReviews_() {
  return processMarketsReviewTranslations_(false);
}

const MARKETS_TRANSLATION_QUOTA_RETRY_KEY = 'MARKETS_TRANSLATION_QUOTA_RETRY_AT';
const MARKETS_TRANSLATION_QUOTA_RETRY_MS = 60 * 60 * 1000;

function processMarketsReviewTranslations_(historical) {
  const ss = historical ? requireMarketsReviewOwner_().ss : openMarketsSpreadsheet_();
  const lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return { deferred: true };
  try {
    const properties = PropertiesService.getScriptProperties();
    const retryAt = Number(properties.getProperty(MARKETS_TRANSLATION_QUOTA_RETRY_KEY)) || 0;
    if (retryAt > Date.now()) return { quotaLimited: true, retryAt };
    const sheet = marketsReviewSheet_(ss), eligible = Math.max(0, sheet.getLastRow() - 1);
    // La fecha de la reseña (no su posición) define la prioridad, incluso tras una recuperación histórica.
    const metadataEnabled = typeof sheet.getLastColumn === 'function' && marketsReviewWidth_(sheet) === MARKETS_REVIEW_METADATA_COLUMN;
    const rows = eligible ? sheet.getRange(2, 7, eligible, metadataEnabled ? 10 : 8).getValues() : [];
    const queue = [];
    rows.forEach(([date, , , , original, es, en, tr, , rawMetadata], offset) => {
      const index = offset + 2, time = Date.parse(date) || 0;
      const values = [es, en, tr];
      if (original && values.some(value => !value)) queue.push({ index, time, original, values });
      if (!metadataEnabled || !rawMetadata) return;
      const metadata = parseMarketsReviewMetadata_(rawMetadata);
      const replyValues = ['es', 'en', 'tr'].map(lang => metadata.replyTranslations?.[lang] || '');
      if (metadata.reply && replyValues.some(value => !value)) {
        queue.push({ index, time: Date.parse(metadata.replyDate) || time, original: metadata.reply,
          values: replyValues, metadata });
      }
    });
    queue.sort((a, b) => b.time - a.time || b.index - a.index);
    const deadline = Date.now() + 235000;
    const languages = ['es', 'en', 'tr'];
    let translated = 0, translatedReplies = 0, failed = 0, pending = queue.length, nextRetry = 0;
    const replyTotal = queue.filter(item => item.metadata).length;
    const workTotal = eligible + replyTotal;
    let replyPending = replyTotal;
    const translatedText = new Map();
    try {
      for (const {index, original, values, metadata} of queue.slice(0, 100)) {
        if (Date.now() >= deadline) break;
        const result = values.slice();
        for (let i = 0; i < languages.length; i++) {
          if (result[i]) continue;
          try {
            const key = JSON.stringify([original, languages[i]]);
            result[i] = translatedText.get(key) || LanguageApp.translate(String(original), '', languages[i]) || '';
            if (result[i]) translatedText.set(key, result[i]);
          } catch (error) {
            // LanguageApp no ofrece una consulta de saldo: la siguiente llamada actúa como sonda.
            if (/quota|cuota|too many times|limit exceeded/i.test(errorToString_(error))) {
              nextRetry = Date.now() + MARKETS_TRANSLATION_QUOTA_RETRY_MS;
              properties.setProperty(MARKETS_TRANSLATION_QUOTA_RETRY_KEY, String(nextRetry));
              break;
            }
          }
        }
        if (result.some((value,i) => value !== values[i])) {
          if (metadata) {
            metadata.replyTranslations = Object.fromEntries(languages.map((lang, i) => [lang, result[i]]));
            sheet.getRange(index, MARKETS_REVIEW_METADATA_COLUMN, 1, 1).setValues([[JSON.stringify(metadata)]]);
            translatedReplies++;
          } else {
            sheet.getRange(index, 12, 1, 3).setValues([result.map(marketsReviewLiteral_)]);
            translated++;
          }
        }
        if (result.every(Boolean)) {
          pending--;
          if (metadata) replyPending--;
        }
        else if (!nextRetry) failed++;
        if (nextRetry) break;
      }
    } finally {
      if (translated || translatedReplies) {
        SpreadsheetApp.flush();
        advanceMarketsReviewGeneration_(properties);
      }
    }
    if (failed) console.warn('Filas de traducción pendientes de reintento: ' + failed);
    return { translated, translatedReplies, replyPending, checked: workTotal - pending, eligible: workTotal, failed, pending,
      quotaLimited: Boolean(nextRetry), retryAt: nextRetry, complete: pending === 0 };
  } finally {
    lock.releaseLock();
  }
}

const MARKETS_DEFAULT_REVIEW_SEGMENTS = [
  { id: 'DETRACTOR', label: 'Detractores', stars: [1, 2, 3] },
  { id: 'NEUTRAL', label: 'Neutros', stars: [4] },
  { id: 'PROMOTER', label: 'Promotores', stars: [5] }
];

function getMarketsReviewSegments() {
  currentMarketsUserEmail_();
  return MARKETS_DEFAULT_REVIEW_SEGMENTS;
}

function readMarketsReviewsForWeb_(filters) {
  currentMarketsUserEmail_();
  return queryMarketsReviews_(openMarketsSpreadsheet_(), filters).slice(0, 100);
}

const MARKETS_REVIEW_CLASSIFIER_SCHEMA = 13;

function marketsReviewClassification_(ss) {
  const taxonomy = ss.getSheetByName('FUNCTIONAL_CATALOG');
  const entries = taxonomy && taxonomy.getLastRow() > 1
    ? taxonomy.getRange(2, 1, taxonomy.getLastRow() - 1, 4).getDisplayValues() : [];
  const knownBlocks = new Set(entries.filter(([id, label]) => /^\d{2}\./.test(id) && label).map(([id]) => id.slice(0, 2)));
  const active = typeof PropertiesService === 'object' && marketsFunctionalEngine_(PropertiesService.getScriptProperties());
  if (active?.engine === 'EDCCatalogClassifier') {
    for (const [, , blockId] of marketsFunctionalLabelRows_(ss, active.pins)) knownBlocks.add(blockId);
    return { library: active, knownBlocks,
      version: marketsReviewDigest_([MARKETS_REVIEW_CLASSIFIER_SCHEMA, MARKETS_REVIEW_AUDIENCE_VERSION, active.pins]) };
  }
  const aliases = marketsBusinessAliases_(ss);
  const translations = ['en', 'tr'].map(language => marketsFunctionalTranslations_(ss, language));
  for (const [id, , name] of entries) {
    const localized = translations.map(names => names.get(name)).filter(Boolean);
    if (localized.length) aliases[id] = [...(aliases[id] || []), ...localized];
  }
  return { rules: compileReviewRules_(entries, aliases), knownBlocks,
    version: typeof Utilities === 'object' && Utilities.computeDigest ?
      marketsReviewDigest_([MARKETS_REVIEW_CLASSIFIER_SCHEMA, MARKETS_REVIEW_AUDIENCE_VERSION, entries, aliases]) : '' };
}

function marketsReviewBlocks_(ids, knownBlocks) {
  return [...new Set(ids.map(id => id.slice(0, 2)).filter(id => !knownBlocks || knownBlocks.has(id)))];
}

function queryMarketsReviews_(ss, filters, window, includeTranslations = false, apps = readAppCatalog_(ss), paging = null) {
  filters = filters || {};
  const segment = MARKETS_DEFAULT_REVIEW_SEGMENTS.find(group => group.id === filters.segment);
  if (filters.segment && !segment) throw new Error('Segmento de comentarios desconocido.');
  const catalog = new Map(apps.map(app => [app.appKey, app]));
  // Private projection for the compact monthly review distribution. Keep every
  // listing of the selected store identity: filtering the listings themselves
  // would change the attribution of shared Android/iOS reviews.
  const voiceEntity = filters.voiceMixOnly ? filters.voiceEntity : '';
  const voiceStores = voiceEntity ? new Set(apps.filter(app =>
    (app.isBbva ? 'BBVA Empresas' : app.appName) === voiceEntity).map(app =>
    JSON.stringify([app.platform, String(app.platform === 'Android' ? app.packageName : app.appId)]))) : null;
  const voiceStoreMatches = row => !voiceStores || String(row[4]) === voiceEntity ||
    voiceStores.has(JSON.stringify([row[3], String(row[4])]));
  const sheet = ss.getSheetByName('MARKET_REVIEWS');
  const lastRow = sheet?.getLastRow() || 0;
  if (lastRow < 2) return paging ? paginateMarketsReviews_([], paging, window) : [];
  marketsReviewSheet_(ss);
  const topic = /^(?:\d{2})(?:\.(?:\d{2}|xx))?$/.test(filters.topic) ? filters.topic : "";
  const classification = filters.deferFunctional ? null : filters.classificationOverride || (((window && !filters.deferBlocks) || filters.includeTopics || filters.audience || topic)
    ? marketsReviewClassification_(ss) : null);
  const rules = classification?.rules;
  const audienceRules = filters.includeAudience || filters.audience
    ? (filters.audienceCatalog || marketsAudienceCatalog_(ss)) : null;
  const audienceVersion = classification && marketsAudienceIndexVersion_(classification.version, audienceRules?.revision);
  const knownBlocks = window ? classification?.knownBlocks : null;
  const languageColumn = { es: 11, en: 12, tr: 13 }[filters.language] || 11;
  const androidListings = new Map(apps.filter(app => app.platform === 'Android')
    .map(app => [app.packageName + '|' + app.countryCode, app]));
  const iosListings = new Map();
  for (const app of apps.filter(item => item.platform === 'iOS')) {
    const key = app.appId + '|' + app.countryCode;
    iosListings.set(key, iosListings.has(key) ? null : app);
  }
  const readStarted = Date.now();
  const budget = () => {
    if (filters.deadline && Date.now() >= filters.deadline) throw Object.assign(
      new Error('La consulta requiere una vista publicada. Reintenta en unos minutos.'), { code: 'REVIEW_READ_BUDGET' });
  };
  budget();
  const width = marketsReviewWidth_(sheet);
  const voiceCellBudget = filters.voiceMixOnly ? 4000000 : undefined;
  const rangeOptions = filters.deadline ? { maxRanges: 12, beforeRead: budget, timing: filters.timing,
    ...(voiceCellBudget ? { maxCells: voiceCellBudget } : {}) } : undefined;
  const indexOnly = !filters.fullRead && !paging?.fullRead;
  const search = normalizeReviewEvidence_(String(filters.search || "").slice(0, 200));
  const approvedGeo = filters.inferGeography !== 'NO' && typeof readMarketsAndroidGeography_ === 'function'
    ? readMarketsAndroidGeography_(ss) : new Map();
  const filterText = Boolean(search || filters.audience || filters.topic);
  // Primero resolver identidad, fecha, aplicación y país con columnas estrechas.
  // Sólo las candidatas de una consulta territorial necesitan título y texto.
  const scopedEvidence = indexOnly && filterText && filters.country !== 'ALL';
  const indexWidth = MARKETS_REVIEW_HEADERS.indexOf(filterText && !scopedEvidence ? 'original' : 'rating') + 1;
  const indexCells = (lastRow - 1) * (indexOnly ? indexWidth : width);
  if (voiceCellBudget && indexCells > voiceCellBudget) throw Object.assign(
    new Error('La distribución requiere una vista publicada.'), { code: 'REVIEW_READ_BUDGET' });
  const stored = sheet.getRange(2, 1, lastRow - 1, indexOnly ? indexWidth : width).getValues();
  if (filters.timing) { filters.timing.readCells = (lastRow - 1) * (indexOnly ? indexWidth : width); filters.timing.rangeReads = 1; }
  if (indexOnly && filters.sort === 'HELPFUL' && width > 15) {
    const metadata = sheet.getRange(2, 16, lastRow - 1, 1).getValues();
    stored.forEach((row, index) => { row[15] = metadata[index][0]; });
    if (filters.timing) { filters.timing.readCells += lastRow - 1; filters.timing.rangeReads++; }
  }
  let readMs = Date.now() - readStarted;
  const byPackage = new Map();
  for (const app of androidListings.values()) {
    if (!byPackage.has(app.packageName)) byPackage.set(app.packageName, []);
    byPackage.get(app.packageName).push(app);
  }
  const derived = Boolean(classification?.version) && (filters.migrationIndex ? marketsFunctionalIndexSheet_(ss, filters.migrationIndex)
    : typeof marketsReviewIndexSheet_ === 'function' && marketsReviewIndexSheet_(ss));
  const derivedCount = derived ? Math.max(0, Math.min(stored.length, derived.getLastRow() - 1)) : 0;
  // Leer el índice después de reducir las candidatas por ámbito.
  const derivedRows = new Map();
  let classified = 0, classificationMs = 0;
  const started = Date.now();
  const identities = new Map();
  for (const [offset, row] of stored.entries()) {
    if (!row[0]) continue;
    if (filters.voiceMixOnly && offset % 512 === 0) budget();
    // Every duplicate with a store/review identity has the same store. Do not
    // prune rows without that identity before the ordinary key deduplication.
    if (row[4] && row[5] && !voiceStoreMatches(row)) continue;
    const identity = row[4] && row[5] ? JSON.stringify([row[3], row[4], row[5]]) : String(row[0]);
    const previous = identities.get(identity);
    if (!previous) {
      identities.set(identity, { row, rowNumber: offset + 2, markets: String(row[2]), key: row[0], matches: row[0] === filters.reviewKey });
    } else {
      previous.markets += ',' + row[2];
      previous.matches = previous.matches || row[0] === filters.reviewKey;
      if (String(row[0]) < String(previous.key)) previous.key = row[0];
      if (Date.parse(row[6]) > Date.parse(previous.row[6])) {
        previous.row = row;
        previous.rowNumber = offset + 2;
      }
    }
  }
  const localDate = typeof Intl === 'object' && new Intl.DateTimeFormat('sv-SE', {
    timeZone: MARKETS_CONFIG.timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const dateOf = row => row[6] instanceof Date
    ? (Number.isFinite(row[6].getTime()) ? (localDate ? localDate.format(row[6]) : webDateKey_(row[6])) : '')
    : String(row[6]).slice(0, 10);
  const eligibleIdentities = [...identities.values()].filter(({ row, matches }, i) => {
    if (i % 512 === 0) budget();
    if (filters.reviewKey && !matches) return false;
    if (!voiceStoreMatches(row)) return false;
    if (filters.platform !== 'ALL' && row[3] !== filters.platform) return false;
    if (!Number.isInteger(row[7]) || row[7] < 1 || row[7] > 5) return false;
    const date = dateOf(row);
    if (window && ((filters.start && date < filters.start) || (filters.end && date > filters.end) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < window.start || date > window.end)) return false;
    if (window && filters.rating !== undefined && filters.rating !== '' && row[7] !== Number(filters.rating)) return false;
    if (segment && !segment.stars.includes(row[7])) return false;
    if (filters.period && !date.startsWith(filters.period)) return false;
    if (filters.maxRating && row[7] > filters.maxRating) return false;
    return true;
  });
  const storefrontCodes = markets => [...new Set(markets.split(',').map(code => code.trim()).filter(code => /^[A-Z]{2}$/.test(code)))].sort();
  if (indexOnly && approvedGeo.size) {
    const geographicRows = eligibleIdentities.filter(({ row, markets }) => {
      const approval = approvedGeo.get(row[0]);
      if (row[3] !== 'Android' || !approval?.country ||
          (filters.country !== 'ALL' && filters.country !== 'UNKNOWN' && filters.country !== approval.country)) return false;
      const storefronts = storefrontCodes(markets);
      return storefronts.length !== 1 || !MARKETS_WEB.countryCodes.includes(storefronts[0]);
    });
    if (geographicRows.length) {
      const geoStarted = Date.now();
      if (!hydrateMarketsReviewPage_(sheet, width, geographicRows, rangeOptions)) {
        if (filters.deadline) throw marketsReviewPendingError_('Las reseñas cambiaron durante la consulta. Reintenta la selección.');
        return queryMarketsReviews_(ss, { ...filters, fullRead: true }, window, includeTranslations, apps, paging && { ...paging, fullRead: true });
      }
      readMs += Date.now() - geoStarted;
    }
  }
  budget();
  let candidates = eligibleIdentities
    .flatMap(({ row, rowNumber, markets, key }, i) => {
      if (i % 512 === 0) budget();
      const date = dateOf(row), android = row[3] === 'Android';
      const storefronts = storefrontCodes(markets);
      let country = storefronts.length === 1 && MARKETS_WEB.countryCodes.includes(storefronts[0]) ? storefronts[0] : 'UNKNOWN';
      let attributionMethod = country !== 'UNKNOWN' ? 'single_storefront' :
        storefronts.length > 1 ? 'multi_storefront_ambiguous' : 'no_evidence';
      const approval = country === 'UNKNOWN' && android && approvedGeo.get(row[0]);
      const eligible = approval && (byPackage.get(row[4]) || []).map(app => app.countryCode);
      if (approval && (filters.country === 'ALL' || filters.country === 'UNKNOWN' || filters.country === approval.country) && approval.packageName === row[4] && new Set(eligible).size > 1 &&
          eligible.includes(approval.country) && approval.digest === marketsAndroidGeographyDigest_(row, approval.automatic)) {
        const evidence = marketsAndroidGeographyApprovalEvidence_(row, eligible, approval);
        if (evidence?.status === 'VALIDAR' && evidence.candidate === approval.country) {
          country = approval.country;
          attributionMethod = approval.automatic ? 'review_evidence_inferred' : 'review_evidence_validated';
        }
      }
      if (filters.country !== 'ALL' && filters.country !== country) return [];
      if (voiceEntity && country === 'UNKNOWN') return [];
      const sharedListing = android && storefronts.length > 1;
      const direct = catalog.get(row[1]);
      const candidates = storefronts.map(code => (android ? androidListings : iosListings).get(row[4] + '|' + code)).filter(Boolean);
      if (!android && !storefronts.length && direct?.platform === 'iOS' && String(row[4]) === direct.appId) candidates.push(direct);
      if (android && !candidates.length) {
        if (direct?.platform === 'Android' && direct.packageName === row[4]) candidates.push(direct);
        else if (byPackage.get(row[4])?.length === 1) candidates.push(byPackage.get(row[4])[0]);
      }
      const apps = candidates.filter(app => !filters.app || (app.isBbva ? 'BBVA Empresas' : app.appName) === filters.app);
      if (!apps.length && (filters.app || candidates.length || !['Android', 'iOS'].includes(row[3]) || !row[4])) return [];
      if (voiceEntity && !marketsReviewEntities_(apps, row[4]).includes(voiceEntity)) return [];
      return [{ row, rowNumber, key, date, countries: [country], android, storefronts, attributionMethod, sharedListing, apps,
        ...(filters.sort === 'HELPFUL' ? { helpful: marketsReviewMetadata_(row).helpful } : {}) }];
    });
  if (filters.helpfulLimit) {
    const counts = new Map(), limit = Math.min(3, Math.max(1, filters.helpfulLimit));
    candidates = candidates.filter(row => row.helpful > 0).sort(compareMarketsHelpfulReviews_).filter(row => {
      const key = JSON.stringify([row.countries[0], row.row[3]]), count = counts.get(key) || 0;
      counts.set(key, count + 1); return count < limit;
    });
  }
  if (filters.panelLive && candidates.length > 20000) {
    throw Object.assign(new Error('La selección de reseñas requiere una vista publicada. Reduce el ámbito o reintenta.'), { code: 'REVIEW_READ_BUDGET' });
  }
  if (filters.interactive && !paging && !filters.panelLive && candidates.length > 250) {
    throw new Error('La selección de reseñas requiere una vista publicada. Reintenta cuando termine la actualización.');
  }
  if (indexOnly && candidates.length && ((!paging) || scopedEvidence)) {
    const evidenceWidth = paging || filters.blockSummaryOnly || filters.voiceMixOnly ? Math.min(width, 11) : width;
    const groups = filters.indicatorStart ? [
      [candidates.filter(candidate => candidate.date >= filters.indicatorStart), width],
      [filters.audience ? candidates.filter(candidate => candidate.date < filters.indicatorStart) : [], Math.min(width, 11)]
    ] : [[candidates, evidenceWidth]];
    const hydrateStarted = Date.now();
    for (const [group, columns] of groups) {
      budget();
      // HELPFUL reads metadata separately: assigning column 16 creates a sparse
      // row whose length does not prove that the intervening text was loaded.
      // Geo approvals may already have supplied the complete row.
      const missing = group.filter(candidate => candidate.row.length < columns ||
        (columns > indexWidth && !Object.hasOwn(candidate.row, indexWidth)));
      // The featured query has at most three candidates per country/platform.
      // Do not bridge large gaps in the sheet just to read those few records.
      const hydrateOptions = filters.sort === 'HELPFUL' && filters.helpfulLimit && !filters.deadline
        ? { maxRanges: missing.length, timing: filters.timing } : rangeOptions;
      if (missing.length && !hydrateMarketsReviewPage_(sheet, columns, missing, hydrateOptions)) {
        if (filters.deadline) throw marketsReviewPendingError_('Las reseñas cambiaron durante la consulta. Reintenta la selección.');
        return queryMarketsReviews_(ss, { ...filters, fullRead: true }, window, includeTranslations, apps,
          paging && { ...paging, fullRead: true });
      }
    }
    readMs += Date.now() - hydrateStarted;
  }
  budget();
  if (derivedCount) {
    const indexedCandidates = candidates.filter(candidate => candidate.rowNumber <= derivedCount + 1);
    budget();
    readMarketsReviewRanges_(derived, derived.getLastColumn(), indexedCandidates, (candidate, row) => {
      derivedRows.set(candidate.rowNumber, row);
    }, rangeOptions);
  }
  const compare = filters.sort === 'HELPFUL' ? compareMarketsHelpfulReviews_ : compareMarketsReviewRows_;
  const libraryIds = new Map();
  // Cada huella se verifica una sola vez por candidata, nunca por toda la hoja.
  const indexedEvidenceFor = candidate => {
    if (!Object.hasOwn(candidate, 'indexedRow')) {
      const saved = derivedRows.get(candidate.rowNumber);
      candidate.indexedRow = saved && classification && saved[0] === candidate.row[0] &&
        marketsAudienceMatchesFunctionalVersion_(saved[2], classification.version) && saved[7] &&
        saved[1] === marketsReviewTextDigest_(candidate.row) ? saved : null;
    }
    return candidate.indexedRow;
  };
  if (classification?.library) {
    const missing = candidates.filter((candidate, i) => { if (i % 256 === 0) budget(); return !indexedEvidenceFor(candidate); });
    if (missing.length > (filters.interactive ? 250 : MARKETS_REVIEW_INDEX_BATCH)) {
      const firstMissingRow = missing.reduce((first, candidate) => Math.min(first, candidate.rowNumber), Infinity);
      console.log(JSON.stringify({ operation: 'review-index-pending', country: filters.country,
        missing: missing.length, firstMissingRow, candidates: candidates.length }));
      throw Object.assign(new Error('La clasificación de reseñas se está actualizando. Vuelve a consultar en unos minutos.'),
        { code: 'REVIEW_INDEX_PENDING', firstMissingRow });
    }
    if (missing.length) {
      const ids = classifyMarketsFunctionalBatch_(missing.map(({ row }) => row), classification.library.pins);
      missing.forEach((candidate, index) => libraryIds.set(candidate.row[0], ids[index]));
    }
  }
  function matchingEvidence(candidate) {
    const { row } = candidate;
    const original = marketsReviewOriginalText_(row);
    if (search && !normalizeReviewEvidence_(original).includes(search)) return false;
    const saved = indexedEvidenceFor(candidate);
    const indexed = Boolean(saved);
    const indexedAudience = audienceRules && indexed && saved[2] === audienceVersion;
    const indexedEvidence = filters.audience && indexedAudience && safeJsonParse_(saved[8]);
    if ((!indexed && rules) || (filters.audience && !indexedEvidence)) {
      classified++;
      if (filters.interactive && !filters.deferFunctional && classified > 250) {
        throw Object.assign(new Error('La clasificación de reseñas se está actualizando. Vuelve a consultar en unos minutos.'), { code: 'REVIEW_INDEX_PENDING', firstMissingRow: candidate.rowNumber });
      }
    }
    const needsAudience = audienceRules && (filters.audience ? !indexedEvidence : !indexedAudience);
    const classifyStarted = filters.timing && (!indexed || needsAudience) ? Date.now() : 0;
    const relevance = needsAudience ? classifyMarketsReviewAudience_(original, audienceRules.rules).relevance : saved?.[7];
    if (filters.includeAudience) candidate.relevance = relevance;
    if (filters.audience && !matchesMarketsReviewAudience_(filters.audience, { relevance })) {
      if (classifyStarted) classificationMs += Date.now() - classifyStarted;
      return false;
    }
    const ids = indexed ? JSON.parse(saved[3]) : libraryIds.get(row[0]) || (rules ? classifyReviewEvidence_(original, rules) : []);
    if (classifyStarted) classificationMs += Date.now() - classifyStarted;
    if (window && filters.topic === 'general' && marketsReviewBlocks_(ids, knownBlocks).length) return false;
    if (topic && ((!window && !(row[7] >= 1 && row[7] <= 3)) ||
        !ids.some(id => id === topic || id.slice(0, 2) === topic))) return false;
    candidate.ids = ids;
    return true;
  }
  const matching = filterText ? candidates.filter((candidate, i) => { if (i % 128 === 0) budget(); return matchingEvidence(candidate); }) : candidates;
  let page;
  if (paging) {
    matching.sort(compare);
    page = paginateMarketsReviews_(matching, paging, window);
    if (indexOnly && page.rows.length) {
      const startedTextRead = Date.now();
      budget();
      if (!hydrateMarketsReviewPage_(sheet, width, page.rows, rangeOptions)) {
        if (filters.deadline) throw marketsReviewPendingError_('Las reseñas cambiaron durante la consulta. Reintenta la selección.');
        return queryMarketsReviews_(ss, filters, window, includeTranslations, apps, { ...paging, fullRead: true });
      }
      readMs += Date.now() - startedTextRead;
    }
  }
  // Optional labels must never prevent reading the selected comments. Reuse
  // only verified index rows; do not call the external classifier on this path.
  if (filters.decoratePage && page?.rows.length && Date.now() < (filters.deadline || Infinity) - 3000) {
    try {
      const labelClassification = marketsReviewClassification_(ss);
      const index = typeof marketsReviewIndexSheet_ === 'function' && marketsReviewIndexSheet_(ss);
      const indexed = new Map();
      if (index) readMarketsReviewRanges_(index, index.getLastColumn(), page.rows.filter(candidate => candidate.rowNumber <= index.getLastRow()),
        (candidate, row) => indexed.set(candidate.rowNumber, row), rangeOptions);
      for (const candidate of page.rows) {
        const saved = indexed.get(candidate.rowNumber), row = candidate.row;
        const verified = saved && saved[0] === row[0] && saved[7] &&
          marketsAudienceMatchesFunctionalVersion_(saved[2], labelClassification.version) && saved[1] === marketsReviewTextDigest_(row);
        if (verified) candidate.visibleBlocks = marketsReviewBlocks_(JSON.parse(saved[3]), labelClassification.knownBlocks);
        else if (!labelClassification.library && labelClassification.rules) candidate.visibleBlocks = marketsReviewBlocks_(
          classifyReviewEvidence_(marketsReviewOriginalText_(row), labelClassification.rules), labelClassification.knownBlocks);
      }
    } catch (error) { console.warn('Etiquetas de comentarios no disponibles: ' + String(error?.message || error)); }
  }
  if (!paging) budget();
  const results = (page?.rows || matching).map((candidate, i) => {
      if (!paging && i % 128 === 0) budget();
      if (!filterText) matchingEvidence(candidate);
      const { row, key, date, countries, android, storefronts, attributionMethod, sharedListing, apps, ids } = candidate;
      const [country] = countries;
      if (filters.voiceMixOnly) return { key, date, rating: row[7], platform: row[3], countries, attributionMethod,
        entities: marketsReviewEntities_(apps, row[4]), relevance: candidate.relevance,
        listings: apps.map(app => ({ country: app.countryCode, entity: app.isBbva ? 'BBVA Empresas' : app.appName })) };
      if (filters.blockSummaryOnly) return { key, date, rating: row[7], entities: marketsReviewEntities_(apps, row[4]),
        blocks: marketsReviewBlocks_(ids, knownBlocks), countries, platform: row[3], attributionMethod };
      const url = android ? 'https://play.google.com/store/apps/details?id=' + encodeURIComponent(row[4]) +
        '&reviewId=' + encodeURIComponent(row[5]) : row[3] === 'iOS' && storefronts.length === 1 && /^\d+$/.test(row[4])
          ? 'https://apps.apple.com/' + storefronts[0].toLowerCase() + '/app/' + row[4] + '?see-all=reviews&platform=iphone' : '';
      const { author, helpful, reply, replyDate, replyAuthor, replyTranslations } = marketsReviewMetadata_(row);
      return { key, listings: apps.map(app => ({ country: app.countryCode, app: app.appName, entity: app.isBbva ? 'BBVA Empresas' : app.appName })),
        entities: marketsReviewEntities_(apps, row[4]),
        ...(filters.includeAudience ? { relevance: candidate.relevance } : {}),
        blocks: candidate.visibleBlocks || marketsReviewBlocks_(ids, knownBlocks),
        ...(filters.deferFunctional && !candidate.visibleBlocks ? { blocksPending: true } : {}), app: apps[0]?.appName || String(row[4]), countries: [country], storefronts,
        attributionMethod, confidence: country === 'UNKNOWN' ? 'unknown' : 'inferred',
        platform: row[3], ...(android ? { volumeKey: 'ANDROID|' + String(row[4]).toLowerCase() } : {}), date, rating: row[7], version: String(row[8]),
        title: row[9], original: row[10], text: row[languageColumn] || row[10], url,
        author, helpful, reply: replyTranslations?.[filters.language || 'es'] || reply, replyDate, replyAuthor,
        ...(includeTranslations && replyTranslations ? { replyTranslations } : {}),
        sharedListing,
        ...(filters.includeTopics ? { topicIds: ids } : {}),
        updatedAt: row[6] instanceof Date ? row[6].toISOString() : String(row[6]),
        ...(includeTranslations ? { translations: { es: row[11], en: row[12], tr: row[13] } } : {}),
        capturedAt: row[14] ? String(row[14]).slice(0, 10) : '',
        translated: Boolean(row[languageColumn] && row[languageColumn] !== row[10]) };
    })
    .sort(compare);
  const stats = { readMs, classificationMs, queryMs: Date.now() - started,
    read: stored.length, candidates: candidates.length, geographicCandidates: eligibleIdentities.length, indexOnly, classified, returned: results.length };
  if (filters.timing) Object.assign(filters.timing, stats);
  console.log(JSON.stringify({ operation: 'review-query', ...stats }));
  return page ? { ...page, rows: results } : results;
}

function marketsReviewEntities_(apps, storeId) {
  return apps.length ? [...new Set(apps.map(app => app.isBbva ? 'BBVA Empresas' : app.appName))] : [String(storeId)];
}

function compareMarketsReviewRows_(a, b) {
  return b.date.localeCompare(a.date) || a.key.localeCompare(b.key);
}

function compareMarketsHelpfulReviews_(a, b) {
  const votes = item => {
    const helpful = item.helpful;
    return Number.isInteger(helpful) && helpful > 0 ? helpful : 0;
  };
  return votes(b) - votes(a) || compareMarketsReviewRows_(a, b);
}

/** Recupera intervalos separados por los huecos más grandes; conserva cuatro para los jobs. */
function readMarketsReviewRanges_(sheet, width, rows, visit, options = {}) {
  const ordered = rows.slice().sort((a, b) => a.rowNumber - b.rowNumber);
  const splits = new Set(ordered.slice(1).map((row, index) => ({ index: index + 1, gap: row.rowNumber - ordered[index].rowNumber }))
    .filter(item => item.gap > 16).sort((a, b) => b.gap - a.gap).slice(0, (options.maxRanges || 4) - 1).map(item => item.index));
  let first = 0;
  for (let end = 1; end <= ordered.length; end++) {
    if (end < ordered.length && !splits.has(end)) continue;
    const startRow = ordered[first].rowNumber;
    options.beforeRead?.();
    const count = ordered[end - 1].rowNumber - startRow + 1;
    if (options.maxCells && (options.timing?.readCells || 0) + count * width > options.maxCells) throw Object.assign(
      new Error('La distribución requiere una vista publicada.'), { code: 'REVIEW_READ_BUDGET' });
    const values = sheet.getRange(startRow, 1, count, width).getValues();
    if (options.timing) { options.timing.readCells = (options.timing.readCells || 0) + count * width; options.timing.rangeReads = (options.timing.rangeReads || 0) + 1; }
    for (const candidate of ordered.slice(first, end)) {
      const current = values[candidate.rowNumber - startRow];
      if (visit(candidate, current) === false) return false;
    }
    first = end;
  }
  return true;
}

/** Verifica la identidad y los valores ya leídos al completar una fila. */
function hydrateMarketsReviewPage_(sheet, width, rows, options) {
  return readMarketsReviewRanges_(sheet, width, rows, (candidate, current) => {
    if (!current || candidate.row.slice(0, width).some((value, index) => String(value) !== String(current[index]))) return false;
    candidate.row = current;
    return true;
  }, options);
}
