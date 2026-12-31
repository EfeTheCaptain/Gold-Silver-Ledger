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
  if (Math.abs(Number(a) - Number(e)) > tol) {
    throw new Error(`${msg}: actual=${a}, expected=${e}, diff=${Math.abs(Number(a) - Number(e))}`);
  }
}

const JSONResponse = (body, ok = true, status = 200) => ({
  ok,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
});

const PRIMARY_URL = 'https://raw.githubusercontent.com/MehmetAkgul/currency-api-tr/main/v1/currencies/try-full.json';
const MIRROR_URL = 'https://cdn.jsdelivr.net/gh/MehmetAkgul/currency-api-tr@main/v1/currencies/try-full.json';
const TURKPIDYA_URL = 'https://turkpidya.com/wp-json/turkpidya-data/v1/gold?category=silver';
const GOLD_API_URL = 'https://api.gold-api.com/price/XAG';
const ER_API_URL = 'https://open.er-api.com/v6/latest/USD';

const SILVER_ROW = { bid: 70.5353, ask: 70.5353, source: 'fawaz', updated_at: '2026-12-26T09:13:40.013Z', stale: false };
const PRIMARY_BODY = {
  date: '2026-12-26',
  updated_at: '2026-12-26T09:13:42.910Z',
  is_stale: true,
  sources: ['tcmb', 'truncgil', 'fawaz', 'nbg', 'cbu', 'frankfurter'],
  try: {
    usd: { bid: 51.4565, ask: 51.5492, source: 'tcmb', updated_at: '2026-12-26T09:13:40.013Z', stale: false },
    xag_gram: SILVER_ROW,
  },
};

const TURKPIDYA_BODY = {
  source: 'BigPara (named instrument buy/sell quotes)',
  currency: 'TRY',
  price_date: '2026-12-26',
  count: 1,
  prices: [{
    type: 'gumus',
    name_tr: 'Gümüş (gram)',
    name_en: 'Silver (per gram)',
    category: 'silver',
    buy: 70.78,
    sell: 70.89,
    change_percent: 0.01,
    weight_grams: 1,
    purity: 99.9,
    source: 'BigPara',
  }],
  last_updated: '2026-12-26T14:15:04+03:00',
  access: { tier: 'keyless', delay_minutes: 20, cache_seconds: 1200 },
  attribution: {
    text: 'Data: Turkpidya',
    url: 'https://turkpidya.com/gold-prices/?utm_source=api&utm_medium=credit&utm_campaign=gold',
  },
};

function fetchMap(map) {
  return async (url) => {
    const hit = map[url];
    if (!hit) throw new TypeError('ECONNREFUSED: ' + url);
    return typeof hit === 'function' ? hit(url) : hit;
  };
}

const refuse = () => Promise.reject(new TypeError('ECONNREFUSED'));
const http500 = () => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}), text: () => Promise.resolve('') });

// 1) happy path: primary answers; per-value stale=false beats top-level is_stale=true
await group('happy path: primary ok, per-value stale wins, verbatim updated_at', async () => {
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: JSONResponse(PRIMARY_BODY),
    [TURKPIDYA_URL]: JSONResponse(TURKPIDYA_BODY),
  }) });
  check(r.status === 'ok', 'status=' + r.status);
  check(Math.abs(r.value - 70.5353) < 1e-9, 'value=' + r.value);
  check(r.candidates.length === 2, 'candidates=' + r.candidates.length);
  check(r.candidates[0].sourceId === 'currency-api-tr', 'sourceId=' + r.candidates[0].sourceId);
  check(r.candidates[0].updatedAt === SILVER_ROW.updated_at, 'updatedAt=' + r.candidates[0].updatedAt);
  check(r.candidates[0].staleFlag === false, 'staleFlag=' + r.candidates[0].staleFlag);
  check(r.candidates[0].valueField === 'mid', 'valueField=' + r.candidates[0].valueField);
  check(r.crossCheck.status === 'agree', 'crossCheck=' + r.crossCheck.status);
  check(r.attempts[0].sourceId === 'currency-api-tr' && r.attempts[0].outcome === 'ok', 'attempts[0]');
});

// 2) primary refuses -> mirror/Turkpidya used, attempts[0].outcome recorded, attribution matches
await group('primary refuses -> fallback used, attempts[0].outcome recorded, attribution matches', async () => {
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: refuse,
    [MIRROR_URL]: JSONResponse(PRIMARY_BODY),
    [TURKPIDYA_URL]: JSONResponse(TURKPIDYA_BODY),
  }) });
  check(r.status === 'ok', 'status=' + r.status);
  check(r.attempts[0].outcome === 'network', 'attempts[0].outcome=' + r.attempts[0].outcome);
  const used = r.candidates[0].sourceId;
  check(used === 'jsdelivr' || used === 'turkpidya', 'used=' + used);
  check(Math.abs(r.value - (used === 'jsdelivr' ? 70.5353 : 70.835)) < 1e-9, 'value=' + r.value);
  if (used === 'jsdelivr') {
    check(r.candidates[0].attribution === 'Data: MehmetAkgul/currency-api-tr (MIT License)', 'attribution=' + r.candidates[0].attribution);
  } else {
    check(r.candidates[0].attribution.text === 'Data: Turkpidya', 'attribution=' + r.candidates[0].attribution);
  }
  check(r.attempts.some((a) => a.outcome !== 'ok'), 'failed attempt recorded');
});

// 3) Turkpidya-only
await group('Turkpidya-only: delayMinutes 20, staleFlag null, value 70.835', async () => {
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: refuse,
    [MIRROR_URL]: refuse,
    [TURKPIDYA_URL]: JSONResponse(TURKPIDYA_BODY),
  }) });
  check(r.status === 'ok', 'status=' + r.status);
  check(Math.abs(r.value - 70.835) < 1e-9, 'value=' + r.value);
  check(r.candidates[0].sourceId === 'turkpidya', 'sourceId=' + r.candidates[0].sourceId);
  check(r.candidates[0].delayMinutes === 20, 'delayMinutes=' + r.candidates[0].delayMinutes);
  check(r.candidates[0].staleFlag === null, 'staleFlag=' + r.candidates[0].staleFlag);
  check(r.candidates[0].updatedAt === TURKPIDYA_BODY.last_updated, 'updatedAt');
  check(r.candidates[0].attribution.text === 'Data: Turkpidya', 'attribution.text');
  check(typeof r.candidates[0].attribution.url === 'string' && r.candidates[0].attribution.url.includes('turkpidya.com'), 'attribution.url');
  check(r.crossCheck.status === 'single', 'crossCheck=' + r.crossCheck.status);
});

// 4) all sources failing -> unavailable, value null, zero candidates, no throw
await group('all sources failing -> unavailable, no throw, no candidates', async () => {
  let threw = false;
  let r;
  try {
    r = await fetchReference({ fetchImpl: fetchMap({
      [PRIMARY_URL]: refuse,
      [MIRROR_URL]: refuse,
      [TURKPIDYA_URL]: refuse,
      [GOLD_API_URL]: refuse,
      [ER_API_URL]: refuse,
    }) });
  } catch (err) {
    threw = true;
    r = null;
  }
  check(!threw, 'threw');
  check(r.status === 'unavailable', 'status=' + r.status);
  check(r.value === null, 'value=' + r.value);
  check(r.candidates.length === 0, 'candidates=' + r.candidates.length);
  check(r.crossCheck.status === 'none', 'crossCheck=' + r.crossCheck.status);
  check(r.attempts.length >= 3, 'attempts=' + r.attempts.length);
});

// 5) cross-check agreement 0.3% apart -> ok, agree, value = chosen
await group('cross-check agreement 0.3% apart -> ok + agree', async () => {
  const body = { ...PRIMARY_BODY, try: { xag_gram: { ...SILVER_ROW, bid: 70.5353, ask: 70.5353 } } };
  const tp = { ...TURKPIDYA_BODY, prices: [{ ...TURKPIDYA_BODY.prices[0], buy: 70.76, sell: 70.76 }] };
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: JSONResponse(body),
    [TURKPIDYA_URL]: JSONResponse(tp),
  }) });
  check(r.status === 'ok', 'status=' + r.status);
  check(r.crossCheck.status === 'agree', 'crossCheck=' + r.crossCheck.status);
  check(Math.abs(r.value - 70.5353) < 1e-9, 'value=' + r.value);
  check(r.candidates.length === 2, 'candidates=' + r.candidates.length);
});

// 6) cross-check disagreement 5% apart -> disagree, value null, both candidates
await group('cross-check disagreement 5% apart -> disagree, value null, both listed', async () => {
  const tp = { ...TURKPIDYA_BODY, prices: [{ ...TURKPIDYA_BODY.prices[0], buy: 74.5, sell: 74.5 }] };
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: JSONResponse(PRIMARY_BODY),
    [TURKPIDYA_URL]: JSONResponse(tp),
  }) });
  check(r.status === 'disagree', 'status=' + r.status);
  check(r.value === null, 'value=' + r.value);
  check(r.crossCheck.status === 'disagree', 'crossCheck=' + r.crossCheck.status);
  check(r.candidates.length === 2, 'candidates=' + r.candidates.length);
  check(r.candidates[0].sourceId === 'currency-api-tr', 'cand[0]=' + r.candidates[0].sourceId);
  check(r.candidates[1].sourceId === 'turkpidya', 'cand[1]=' + r.candidates[1].sourceId);
  check(Math.abs(r.crossCheck.spreadPct - (74.5 - 70.5353) / 70.5353) < 1e-12, 'spreadPct=' + r.crossCheck.spreadPct);
});

// 7) silver row staler than FX row -> silver candidate carries silver row's own updated_at/source
await group('silver row staler than FX row -> silver updated_at/source verbatim', async () => {
  const body = {
    ...PRIMARY_BODY,
    try: {
      usd: { bid: 51.4565, ask: 51.5492, source: 'tcmb', updated_at: '2026-12-26T09:13:40.013Z', stale: false },
      xag_gram: { bid: 70.5353, ask: 70.5353, source: 'fawaz', updated_at: '2026-12-26T03:00:00.000Z', stale: true },
    },
  };
  const tp = { ...TURKPIDYA_BODY, prices: [{ ...TURKPIDYA_BODY.prices[0], buy: 70.80, sell: 70.80 }] };
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: JSONResponse(body),
    [TURKPIDYA_URL]: JSONResponse(tp),
  }) });
  check(r.status === 'ok', 'status=' + r.status);
  check(r.candidates[0].updatedAt === '2026-12-26T03:00:00.000Z', 'updatedAt=' + r.candidates[0].updatedAt);
  check(r.candidates[0].sourceId === 'currency-api-tr', 'sourceId=' + r.candidates[0].sourceId);
  check(r.candidates[0].staleFlag === true, 'staleFlag=' + r.candidates[0].staleFlag);
  check(r.candidates[0].label === 'fawaz', 'label=' + r.candidates[0].label);
});

// 8) 500 responses recorded as failed attempts, not thrown
await group('500 responses recorded as failed attempts, no throw', async () => {
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: http500,
    [MIRROR_URL]: http500,
    [TURKPIDYA_URL]: http500,
    [GOLD_API_URL]: http500,
    [ER_API_URL]: http500,
  }) });
  check(r.status === 'unavailable', 'status=' + r.status);
  check(r.candidates.length === 0, 'candidates=' + r.candidates.length);
  check(r.attempts.every((a) => a.outcome === 'http'), 'outcomes=' + JSON.stringify(r.attempts));
  check(r.attempts[0].outcome === 'http', 'attempts[0]=' + r.attempts[0].outcome);
});

// 9) non-JSON body recorded as parse failure, not thrown
await group('non-JSON body recorded as parse failure, no throw', async () => {
  const nonJson = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('bad json')), text: () => Promise.resolve('<html>') });
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: nonJson,
    [MIRROR_URL]: nonJson,
    [TURKPIDYA_URL]: nonJson,
    [GOLD_API_URL]: nonJson,
    [ER_API_URL]: nonJson,
  }) });
  check(r.status === 'unavailable', 'status=' + r.status);
  check(r.candidates.length === 0, 'candidates=' + r.candidates.length);
  check(r.attempts[0].outcome === 'parse', 'attempts[0]=' + r.attempts[0].outcome);
});

// 10) mirror fallback records primary failure and mirror success
await group('mirror fallback keeps attempts[0] network and attempts[1] ok', async () => {
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: refuse,
    [MIRROR_URL]: JSONResponse(PRIMARY_BODY),
    [TURKPIDYA_URL]: JSONResponse(TURKPIDYA_BODY),
  }) });
  check(r.attempts[0].sourceId === 'currency-api-tr', 'a0=' + JSON.stringify(r.attempts[0]));
  check(r.attempts[1].sourceId === 'jsdelivr' && r.attempts[1].outcome === 'ok', 'a1=' + JSON.stringify(r.attempts[1]));
  check(r.candidates[0].sourceId === 'jsdelivr', 'cand0=' + r.candidates[0].sourceId);
});

await group('composite fallback used when all currency/Turkpidya unreachable', async () => {
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: refuse,
    [MIRROR_URL]: refuse,
    [TURKPIDYA_URL]: refuse,
    [GOLD_API_URL]: JSONResponse({ price: 42.91, updatedAt: '2026-12-26T09:00:00.000Z' }),
    [ER_API_URL]: JSONResponse({ rates: { TRY: 51.417 }, time_last_update_unix: 1766745942 }),
  }) });
  check(r.status === 'ok', 'status=' + r.status);
  check(r.candidates.length === 1, 'candidates=' + r.candidates.length);
  check(r.candidates[0].sourceId === 'composite', 'sourceId=' + r.candidates[0].sourceId);
  check(r.candidates[0].computed === true, 'computed=' + r.candidates[0].computed);
  check(r.candidates[0].attribution === 'Data: gold-api.com + open.er-api.com', 'attribution');
  check(r.value === 42.91 * 51.417 / 31.1034768, 'value=' + r.value);
});

// 12) all-404: not an error dialog, no throw, unavailable
await group('all 404s -> unavailable, no throw', async () => {
  const all404 = () => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}), text: () => Promise.resolve('') });
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: all404,
    [MIRROR_URL]: all404,
    [TURKPIDYA_URL]: all404,
    [GOLD_API_URL]: all404,
    [ER_API_URL]: all404,
  }) });
  check(r.status === 'unavailable', 'status=' + r.status);
  check(r.value === null, 'value=' + r.value);
  check(r.candidates.length === 0, 'candidates=' + r.candidates.length);
  check(r.attempts.every((a) => a.outcome === 'http'), 'outcomes=' + JSON.stringify(r.attempts));
});

// 11) mirror never used as cross-check partner
await group('mirror never used as cross-check partner', async () => {
  const r = await fetchReference({ fetchImpl: fetchMap({
    [PRIMARY_URL]: refuse,
    [MIRROR_URL]: JSONResponse(PRIMARY_BODY),
    [TURKPIDYA_URL]: JSONResponse({ ...TURKPIDYA_BODY, prices: [{ ...TURKPIDYA_BODY.prices[0], buy: 74.5, sell: 74.5 }] }),
  }) });
  check(r.status === 'disagree', 'status=' + r.status);
  check(r.value === null, 'value=' + r.value);
  check(r.candidates.length === 2, 'candidates=' + r.candidates.length);
  check(r.candidates[0].sourceId === 'jsdelivr', 'cand0=' + r.candidates[0].sourceId);
  check(r.candidates[1].sourceId === 'turkpidya', 'cand1=' + r.candidates[1].sourceId);
});

export { results, failures };
