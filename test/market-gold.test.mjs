import { fetchReference } from '../js/ui/market.js';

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

async function groupAsync(name, fn) { await group(name, fn); }

function check(cond, msg) { if (!cond) throw new Error(msg); }
function close(a, e, tol, msg) {
  if (Math.abs(Number(a) - Number(e)) > tol) throw new Error(`${msg}: actual=${a}, expected=${e}, diff=${Math.abs(Number(a) - Number(e))}`);
}

const JSONResponse = (body, ok = true, status = 200) => ({
  ok,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
});

const PRIMARY_URL = 'https://raw.githubusercontent.com/MehmetAkgul/currency-api-tr/main/v1/currencies/try-full.json';
const MIRROR_URL = 'https://cdn.jsdelivr.net/gh/MehmetAkgul/currency-api-tr@main/v1/currencies/try-full.json';
const TURKPIDYA_GOLD_URL = 'https://turkpidya.com/wp-json/turkpidya-data/v1/gold?category=gold';
const GOLD_API_URL = 'https://api.gold-api.com/price/XAU';
const ER_API_URL = 'https://open.er-api.com/v6/latest/USD';

const SILVER_ROW = { bid: 70.5353, ask: 70.5353, source: 'fawaz', updated_at: '2026-12-26T09:13:40.013Z', stale: false };
const SILVER_PRIMARY_BODY = { date: '2026-12-26', try: { xag_gram: SILVER_ROW } };

const GOLD_ROW = { bid: 5895.43, ask: 5896.49, source: 'truncgil', updated_at: '2026-12-30T14:51:42.170Z', stale: false };
const GOLD_PRIMARY_BODY = { date: '2026-12-30', try: { xau_gram: GOLD_ROW } };

const GOLD_TP_EMPTY = { prices: [] };
const GOLD_API_OK = { price: 6000, updatedAt: '2026-12-30T10:00:00Z' };
const ER_OK = { rates: { TRY: 41 }, time_last_update_unix: 1766745942 };

function fetchMap(map) {
  return async (url) => {
    const hit = map[url];
    if (!hit) throw new TypeError('ECONNREFUSED: ' + url);
    return typeof hit === 'function' ? hit(url) : hit;
  };
}

const refuse = () => Promise.reject(new TypeError('ECONNREFUSED'));
const http404 = () => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}), text: () => Promise.resolve('') });

// 1) gold primary ok
await group('gold primary ok: status ok, value mid, sourceId currency-api-tr, attribution MIT', async () => {
  const r = await fetchReference({ metal: 'gold', fetchImpl: fetchMap({ [PRIMARY_URL]: JSONResponse(GOLD_PRIMARY_BODY) }) });
  check(r.status === 'ok', 'status=' + r.status);
  close(r.value, (5895.43 + 5896.49) / 2, 1e-9, 'value');
  check(r.candidates.length === 1, 'cands=' + r.candidates.length);
  check(r.candidates[0].sourceId === 'currency-api-tr', 'sourceId=' + r.candidates[0].sourceId);
  check(r.candidates[0].attribution === 'Data: MehmetAkgul/currency-api-tr (MIT License)', 'attribution=' + r.candidates[0].attribution);
  check(r.crossCheck.status === 'single', 'crossCheck=' + r.crossCheck.status);
});

// 2) gold primary 404 -> mirror ok
await group('gold primary 404 -> mirror ok, sourceId jsdelivr', async () => {
  const r = await fetchReference({ metal: 'gold', fetchImpl: fetchMap({ [PRIMARY_URL]: http404, [MIRROR_URL]: JSONResponse(GOLD_PRIMARY_BODY) }) });
  check(r.status === 'ok', 'status=' + r.status);
  check(r.candidates.length === 1, 'cands=' + r.candidates.length);
  check(r.candidates[0].sourceId === 'jsdelivr', 'sourceId=' + r.candidates[0].sourceId);
  close(r.value, (5895.43 + 5896.49) / 2, 1e-9, 'value');
  check(r.candidates[0].attribution === 'Data: MehmetAkgul/currency-api-tr (MIT License)', 'attribution=' + r.candidates[0].attribution);
});

// 3) gold turkpidya prices [] -> falls through composite
await group('gold turkpidya prices [] -> falls through composite', async () => {
  const r = await fetchReference({ metal: 'gold', fetchImpl: fetchMap({
    [TURKPIDYA_GOLD_URL]: JSONResponse(GOLD_TP_EMPTY),
    [GOLD_API_URL]: JSONResponse(GOLD_API_OK),
    [ER_API_URL]: JSONResponse(ER_OK),
  }) });
  check(r.status === 'ok', 'status=' + r.status);
  check(r.candidates.length === 1, 'cands=' + r.candidates.length);
  check(r.candidates[0].sourceId === 'composite', 'sourceId=' + r.candidates[0].sourceId);
  check(r.candidates[0].computed === true, 'computed=' + r.candidates[0].computed);
  close(r.value, 6000 * 41 / 31.1034768, 1e-6, 'value');
  check(r.attempts.some((a) => a.sourceId === 'turkpidya' && a.outcome === 'parse'), 'turkpidya parse attempt missing');
});

// 4) all gold sources fail
await group('gold all sources fail -> unavailable, no throw', async () => {
  let threw = false;
  let r;
  try {
    r = await fetchReference({ metal: 'gold', fetchImpl: refuse });
  } catch (err) {
    threw = true;
  }
  check(!threw, 'threw');
  check(r.status === 'unavailable', 'status=' + r.status);
  check(r.value === null, 'value=' + r.value);
  check(r.candidates.length === 0, 'cands=' + r.candidates.length);
  check(r.crossCheck.status === 'none', 'crossCheck=' + r.crossCheck.status);
});

// 5) silver unchanged: no metal / silver / bogus all hit silver payload first
await group('silver unchanged: no metal / silver / bogus all hit silver payload first', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url === PRIMARY_URL) return JSONResponse(SILVER_PRIMARY_BODY);
    throw new TypeError('ECONNREFUSED: ' + url);
  };
  for (const opts of [{}, { metal: 'silver' }, { metal: 'bogus' }]) {
    urls.length = 0;
    const r = await fetchReference(Object.assign({}, opts, { fetchImpl }));
    check(r.status === 'ok', 'status=' + r.status + ' opts=' + JSON.stringify(opts));
    check(r.candidates.length === 1, 'cands=' + r.candidates.length);
    check(r.candidates[0].sourceId === 'currency-api-tr', 'sourceId=' + r.candidates[0].sourceId);
    check(r.candidates[0].valueField === 'mid', 'valueField=' + r.candidates[0].valueField);
    close(r.value, 70.5353, 1e-9, 'value');
    check(urls.length > 0 && urls[0] === PRIMARY_URL, 'first url=' + urls[0]);
    check(!urls.includes(TURKPIDYA_GOLD_URL) && !urls.includes(GOLD_API_URL), 'gold url hit: ' + urls.join(','));
  }
});

export { results, failures };
