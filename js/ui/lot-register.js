/**
 * js/ui/lot-register.js — pure lot-register helper (SPEC §11.5 / §11.8).
 *
 * No DOM, no imports: returns plain data only. Rows are `ledger.lots` sorted
 * cheapest-first (rate asc, index asc). `band` is resolved by lot `index`
 * membership in `buckets.low/mid/high.lots`; the boundary rule
 * (rate < heldAvgRate - edge ? 'low' : rate > heldAvgRate + edge ? 'high' : 'mid')
 * is the fallback when the index is absent from every band's lots list.
 */

function toFiniteNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function buildIndexBandMap(buckets) {
  const map = new Map();
  if (!buckets || typeof buckets !== 'object') return map;
  for (const band of ['low', 'mid', 'high']) {
    const view = buckets[band];
    if (!view || !Array.isArray(view.lots)) continue;
    for (const lot of view.lots) {
      if (!lot || lot.index == null) continue;
      const i = Number(lot.index);
      if (Number.isFinite(i)) map.set(i, band);
    }
  }
  return map;
}

export function bandOfLot(...args) {
  let index = undefined;
  let rate;
  let buckets = null;
  if (args.length >= 1 && args[0] && typeof args[0] === 'object') {
    const lot = args[0];
    index = lot.index;
    rate = Number(lot.rate);
    buckets = args[1];
  } else if (args.length >= 3) {
    index = args[0];
    rate = Number(args[1]);
    buckets = args[2];
  } else {
    rate = Number(args[0]);
    buckets = args[1];
  }

  if (index !== undefined && index !== null) {
    const map = buildIndexBandMap(buckets);
    const i = Number(index);
    if (Number.isFinite(i) && map.has(i)) return map.get(i);
  }

  if (buckets && typeof buckets === 'object') {
    const avg = Number(buckets.heldAvgRate);
    const edge = Number(buckets.edge);
    if (Number.isFinite(avg) && Number.isFinite(edge) && Number.isFinite(rate)) {
      if (rate < avg - edge) return 'low';
      if (rate > avg + edge) return 'high';
      return 'mid';
    }
  }
  return 'mid';
}

export function buildLotRegister(ledger, buckets) {
  try {
    if (!ledger || typeof ledger !== 'object') return [];
    const lots = Array.isArray(ledger.lots) ? ledger.lots : null;
    if (!lots || lots.length === 0) return [];

    const rows = [];
    for (const lot of lots) {
      if (!lot || typeof lot !== 'object') continue;
      const index = Number(lot.index);
      const rate = Number(lot.rate);
      const bought = Number(lot.grams != null ? lot.grams : (lot.bought != null ? lot.bought : 0));
      const held = Number(lot.held != null ? lot.held : 0);
      const consumed = lot.consumed != null ? Number(lot.consumed) : (bought - held);
      const heldCost = (Number.isFinite(held) ? held : 0) * (Number.isFinite(rate) ? rate : 0);
      rows.push({
        index: Number.isFinite(index) ? index : 0,
        rate: Number.isFinite(rate) ? rate : 0,
        bought: Number.isFinite(bought) ? bought : 0,
        consumed: Number.isFinite(consumed) ? consumed : 0,
        held: Number.isFinite(held) ? held : 0,
        heldCost,
        band: bandOfLot(Number.isFinite(index) ? index : 0, Number.isFinite(rate) ? rate : 0, buckets),
      });
    }

    rows.sort((a, b) => (a.rate - b.rate) || (a.index - b.index));
    return rows;
  } catch {
    return [];
  }
}

export default buildLotRegister;
