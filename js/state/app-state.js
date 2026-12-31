/**
 * js/state/app-state.js — in-memory app model, persistence wiring and actions.
 *
 * Node-safe: importing this file must not touch `window`, `localStorage`,
 * `indexedDB`, `document` or `fetch` at module scope. All browser globals are
 * guarded and try/catch'd, and storage only runs through the injected/default
 * `db` (store/db.js) which itself guards `indexedDB`.
 *
 * The ledger lives ONLY in IndexedDB via store/db.js; preferences
 * (lang, plainDecimal, bandEdge, rate) live in localStorage['silver:prefs'].
 */

import {
  allocate,
  computeFigures,
  computeBuckets,
  validateEntry,
} from '../engine/index.js';
import { diffRows } from '../import/preview.js';
import {
  appendTransaction,
  deleteTransaction,
  newLog,
  reorderTransaction,
  replay,
  reviseTransaction,
} from '../../store/logic.js';
import * as db from '../../store/db.js';
import * as exporter from '../export/exporter.js';
import { STALE_AGE_MS, STALE_DRIFT, rateStatus } from '../ui/rate.js';

export const DEFAULT_BAND_EDGE = 8;
export const MARKET_CACHE_MS = 5 * 60 * 1000;
export const PORTFOLIO_ID = 'default';
export const PREFS_KEY = 'silver:prefs';

export const DEFAULT_METAL = 'silver';

// METAL_CONFIG (pure): metal -> { portfolioId, logKey, fileStem, marketMetal }.
export const METAL_CONFIG = {
  silver: { portfolioId: 'default', logKey: 'log', fileStem: 'gumus-defteri', marketMetal: 'silver' },
  gold: { portfolioId: 'default', logKey: 'log:gold', fileStem: 'altin-defteri', marketMetal: 'gold' },
};

export const METAL_SOURCE_IDS = ['', 'currency-api-tr', 'jsdelivr', 'turkpidya', 'composite', 'custom'];

const DEFAULT_PREFS = Object.freeze({
  lang: 'tr',
  plainDecimal: false,
  bandEdge: DEFAULT_BAND_EDGE,
  metal: DEFAULT_METAL,
  rates: { silver: null, gold: null },
  sources: { silver: { source: '', api: '' }, gold: { source: '', api: '' } },
});

function isSafeNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export function isValidApiUrl(value) {
  if (typeof value !== 'string') return false;
  const s = value.trim();
  if (s === '' || s.length > 2048) return false;
  let u;
  try {
    u = new URL(s);
  } catch {
    return false;
  }
  return u.protocol === 'http:' || u.protocol === 'https:';
}

function normalizeSources(raw) {
  const out = { silver: { source: '', api: '' }, gold: { source: '', api: '' } };
  if (!raw || typeof raw !== 'object') return out;
  for (const metal of ['silver', 'gold']) {
    const r = raw[metal];
    if (!r || typeof r !== 'object') continue;
    if (typeof r.source === 'string' && METAL_SOURCE_IDS.indexOf(r.source.trim()) !== -1) {
      out[metal].source = r.source.trim();
    }
    if (typeof r.api === 'string') {
      const trimmed = r.api.trim();
      out[metal].api = trimmed !== '' && isValidApiUrl(trimmed) ? trimmed : '';
    }
  }
  return out;
}

function normalizeRate(rate) {
  if (!rate || typeof rate !== 'object') return { value: null, provenance: 'none', at: null, sourceId: null };
  return {
    value: isSafeNumber(rate.value) && rate.value > 0 ? rate.value : null,
    provenance: rate.provenance === 'typed' || rate.provenance === 'fetched' ? rate.provenance : 'none',
    at: typeof rate.at === 'string' ? rate.at : null,
    sourceId: typeof rate.sourceId === 'string' ? rate.sourceId : null,
  };
}

// ---------------------------------------------------------------------------
// Preferences: localStorage-backed, guarded (private mode / file:// / Node).
// ---------------------------------------------------------------------------

function safeLocalStorage() {
  try {
    if (typeof localStorage === 'undefined' || localStorage === null) return null;
    const probe = '__silver_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    return null;
  }
}

export function readPrefs(storage = safeLocalStorage()) {
  const prefs = {
    lang: 'tr',
    plainDecimal: false,
    bandEdge: DEFAULT_BAND_EDGE,
    metal: DEFAULT_METAL,
    rates: { silver: null, gold: null },
    sources: { silver: { source: '', api: '' }, gold: { source: '', api: '' } },
  };
  if (!storage) return prefs;
  let raw = null;
  try {
    raw = storage.getItem(PREFS_KEY);
  } catch {
    return prefs;
  }
  if (!raw) return prefs;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return prefs;
    if (parsed.lang === 'tr' || parsed.lang === 'en') prefs.lang = parsed.lang;
    prefs.plainDecimal = parsed.plainDecimal === true;
    const edge = Number(parsed.bandEdge);
    prefs.bandEdge = isSafeNumber(edge) && edge > 0 ? edge : DEFAULT_BAND_EDGE;
    prefs.metal = parsed.metal === 'gold' ? 'gold' : DEFAULT_METAL;
    const ratesIn = parsed.rates && typeof parsed.rates === 'object' ? parsed.rates : {};
    // Legacy top-level `rate` is read once into rates.silver and never written back.
    const silverRate = parsed.rate != null
      ? normalizeRate(parsed.rate)
      : (ratesIn.silver != null ? normalizeRate(ratesIn.silver) : null);
    const goldRate = ratesIn.gold != null ? normalizeRate(ratesIn.gold) : null;
    prefs.rates = { silver: silverRate, gold: goldRate };
    prefs.sources = normalizeSources(parsed.sources);
  } catch {
    // corrupt prefs: fall back to defaults, never crash
  }
  return prefs;
}

export function writePrefs(prefs, storage = safeLocalStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(PREFS_KEY, JSON.stringify({
      lang: prefs.lang,
      plainDecimal: prefs.plainDecimal,
      bandEdge: prefs.bandEdge,
      metal: prefs.metal,
      rates: prefs.rates,
      sources: prefs.sources,
    }));
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// recompute — the single derivation path used by init() and every mutation.
// ---------------------------------------------------------------------------

export function recompute(log, bandEdge, portfolioId = PORTFOLIO_ID) {
  const n = Number(bandEdge);
  const edge = bandEdge != null && Number.isFinite(n) && n > 0 && n <= 100 ? n : DEFAULT_BAND_EDGE;
  const replayResult = replay(log, { portfolioId });
  const rows = Array.isArray(replayResult.rows) ? replayResult.rows : [];
  let ledger = null;
  let figures = null;
  let buckets = null;
  try {
    ledger = allocate(rows);
    figures = computeFigures(ledger);
  } catch {
    ledger = null;
    figures = null;
  }
  if (ledger && !ledger.rows.length) {
    // still valid: empty ledger, buckets sum to zero
    try {
      buckets = computeBuckets(ledger, edge);
    } catch {
      buckets = null;
    }
  } else if (ledger) {
    try {
      buckets = computeBuckets(ledger, edge);
    } catch {
      buckets = null;
    }
  }
  return {
    rows,
    ids: Array.isArray(replayResult.ids) ? replayResult.ids : rows.map((r) => String(r.id)),
    ledger,
    figures,
    buckets,
  };
}

// ---------------------------------------------------------------------------
// createAppState
// ---------------------------------------------------------------------------

export function createAppState(deps = {}) {
  const dbModule = deps.db || db;
  const nowFn = typeof deps.now === 'function' ? deps.now : () => Date.now();

  const logRef = { log: null };
  const subscribers = new Set();

  let snapshot = null;
  let lastSaved = null;
  let status = null;
  let error = null;
  const marketByMetal = {
    silver: { result: null, fetchedAt: 0, loading: false },
    gold: { result: null, fetchedAt: 0, loading: false },
  };
  const marketSeq = { silver: 0, gold: 0 };
  let pendingImport = null;
  let logDirty = false;
  let saveTimer = null;
  let loadFailed = false;
  let saveRetryTimer = null;
  let retryArmed = false;
  let saveChain = Promise.resolve();

  const prefs = Object.assign({}, DEFAULT_PREFS, readPrefs());
  let currentMetal = prefs.metal;

  function activeRate() {
    return normalizeRate(prefs.rates[currentMetal]);
  }

  function liveRows() {
    try {
      return recompute(logRef.log, prefs.bandEdge, PORTFOLIO_ID).rows || [];
    } catch {
      return [];
    }
  }

  const base = {
    ready: false,
    screen: 'range',
    portfolioId: PORTFOLIO_ID,
    metal: currentMetal,
    log: null,
    rows: [],
    ledger: null,
    figures: null,
    buckets: null,
    bandEdge: DEFAULT_BAND_EDGE,
    lang: 'tr',
    plainDecimal: false,
    rate: normalizeRate(prefs.rates[currentMetal]),
    rateStatus: { stale: true, ageMs: null, driftRatio: null, reasons: [] },
    market: { loading: false, result: null },
    pendingImport: null,
    lastSaved: null,
    status: null,
    error: null,
  };

  function activeMarket() {
    return marketByMetal[currentMetal] || marketByMetal.silver;
  }

  function buildSnapshot() {
    const computed = recompute(logRef.log, prefs.bandEdge, PORTFOLIO_ID);
    const am = activeMarket();
    const rs = rateStatus(activeRate(), am.result, nowFn());
    const snap = {
      ready: base.ready,
      screen: base.screen,
      portfolioId: PORTFOLIO_ID,
      metal: currentMetal,
      log: logRef.log,
      rows: computed.rows,
      ids: computed.ids,
      ledger: computed.ledger,
      figures: computed.figures,
      buckets: computed.buckets,
      bandEdge: prefs.bandEdge,
      lang: prefs.lang,
      plainDecimal: prefs.plainDecimal,
      rate: activeRate(),
      rateStatus: {
        stale: rs.stale,
        ageMs: rs.ageMs,
        driftRatio: rs.driftRatio,
        reasons: Array.isArray(rs.reasons) ? rs.reasons.slice() : [],
      },
      market: { loading: am.loading, result: am.result },
      sources: {
        silver: { source: prefs.sources.silver.source, api: prefs.sources.silver.api },
        gold: { source: prefs.sources.gold.source, api: prefs.sources.gold.api },
      },
      pendingImport: pendingImport ? { rows: pendingImport.rows, summary: pendingImport.summary } : null,
      lastSaved,
      status,
      error,
    };
    return snap;
  }

  function snapshotNow() {
    snapshot = buildSnapshot();
    return snapshot;
  }

  function notify() {
    snapshot = buildSnapshot();
    for (const fn of subscribers) {
      try {
        fn(snapshot);
      } catch {
        // a subscriber must never break the state
      }
    }
  }

  function setStatus(msg) {
    status = msg || null;
  }

  function setError(msg) {
    error = msg || null;
  }

  function failLoadGuard() {
    if (!loadFailed) return false;
    setError('load failed: ledger unavailable');
    notify();
    return true;
  }

  function persistPrefs() {
    writePrefs(prefs);
  }

  function touch() {
    if (loadFailed) {
      setError('load failed: ledger unavailable');
      notify();
      return;
    }
    retryArmed = false;
    logDirty = true;
    scheduleSave();
  }

  function scheduleSave() {
    if (loadFailed) return;
    if (saveTimer != null) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void saveNow();
    }, 500);
  }

  function clearSaveRetry() {
    if (loadFailed) return;
    if (saveRetryTimer != null) {
      clearTimeout(saveRetryTimer);
      saveRetryTimer = null;
    }
  }

  function scheduleSaveRetry() {
    if (loadFailed) return;
    if (retryArmed) return;
    retryArmed = true;
    saveRetryTimer = setTimeout(() => {
      saveRetryTimer = null;
      void saveNow();
    }, 2000);
  }

  async function performSave() {
    if (loadFailed) return false;
    if (!logRef.log) return false;
    try {
      clearSaveRetry();
      const payload = await dbModule.saveLog(logRef.log, { portfolioId: PORTFOLIO_ID, metal: currentMetal });
      lastSaved = payload && payload.savedAt ? payload.savedAt : new Date(nowFn()).toISOString();
      logDirty = false;
      retryArmed = false;
      setStatus(null);
      notify();
      return true;
    } catch (err) {
      logDirty = true;
      setError(String((err && err.message) || err));
      notify();
      scheduleSaveRetry();
      return false;
    }
  }

  function saveNow() {
    if (loadFailed) return Promise.resolve(false);
    if (!logRef.log) return Promise.resolve(false);
    const run = saveChain.then(() => performSave());
    const guarded = run.then(
      (ok) => ok,
      () => false,
    );
    saveChain = run.then(() => {}, () => {});
    return guarded;
  }

  // -------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------

  async function init() {
    try {
      const loaded = await dbModule.getLog(currentMetal);
      logRef.log = loaded || newLog(PORTFOLIO_ID);
      if (logRef.log.portfolioId != null && logRef.log.portfolioId !== PORTFOLIO_ID) {
        logRef.log = Object.assign({}, logRef.log, { portfolioId: PORTFOLIO_ID });
      }
      loadFailed = false;
      setError(null);
      try {
        const entries = await dbModule.readAll();
        const key = db.logKeyFor(currentMetal);
        const saved = (entries || []).find((entry) => entry && entry.key === key);
        if (saved && saved.savedAt) lastSaved = saved.savedAt;
      } catch {
        // lastSaved stays null — cosmetic only
      }
    } catch (err) {
      loadFailed = true;
      logRef.log = newLog(PORTFOLIO_ID);
      setError('load failed: ' + String((err && err.message) || err));
    }
    base.ready = true;
    notify();
    return snapshot;
  }

  async function setMetal(metal) {
    if (metal !== 'silver' && metal !== 'gold') return false;
    if (metal === currentMetal) return false;
    // Save the current metal's log first if it is dirty.
    if (logDirty && logRef.log) {
      try {
        await performSave();
      } catch {
        // best effort: switch anyway
      }
    }
    currentMetal = metal;
    pendingImport = null;
    prefs.metal = metal;
    persistPrefs();
    // Load the new metal's log (absent -> newLog).
    try {
      const loaded = await dbModule.getLog(metal);
      logRef.log = loaded || newLog(PORTFOLIO_ID);
      if (logRef.log.portfolioId != null && logRef.log.portfolioId !== PORTFOLIO_ID) {
        logRef.log = Object.assign({}, logRef.log, { portfolioId: PORTFOLIO_ID });
      }
    } catch (err) {
      logRef.log = newLog(PORTFOLIO_ID);
      setError('load failed: ' + String((err && err.message) || err));
      notify();
      return false;
    }
    try {
      const entries = await dbModule.readAll();
      const key = db.logKeyFor(metal);
      const saved = (entries || []).find((entry) => entry && entry.key === key);
      if (saved && saved.savedAt) lastSaved = saved.savedAt;
    } catch {
      // lastSaved stays
    }
    logDirty = false;
    notify();
    return true;
  }

  function setScreen(screen) {
    if (screen !== 'range' && screen !== 'dashboard' && screen !== 'ledger' && screen !== 'data') return;
    base.screen = screen;
    notify();
  }

  function setLang(lang) {
    if (lang !== 'tr' && lang !== 'en') return;
    prefs.lang = lang;
    persistPrefs();
    notify();
  }

  function setPlainDecimal(value) {
    prefs.plainDecimal = value === true;
    persistPrefs();
    notify();
  }

  function setBandEdge(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0 || n > 100) return;
    prefs.bandEdge = n;
    persistPrefs();
    notify();
  }

  function setRate(value, provenance, sourceId) {
    const n = Number(value);
    const safe = Number.isFinite(n) && n > 0 ? n : null;
    prefs.rates[currentMetal] = {
      value: safe,
      provenance: provenance === 'typed' || provenance === 'fetched' ? provenance : 'none',
      at: safe ? new Date(nowFn()).toISOString() : null,
      sourceId: provenance === 'fetched' && sourceId ? String(sourceId) : null,
    };
    persistPrefs();
    notify();
  }

  function setMetalSource(metal, source) {
    if (metal !== 'silver' && metal !== 'gold') return false;
    const s = typeof source === 'string' ? source.trim() : '';
    if (METAL_SOURCE_IDS.indexOf(s) === -1) return false;
    if (prefs.sources[metal].source === s) return true;
    prefs.sources[metal].source = s;
    persistPrefs();
    marketSeq[metal] += 1;
    marketByMetal[metal].result = null;
    marketByMetal[metal].fetchedAt = 0;
    notify();
    return true;
  }

  function setMetalApi(metal, url) {
    if (metal !== 'silver' && metal !== 'gold') return false;
    const raw = typeof url === 'string' ? url.trim() : '';
    if (raw !== '' && !isValidApiUrl(raw)) return false;
    if (prefs.sources[metal].api === raw) return true;
    prefs.sources[metal].api = raw;
    persistPrefs();
    marketSeq[metal] += 1;
    marketByMetal[metal].result = null;
    marketByMetal[metal].fetchedAt = 0;
    notify();
    return true;
  }

  async function refreshMarket(force = false) {
    const metal = currentMetal;
    const slot = marketByMetal[metal];
    if (slot.loading) return slot.result;
    const fresh = slot.result && slot.result.value != null && nowFn() - slot.fetchedAt < MARKET_CACHE_MS;
    if (fresh && !force) return slot.result;

    const seq = marketSeq[metal];
    slot.loading = true;
    notify();
    try {
      let fetcher;
      if (typeof deps.marketFetcher === 'function') {
        fetcher = deps.marketFetcher;
      } else {
        const mod = await import('../ui/market.js');
        fetcher = mod.fetchReference;
      }
      const src = prefs.sources[metal] || { source: '', api: '' };
      const result = fetcher ? await fetcher({
        fetchImpl: deps.fetchImpl || fetch,
        now: nowFn,
        metal,
        preferredSource: src.source || '',
        customUrl: src.api || '',
      }) : null;
      if (marketSeq[metal] === seq) {
        slot.result = result || {
          status: 'unavailable',
          value: null,
          candidates: [],
          crossCheck: { status: 'none', spreadPct: null },
          attempts: [],
          fetchedAt: new Date(nowFn()).toISOString(),
        };
        slot.fetchedAt = nowFn();
      }
    } catch {
      if (marketSeq[metal] === seq) {
        slot.result = {
          status: 'unavailable',
          value: null,
          candidates: [],
          crossCheck: { status: 'none', spreadPct: null },
          attempts: [],
          fetchedAt: new Date(nowFn()).toISOString(),
        };
      }
    } finally {
      slot.loading = false;
      notify();
    }
    return slot.result;
  }

  function useReferenceRate() {
    const result = activeMarket().result;
    if (!result || result.value == null) return false;
    setRate(result.value, 'fetched', result.candidates && result.candidates[0]
      ? result.candidates[0].sourceId
      : null);
    return true;
  }

  function validateRow(row, otherRows) {
    const result = validateEntry(row, { rows: otherRows || [] });
    if (result && result.ok) return { ok: true, warnings: (result.warnings || []).slice() };
    const errors = (result && (result.errors || result.reasons)) || [];
    const text = errors.length ? errors.join('; ') : 'state.error.invalid';
    setError(text);
    return { ok: false, warnings: [] };
  }

  function cleanRow(row) {
    const out = {
      kind: row.kind === 'sell' ? 'sell' : 'buy',
      grams: Number(row.grams),
      rate: Number(row.rate),
    };
    if (row.date !== undefined && row.date !== null && String(row.date).trim() !== '') out.date = row.date;
    if (row.sheetRow !== undefined && row.sheetRow !== null) out.sheetRow = row.sheetRow;
    if (row.id != null) out.id = String(row.id);
    return out;
  }

  function addRow(row) {
    if (failLoadGuard()) return false;
    const clean = cleanRow(row);
    const checked = validateRow(clean, liveRows());
    if (!checked.ok) {
      notify();
      return false;
    }
    try {
      logRef.log = appendTransaction(logRef.log, clean, { portfolioId: PORTFOLIO_ID });
      pendingImport = null;
      setStatus(null);
      setError(null);
      touch();
      notify();
      return true;
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return false;
    }
  }

  function editRow(id, row) {
    if (id == null) {
      setError('state.editRow.idRequired');
      notify();
      return false;
    }
    if (failLoadGuard()) return false;
    const clean = cleanRow(row);
    const others = liveRows().filter((r) => String(r.id) !== String(id));
    const checked = validateRow(clean, others);
    if (!checked.ok) {
      notify();
      return false;
    }
    try {
      logRef.log = reviseTransaction(logRef.log, id, clean, { portfolioId: PORTFOLIO_ID });
      setStatus(null);
      setError(null);
      touch();
      notify();
      return true;
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return false;
    }
  }

  function deleteRow(id) {
    if (id == null) {
      setError('state.deleteRow.idRequired');
      notify();
      return false;
    }
    if (failLoadGuard()) return false;
    try {
      logRef.log = deleteTransaction(logRef.log, id, { portfolioId: PORTFOLIO_ID });
      setStatus(null);
      setError(null);
      touch();
      notify();
      return true;
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return false;
    }
  }

  async function reorderRows(orderedIds) {
    if (failLoadGuard()) return false;
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) return false;
    const ids = orderedIds.map((id) => String(id));
    const currentIds = liveRows().map((r) => String(r.id));
    const orderedSet = new Set(ids);
    if (ids.length !== currentIds.length || currentIds.some((id) => !orderedSet.has(id))) {
      setError('state.reorder.allRowsRequired');
      notify();
      return false;
    }
    try {
      logRef.log = reorderTransaction(logRef.log, ids, { portfolioId: PORTFOLIO_ID });
      setStatus(null);
      setError(null);
      touch();
      notify();
      return true;
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return false;
    }
  }

  async function importFile(file) {
    if (!file) return null;
    try {
      const buffer = await file.arrayBuffer();
      const u8 = new Uint8Array(buffer);
      const name = String(file.name || '').toLowerCase();
      let isJson = name.endsWith('.json');
      if (!isJson) {
        let i = 0;
        while (i < u8.length && (u8[i] === 0x20 || u8[i] === 0x0a || u8[i] === 0x0d || u8[i] === 0x09)) i += 1;
        if (u8[i] === 0x7b) isJson = true;
      }
      if (isJson) {
        const text = new TextDecoder('utf-8').decode(u8);
        const snapshot = JSON.parse(text);
        const incoming = exporter.snapshotToRows(snapshot);
        const diff = diffRows(liveRows(), incoming);
        pendingImport = { rows: diff.resultingRows || liveRows(), summary: diff.summary };
        setError(null);
        notify();
        return diff;
      }
      if (currentMetal === 'gold') {
        // SPEC §13.7: workbook import is silver-only; nothing is written.
        setStatus('data.importNothing');
        notify();
        return { ok: false, reason: 'workbook-on-gold' };
      }
      const { readXlsx } = await import('../import/index.js');
      const XLSX = (typeof globalThis !== 'undefined' && globalThis.XLSX) || null;
      const incoming = readXlsx(u8, XLSX || undefined);
      const diff = diffRows(liveRows(), incoming);
      pendingImport = { rows: diff.resultingRows || liveRows(), summary: diff.summary };
      notify();
      return diff;
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return null;
    }
  }

  function rowKey(row) {
    if (!row) return null;
    if (row.sheetRow != null && row.sheetRow !== '') return 'sheet:' + String(row.sheetRow);
    if (row.id != null) return 'id:' + String(row.id);
    return null;
  }

  function rowFields(row) {
    return {
      kind: row.kind === 'sell' ? 'sell' : 'buy',
      grams: Number(row.grams),
      rate: Number(row.rate),
      date: row.date != null && row.date !== '' ? row.date : undefined,
    };
  }

  function rowsEqual(a, b) {
    if (!a || !b) return false;
    return a.kind === b.kind
      && Number(a.grams) === Number(b.grams)
      && Number(a.rate) === Number(b.rate)
      && String(a.date == null ? '' : a.date) === String(b.date == null ? '' : b.date);
  }

  async function confirmImport() {
    if (failLoadGuard()) return false;
    if (!pendingImport) return false;
    try {
      let log = logRef.log;
      const incoming = Array.isArray(pendingImport.rows) ? pendingImport.rows : [];
      const live = liveRows();
      const liveById = new Map();
      const liveByKey = new Map();
      for (const row of live) {
        if (!row) continue;
        if (row.id != null) liveById.set(String(row.id), row);
        const k = rowKey(row);
        if (k != null && !liveByKey.has(k)) liveByKey.set(k, row);
      }
      const resultingKeys = new Set();
      for (const row of incoming) {
        const k = rowKey(row);
        if (k != null) resultingKeys.add(k);
      }
      let changed = false;

      // Delete only stored rows whose key is absent from the resulting set,
      // using the real stored id.
      for (const stored of live) {
        const k = rowKey(stored);
        if (k == null || resultingKeys.has(k)) continue;
        if (stored.id != null) {
          log = deleteTransaction(log, String(stored.id), { portfolioId: PORTFOLIO_ID });
          changed = true;
        }
      }

      // Matched rows (carrying a stored id already present in the ledger) are
      // revised only when grams/rate/kind/date actually changed; rows without a
      // id are appended; a row whose shape already equals the stored one is
      // skipped entirely.
      for (const row of incoming) {
        if (!row) continue;
        const id = row.id != null ? String(row.id) : null;
        if (id != null && liveById.has(id)) {
          const current = liveById.get(id);
          if (!rowsEqual(current, row)) {
            const clean = rowFields(row);
            clean.sheetRow = row.sheetRow != null ? row.sheetRow : current.sheetRow;
            log = reviseTransaction(log, id, clean, { portfolioId: PORTFOLIO_ID });
            changed = true;
          }
          continue;
        }
        const k = rowKey(row);
        const twin = k != null ? liveByKey.get(k) : null;
        if (twin && rowsEqual(twin, row)) continue;
        const clean = rowFields(row);
        if (row.sheetRow != null) clean.sheetRow = row.sheetRow;
        log = appendTransaction(log, clean, { portfolioId: PORTFOLIO_ID });
        changed = true;
      }

      logRef.log = log;
      pendingImport = null;
      setStatus('state.status.imported');
      setError(null);
      if (changed) touch();
      notify();
      return true;
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return false;
    }
  }

  // First-run import of the folder workbook: only ever acts on a log that has
  // never held a record, decides and writes in one synchronous step after the
  // parse, and persists through a compare-and-write so a second tab cannot win.
  async function autoImportIfEmpty(file, metal) {
    const m = (metal != null && (metal === 'silver' || metal === 'gold')) ? metal : currentMetal;
    if (m !== 'silver') return 'skipped';
    if (m !== currentMetal) return 'skipped';
    if (loadFailed) return 'guarded';
    if (!file) return 'failed';
    const emptyNow = () => !!logRef.log && Array.isArray(logRef.log.records) && logRef.log.records.length === 0;
    if (!emptyNow()) return 'skipped';
    let incoming;
    try {
      const buffer = await file.arrayBuffer();
      const u8 = new Uint8Array(buffer);
      const { readXlsx } = await import('../import/index.js');
      const XLSX = (typeof globalThis !== 'undefined' && globalThis.XLSX) || null;
      incoming = readXlsx(u8, XLSX || undefined);
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return 'failed';
    }
    // ---- no await below this line until the write ----
    if (loadFailed) return 'guarded';
    if (!emptyNow() || pendingImport) return 'skipped';
    if (liveRows().length > 0) return 'skipped';
    if (!Array.isArray(incoming) || incoming.length === 0) return 'none';
    try {
      let log = logRef.log;
      for (const row of incoming) {
        if (!row) continue;
        const clean = rowFields(row);
        if (row.sheetRow != null) clean.sheetRow = row.sheetRow;
        log = appendTransaction(log, clean, { portfolioId: PORTFOLIO_ID });
      }
      logRef.log = log;
      pendingImport = null;
      logDirty = true;
      retryArmed = false;
      setStatus('state.status.imported');
      setError(null);
      notify();
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return 'failed';
    }
    try {
      if (typeof dbModule.saveLogIfEmpty === 'function') {
        const res = await dbModule.saveLogIfEmpty(logRef.log, { portfolioId: PORTFOLIO_ID, metal: m });
        if (!res || !res.written) {
          try {
            const fresh = await dbModule.getLog(m);
            if (fresh && Array.isArray(fresh.records)) logRef.log = fresh;
          } catch { /* keep what we have */ }
          logDirty = false;
          notify();
          return 'skipped';
        }
        lastSaved = (res && res.savedAt) || new Date(nowFn()).toISOString();
        logDirty = false;
        notify();
        return 'imported';
      }
      const saved = await dbModule.getLog(m);
      if (saved && Array.isArray(saved.records) && saved.records.length > 0) {
        logRef.log = saved;
        logDirty = false;
        notify();
        return 'skipped';
      }
      const payload = await dbModule.saveLog(logRef.log, { portfolioId: PORTFOLIO_ID, metal: m });
      lastSaved = payload && payload.savedAt ? payload.savedAt : new Date(nowFn()).toISOString();
      logDirty = false;
      notify();
      return 'imported';
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      scheduleSaveRetry();
      return 'imported';
    }
  }

  function cancelImport() {
    pendingImport = null;
    notify();
    return true;
  }

  function triggerDownload(blob, filename) {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch { /* ignore */ }
      }, 0);
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
    }
  }

  function dateStamp() {
    const d = new Date(nowFn());
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  async function exportXlsx() {
    try {
      const XLSX = (typeof globalThis !== 'undefined' && globalThis.XLSX) || null;
      const blob = exporter.buildXlsxBlob(liveRows(), XLSX);
      const stem = METAL_CONFIG[currentMetal].fileStem;
      triggerDownload(blob, `${stem}-${dateStamp()}.xlsx`);
      return blob;
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return null;
    }
  }

  async function exportCsv() {
    try {
      const csv = exporter.toCsv(liveRows());
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const stem = METAL_CONFIG[currentMetal].fileStem;
      triggerDownload(blob, `${stem}-${dateStamp()}.csv`);
      return blob;
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return null;
    }
  }

  async function exportJson() {
    try {
      const snapshot = exporter.buildJsonSnapshot(liveRows(), { log: logRef.log, portfolioId: PORTFOLIO_ID, metal: currentMetal });
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json;charset=utf-8' });
      const stem = METAL_CONFIG[currentMetal].fileStem;
      triggerDownload(blob, `${stem}-${dateStamp()}.json`);
      return blob;
    } catch (err) {
      setError(String((err && err.message) || err));
      notify();
      return null;
    }
  }

  function subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  }

  const api = {
    getState: snapshotNow,
    subscribe,
    init,
    setScreen,
    setMetal,
    setLang,
    setPlainDecimal,
    setBandEdge,
    setRate,
    setMetalSource,
    setMetalApi,
    refreshMarket,
    useReferenceRate,
    addRow,
    editRow,
    deleteRow,
    reorderRows,
    importFile,
    confirmImport,
    autoImportIfEmpty,
    cancelImport,
    exportXlsx,
    exportCsv,
    exportJson,
    recompute: (bandEdge) => {
      const n = Number(bandEdge);
      const valid = bandEdge != null && Number.isFinite(n) && n > 0 && n <= 100;
      if (valid) {
        if (prefs.bandEdge !== n) {
          prefs.bandEdge = n;
          persistPrefs();
        }
      } else if (prefs.bandEdge !== DEFAULT_BAND_EDGE) {
        prefs.bandEdge = DEFAULT_BAND_EDGE;
        persistPrefs();
      }
      notify();
      return snapshot;
    },
    getPendingImport: () => pendingImport,
    prefs,
    _internal: {
      saveNow,
      getLog: () => logRef.log,
      isDirty: () => logDirty,
      setPendingImport: (rows) => {
        pendingImport = { rows, summary: null };
      },
      setLog: (log) => {
        logRef.log = log || newLog(PORTFOLIO_ID);
        logDirty = true;
        notify();
      },
      setMarket: (result) => {
        marketByMetal[currentMetal].result = result || null;
        marketByMetal[currentMetal].loading = false;
        notify();
      },
      dispose: () => {
        if (saveTimer != null) clearTimeout(saveTimer);
        saveTimer = null;
        if (saveRetryTimer != null) clearTimeout(saveRetryTimer);
        saveRetryTimer = null;
      },
    },
  };

  base.ready = false;
  snapshot = snapshotNow();
  return api;
}