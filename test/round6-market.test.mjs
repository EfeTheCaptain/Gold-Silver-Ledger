import { fetchReference, parseCustomPayload, SOURCES } from '../js/ui/market.js';
import { createAppState, readPrefs, writePrefs, PREFS_KEY, METAL_SOURCE_IDS, isValidApiUrl } from '../js/state/app-state.js';
import { newLog } from '../store/logic.js';

const results = [];
const failures = [];

function group(name, fn) {
  try {
    const out = fn();
    if (out && typeof out.then === 'function') {
      return Promise.resolve(out).then(
        () => results.push({ group: name, passed: 1, failed: 0 }),
        (err) => {
          failures.push({ group: name, message: err && err.message ? err.message : String(err) });
          results.push({ group: name, passed: 0, failed: 1 });
        }
      );
    }
    results.push({ group: name, passed: 1, failed: 0 });
  } catch (err) {
    failures.push({ group: name, message: err && err.message ? err.message : String(err) });
    results.push({ group: name, passed: 0, failed: 1 });
  }
  return Promise.resolve();
}

function check(cond, msg) { if (!cond) throw new Error(msg); }
function close(a, e, tol, msg) {
  if (Math.abs(Number(a) - Number(e)) > tol) throw new Error(`${msg}: actual=${a}, expected=${e}`);
}

const JSONResponse = (body, ok = true, status = 200) => ({
  ok,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
});

const PRIMARY_URL = 'https://raw.githubusercontent.com/MehmetAkgul/currency-api-tr/main/v1/currencies/try-full.json';
const GOLD_API_URL = 'https://api.gold-api.com/price/XAU';
const ER_API_URL = 'https://open.er-api.com/v6/latest/USD';
const CUSTOM_URL = 'https://example.test/gold.json';

const GOLD_ROW = { bid: 5895.43, ask: 5896.49, source: 'truncgil', updated_at: '2026-12-30T14:51:42.170Z', stale: false };
const GOLD_PRIMARY_BODY = { date: '2026-12-30', try: { xau_gram: GOLD_ROW } };
const SILVER_PRIMARY_BODY = { date: '2026-12-26', try: { xag_gram: { bid: 70.5, ask: 70.5, source: 'fawaz', updated_at: '2026-12-26T09:13:40.013Z', stale: false } } };

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
function fakeDb() {
  const keys = new Map();
  const clone = (v) => JSON.parse(JSON.stringify(v));
  return {
    keys,
    async getLog(metal) { const l = keys.get(metal === 'gold' ? 'log:gold' : 'log'); return l ? clone(l) : newLog('default'); },
    async saveLog(log, o = {}) { keys.set(o.metal === 'gold' ? 'log:gold' : 'log', clone(log)); return {}; },
    async saveLogIfEmpty() { return { written: false }; },
    async readAll() { return []; },
  };
}

await group('prefs: sources default, round-trip, legacy compat, invalid URL dropped', () => {
  const st = fakeStorage({ [PREFS_KEY]: JSON.stringify({ lang: 'en', plainDecimal: true, bandEdge: 8, rate: { value: 98, provenance: 'typed', at: '2026-12-20T00:00:00.000Z', sourceId: null } }) });
  const fresh = readPrefs(st);
  check(fresh.sources && fresh.sources.silver.source === '' && fresh.sources.silver.api === '', 'silver default source/api empty');
  check(fresh.sources.gold.source === '' && fresh.sources.gold.api === '', 'gold default source/api empty');
  check(fresh.rates.silver && fresh.rates.silver.value === 98, 'legacy rate migrated');

  const p = readPrefs(fakeStorage());
  p.sources.gold = { source: 'custom', api: 'https://example.test/gold.json' };
  p.sources.silver = { source: 'turkpidya', api: '' };
  check(writePrefs(p, st) === true, 'writePrefs true');
  const back = readPrefs(st);
  check(back.sources.gold.source === 'custom' && back.sources.gold.api === 'https://example.test/gold.json', 'gold source round-trip');
  check(back.sources.silver.source === 'turkpidya', 'silver source round-trip');

  const bad = fakeStorage({ [PREFS_KEY]: JSON.stringify({ sources: { gold: { source: 'bogus', api: 'javascript:alert(1)' }, silver: { source: 'jsdelivr', api: 'ftp://x/y' } } }) });
  const b = readPrefs(bad);
  check(b.sources.gold.source === '' && b.sources.gold.api === '', 'bogus source/api dropped');
  check(b.sources.silver.source === 'jsdelivr' && b.sources.silver.api === '', 'silver valid source kept, bad api dropped');

  check(isValidApiUrl('https://a.test/x') === true && isValidApiUrl('http://a.test/x') === true, 'http(s) valid');
  check(isValidApiUrl('javascript:alert(1)') === false && isValidApiUrl('not a url') === false, 'bad urls invalid');
  check(METAL_SOURCE_IDS.indexOf('') !== -1 && METAL_SOURCE_IDS.indexOf('custom') !== -1, 'source ids include auto/custom');
});

await group('state: refreshMarket sends active metal + prefs; caches per metal', async () => {
  const calls = [];
  const app = createAppState({
    db: fakeDb(),
    marketFetcher: async (o) => {
      calls.push(o);
      const v = o.metal === 'gold' ? 5940.61 : 69.8447;
      return { status: 'ok', value: v, candidates: [{ sourceId: o.metal === 'gold' ? 'currency-api-tr' : 'turkpidya', value: v }], crossCheck: { status: 'single' }, attempts: [], fetchedAt: '' };
    },
  });
  await app.init();
  await app.refreshMarket(true);
  check(calls[0].metal === 'silver', 'silver fetch sends metal silver: ' + JSON.stringify(calls[0]));
  check(app.getState().market.result.value === 69.8447, 'silver reference');
  await app.setMetal('gold');
  check(app.getState().market.result === null, 'gold market starts separate (not silver value)');
  await app.refreshMarket(true);
  check(calls[1].metal === 'gold', 'gold fetch sends metal gold: ' + JSON.stringify(calls[1]));
  check(app.getState().market.result.value === 5940.61, 'gold reference is xau not xag');
  await app.setMetal('silver');
  check(app.getState().market.result.value === 69.8447, 'silver cached reference intact');
  check(app.useReferenceRate() === true, 'useReferenceRate uses active metal reference');
  check(app.getState().rate.value === 69.8447 && app.getState().rate.sourceId === 'turkpidya', 'silver rate set from silver candidate');

  app.setMetalSource('gold', 'custom');
  app.setMetalApi('gold', 'https://example.test/gold.json');
  check(app.setMetalApi('gold', 'javascript:alert(1)') === false, 'invalid api rejected');
  check(app.setMetalSource('gold', 'nope') === false, 'invalid source rejected');
  await app.setMetal('gold');
  await app.refreshMarket(true);
  const last = calls[calls.length - 1];
  check(last.metal === 'gold' && last.preferredSource === 'custom' && last.customUrl === 'https://example.test/gold.json', 'gold opts forward source/api: ' + JSON.stringify(last));
  app._internal.dispose();
});

await group('market: custom API first, reference only; custom failure falls back to built-ins', async () => {
  const urls = [];
  const r = await fetchReference({
    metal: 'gold',
    preferredSource: 'custom',
    customUrl: CUSTOM_URL,
    fetchImpl: async (url) => {
      urls.push(url);
      if (url === CUSTOM_URL) return JSONResponse({ price: 5000, updated_at: '2026-12-31T09:00:00Z' });
      throw new TypeError('ECONNREFUSED');
    },
  });
  check(r.status === 'ok' && r.value === 5000, 'custom value used: ' + r.value);
  check(r.candidates.length === 1 && r.candidates[0].sourceId === 'custom', 'custom candidate');
  check(r.candidates[0].attribution === 'Data: custom API', 'custom attribution');
  check(r.candidates[0].updatedAt === '2026-12-31T09:00:00Z', 'custom updatedAt');
  check(r.crossCheck.status === 'single', 'single');
  check(urls[0] === CUSTOM_URL, 'custom tried first');

  const urls2 = [];
  const r2 = await fetchReference({
    metal: 'gold',
    preferredSource: 'custom',
    customUrl: CUSTOM_URL,
    fetchImpl: async (url) => {
      urls2.push(url);
      if (url === CUSTOM_URL) throw new TypeError('ECONNREFUSED');
      if (url === PRIMARY_URL) return JSONResponse(GOLD_PRIMARY_BODY);
      throw new TypeError('ECONNREFUSED');
    },
  });
  check(r2.status === 'ok' && r2.candidates[0].sourceId === 'currency-api-tr', 'fallback to built-in after custom fail');
  check(r2.attempts.some((a) => a.sourceId === 'custom' && a.outcome === 'network'), 'custom attempt recorded');
  check(urls2[0] === CUSTOM_URL, 'custom still first');

  check(parseCustomPayload({ value: 12.5 }, CUSTOM_URL) === 12.5, 'value field');
  check(parseCustomPayload({ data: { price: 7 } }, CUSTOM_URL) === 7, 'nested price');
  check(parseCustomPayload({ nope: 1 }, CUSTOM_URL) === null, 'unknown shape null');
});

await group('market: preferred built-in goes first; auto keeps legacy order', async () => {
  const order = [];
  const fetchImpl = async (url) => {
    order.push(url);
    if (url === PRIMARY_URL) return JSONResponse(GOLD_PRIMARY_BODY);
    throw new TypeError('ECONNREFUSED');
  };
  await fetchReference({ metal: 'gold', fetchImpl });
  check(order[0] === PRIMARY_URL, 'auto starts with primary');

  const order2 = [];
  const fetchImpl2 = async (url) => {
    order2.push(url);
    if (url === GOLD_API_URL) return JSONResponse({ price: 6000, updatedAt: '2026-12-30T10:00:00Z' });
    if (url === ER_API_URL) return JSONResponse({ rates: { TRY: 41 }, time_last_update_unix: 1766745942 });
    throw new TypeError('ECONNREFUSED');
  };
  const r = await fetchReference({ metal: 'gold', preferredSource: 'composite', fetchImpl: fetchImpl2 });
  check(r.status === 'ok' && r.candidates[0].sourceId === 'composite', 'preferred composite used');
  check(order2[0] === GOLD_API_URL, 'composite first: ' + order2[0]);
  close(r.value, 6000 * 41 / 31.1034768, 1e-6, 'composite value');

  const r2 = await fetchReference({ metal: 'silver', fetchImpl: async (u) => {
    if (u === PRIMARY_URL) return JSONResponse(SILVER_PRIMARY_BODY);
    throw new TypeError('ECONNREFUSED');
  } });
  check(r2.status === 'ok' && r2.value === 70.5, 'silver default unchanged');
  check(SOURCES.some((s) => s.id === '') && SOURCES.some((s) => s.id === 'custom'), 'SOURCES has auto and custom');
});

export { results, failures };
