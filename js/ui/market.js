// js/ui/market.js — market reference fetcher (lane M). Pure: no DOM globals, no fetch at module scope.
// Contract: stageC-seam.md section 6.

export const CROSS_CHECK_TOLERANCE = 0.01; // 1 %

export const METALS = ['silver', 'gold'];
const METAL_CURRENCY_KEY = { silver: 'xag_gram', gold: 'xau_gram' };
const METAL_TURKPIDYA_CATEGORY = { silver: 'silver', gold: 'gold' };

const PRIMARY_URL = 'https://raw.githubusercontent.com/MehmetAkgul/currency-api-tr/main/v1/currencies/try-full.json';
const MIRROR_URL = 'https://cdn.jsdelivr.net/gh/MehmetAkgul/currency-api-tr@main/v1/currencies/try-full.json';
const TURKPIDYA_URL_TEMPLATE = 'https://turkpidya.com/wp-json/turkpidya-data/v1/gold?category=';
const GOLD_API_URL_TEMPLATE = 'https://api.gold-api.com/price/';
const ER_API_URL = 'https://open.er-api.com/v6/latest/USD';

const CURRENCY_ATTRIBUTION = 'Data: MehmetAkgul/currency-api-tr (MIT License)';
const TURKPIDYA_URL_DEFAULT = 'https://turkpidya.com/gold-prices/';
const GOLD_ATTRIBUTION = 'Data: gold-api.com + open.er-api.com';
const OZ_TO_GRAM = 31.1034768;

// Ordered chain (seam section 6). id/label/attribution are display metadata;
// each candidate carries its own source-specific label and attribution.
export const SOURCES = [
  { id: 'currency-api-tr', label: 'currency-api-tr', attribution: CURRENCY_ATTRIBUTION, kind: 'direct' },
  { id: 'jsdelivr', label: 'jsdelivr', attribution: CURRENCY_ATTRIBUTION, kind: 'direct' },
  { id: 'turkpidya', label: 'Turkpidya', attribution: 'Data: Turkpidya', kind: 'direct' },
  { id: 'composite', label: 'composite', attribution: GOLD_ATTRIBUTION, kind: 'composite' },
];

function finiteNumber(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function truthyBoolean(v) { return typeof v === 'boolean' ? v : null; }

function mid(buy, sell) {
  const b = finiteNumber(buy);
  const s = finiteNumber(sell);
  if (b !== null && s !== null) return (b + s) / 2;
  if (b !== null) return b;
  if (s !== null) return s;
  return null;
}

// One attempt: fetch + parse. Never throws; returns { outcome, json? }.
async function attemptSource(url, doFetch, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const res = await doFetch(url, { signal: controller.signal });
    if (!res || typeof res !== 'object') return { outcome: 'network' };
    if (res.ok === false) return { outcome: 'http', status: res.status ?? null };
    let json = null;
    try {
      json = typeof res.json === 'function' ? await res.json() : JSON.parse(await res.text());
    } catch (err) {
      return { outcome: 'parse' };
    }
    if (json === null || typeof json !== 'object') return { outcome: 'parse' };
    return { outcome: 'ok', json };
  } catch (err) {
    return { outcome: timedOut ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

function parseCurrencyPayload(json, sourceId, currencyKey) {
  const row = json && json.try && json.try[currencyKey];
  if (!row || typeof row !== 'object') return null;
  const value = mid(row.bid, row.ask);
  if (value === null) return null;
  const staleFlag = truthyBoolean(row.stale) ?? truthyBoolean(row.is_stale) ?? truthyBoolean(json && json.is_stale);
  return {
    sourceId,
    label: typeof row.source === 'string' && row.source ? row.source : sourceId,
    attribution: CURRENCY_ATTRIBUTION,
    value,
    valueField: 'mid',
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
    staleFlag,
    delayMinutes: null,
    computed: false,
  };
}

function parseTurkpidyaPayload(json) {
  const prices = json && Array.isArray(json.prices) ? json.prices : null;
  if (!prices || prices.length === 0) return null;
  const entry = prices.find((p) => p && p.type === 'gumus') || prices[0];
  if (!entry || typeof entry !== 'object') return null;
  const value = mid(entry.buy, entry.sell);
  if (value === null) return null;
  const access = json.access && typeof json.access === 'object' ? json.access : null;
  const delayRaw = access ? access.delay_minutes : null;
  const delayMinutes = finiteNumber(delayRaw);
  const attr = json.attribution && typeof json.attribution === 'object' ? json.attribution : null;
  const url = typeof (attr && attr.url) === 'string' && attr.url ? attr.url : TURKPIDYA_URL_DEFAULT;
  return {
    sourceId: 'turkpidya',
    label: typeof entry.source === 'string' && entry.source ? entry.source : 'Turkpidya',
    attribution: { text: 'Data: Turkpidya', url },
    value,
    valueField: 'mid',
    updatedAt: typeof json.last_updated === 'string' ? json.last_updated : null,
    staleFlag: null,
    delayMinutes,
    computed: false,
  };
}

async function tryTurkpidya(doFetch, timeoutMs, url) {
  const a = await attemptSource(url, doFetch, timeoutMs);
  if (a.outcome !== 'ok') return { candidate: null, attempt: { sourceId: 'turkpidya', outcome: a.outcome } };
  const candidate = parseTurkpidyaPayload(a.json);
  if (!candidate) return { candidate: null, attempt: { sourceId: 'turkpidya', outcome: 'parse' } };
  return { candidate, attempt: { sourceId: 'turkpidya', outcome: 'ok' } };
}

async function parseComposite(doFetch, timeoutMs, metal) {
  // gold-api price (USD/oz) + er-api USD/TRY -> TL/g.
  const a = await attemptSource(GOLD_API_URL_TEMPLATE + (metal === 'gold' ? 'XAU' : 'XAG'), doFetch, timeoutMs);
  if (a.outcome !== 'ok') return { candidate: null, attempts: [{ sourceId: 'composite', outcome: a.outcome }] };
  const price = finiteNumber(a.json.price);
  const goldUpdated = typeof a.json.updatedAt === 'string' ? a.json.updatedAt : null;
  if (price === null) return { candidate: null, attempts: [{ sourceId: 'composite', outcome: 'parse' }] };

  const b = await attemptSource(ER_API_URL, doFetch, timeoutMs);
  if (b.outcome !== 'ok') return { candidate: null, attempts: [{ sourceId: 'composite', outcome: b.outcome }] };
  const tryRate = finiteNumber(b.json.rates && b.json.rates.TRY);
  const unix = finiteNumber(b.json.time_last_update_unix);
  if (tryRate === null || unix === null) return { candidate: null, attempts: [{ sourceId: 'composite', outcome: 'parse' }] };

  const value = price * tryRate / OZ_TO_GRAM;
  const goldMs = goldUpdated !== null && !Number.isNaN(Date.parse(goldUpdated)) ? Date.parse(goldUpdated) : null;
  const erMs = unix * 1000;
  let updatedAt;
  if (goldMs === null) updatedAt = new Date(erMs).toISOString();
  else if (erMs <= goldMs) updatedAt = new Date(erMs).toISOString();
  else updatedAt = goldUpdated;

  return {
    candidate: {
      sourceId: 'composite',
      label: 'composite',
      attribution: GOLD_ATTRIBUTION,
      value,
      valueField: 'composite',
      updatedAt,
      staleFlag: null,
      delayMinutes: null,
      computed: true,
    },
    attempts: [
      { sourceId: 'composite', outcome: 'ok' },
      { sourceId: 'composite', outcome: 'ok' },
    ],
  };
}

export async function fetchReference(options = {}) {
  const timeoutMs = typeof options.timeoutMs === 'number' ? options.timeoutMs : 8000;
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const doFetch = typeof options.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch;
  const metal = options.metal && METALS.includes(options.metal) ? options.metal : 'silver';
  const currencyKey = METAL_CURRENCY_KEY[metal];
  const turkpidyaUrl = TURKPIDYA_URL_TEMPLATE + METAL_TURKPIDYA_CATEGORY[metal];

  const attempts = [];
  let fetchedAt;
  try {
    fetchedAt = new Date(now()).toISOString();
  } catch (err) {
    fetchedAt = new Date().toISOString();
  }

  if (typeof doFetch !== 'function') {
    return {
      status: 'unavailable',
      value: null,
      candidates: [],
      crossCheck: { status: 'none', spreadPct: null },
      attempts: [{ sourceId: 'currency-api-tr', outcome: 'network' }],
      fetchedAt,
    };
  }

  // 1) currency-api-tr (primary)
  let chosen = null;
  {
    const a = await attemptSource(PRIMARY_URL, doFetch, timeoutMs);
    if (a.outcome === 'ok') {
      const c = parseCurrencyPayload(a.json, 'currency-api-tr', currencyKey);
      if (c) {
        chosen = c;
        attempts.push({ sourceId: 'currency-api-tr', outcome: 'ok' });
      } else {
        attempts.push({ sourceId: 'currency-api-tr', outcome: 'parse' });
      }
    } else {
      attempts.push({ sourceId: 'currency-api-tr', outcome: a.outcome });
    }
  }

  // 2) jsdelivr (alternate mirror of the same data)
  if (!chosen) {
    const a = await attemptSource(MIRROR_URL, doFetch, timeoutMs);
    if (a.outcome === 'ok') {
      const c = parseCurrencyPayload(a.json, 'jsdelivr', currencyKey);
      if (c) {
        chosen = c;
        attempts.push({ sourceId: 'jsdelivr', outcome: 'ok' });
      } else {
        attempts.push({ sourceId: 'jsdelivr', outcome: 'parse' });
      }
    } else {
      attempts.push({ sourceId: 'jsdelivr', outcome: a.outcome });
    }
  }

  // 3) turkpidya
  if (!chosen) {
    const r = await tryTurkpidya(doFetch, timeoutMs, turkpidyaUrl);
    attempts.push(r.attempt);
    if (r.candidate) chosen = r.candidate;
  }

  // 4) composite (gold-api + er-api)
  if (!chosen) {
    const r = await parseComposite(doFetch, timeoutMs, metal);
    for (const a of r.attempts) attempts.push(a);
    if (r.candidate) chosen = r.candidate;
  }

  if (!chosen) {
    return {
      status: 'unavailable',
      value: null,
      candidates: [],
      crossCheck: { status: 'none', spreadPct: null },
      attempts,
      fetchedAt,
    };
  }

  const chosenIsCurrency = chosen.sourceId === 'currency-api-tr' || chosen.sourceId === 'jsdelivr';

  if (chosenIsCurrency) {
    // Cross-check partner: turkpidya only — never the mirror.
    const r = await tryTurkpidya(doFetch, timeoutMs, turkpidyaUrl);
    attempts.push(r.attempt);
    const partner = r.candidate;
    if (!partner) {
      return {
        status: 'ok',
        value: chosen.value,
        candidates: [chosen],
        crossCheck: { status: 'single', spreadPct: null },
        attempts,
        fetchedAt,
      };
    }
    const spread = Math.abs(chosen.value - partner.value) / chosen.value;
    const agree = spread <= CROSS_CHECK_TOLERANCE;
    return {
      status: agree ? 'ok' : 'disagree',
      value: agree ? chosen.value : null,
      candidates: [chosen, partner],
      crossCheck: { status: agree ? 'agree' : 'disagree', spreadPct: spread },
      attempts,
      fetchedAt,
    };
  }

  // Chosen is turkpidya / composite: no partner by contract.
  return {
    status: 'ok',
    value: chosen.value,
    candidates: [chosen],
    crossCheck: { status: 'single', spreadPct: null },
    attempts,
    fetchedAt,
  };
}

// Thin: never exported; kept private to avoid accidental duplicate export.
