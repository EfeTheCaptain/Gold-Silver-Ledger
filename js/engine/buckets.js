/**
 * js/engine/buckets.js — LOW/MID/HIGH split of held grams around heldAvgRate.
 *
 * Pure: imports only js/engine/lofo.js, no browser globals.
 */

import { allocate } from './lofo.js';

function asLedger(input) {
  if (Array.isArray(input)) return allocate(input);
  if (input && typeof input === 'object') {
    if (input.heldByBuy instanceof Map || Array.isArray(input.lots)) return input;
    if (Array.isArray(input.rows)) return allocate(input.rows);
  }
  throw new TypeError('computeBuckets: ledger result or rows required');
}

function avgRateOf(b) { return b.grams === 0 ? 0 : b.cost / b.grams; }

export function computeBuckets(ledgerInput, edge = 8) {
  const ledger = asLedger(ledgerInput);
  const edgeValue = Number(edge);
  if (!Number.isFinite(edgeValue)) {
    throw new TypeError('computeBuckets: edge must be a finite number');
  }

  const heldAvgRate = Number(ledger.heldAvgRate);
  const heldByBuy = ledger.heldByBuy;
  if (!(heldByBuy instanceof Map)) {
    throw new TypeError('computeBuckets: ledger result missing heldByBuy');
  }
  if (!Array.isArray(ledger.rows)) {
    throw new TypeError('computeBuckets: ledger result must include original rows');
  }

  const rateByIndex = new Map();
  for (let i = 0; i < ledger.rows.length; i++) {
    const row = ledger.rows[i];
    if (row && row.kind === 'buy') {
      // Map by source row index: heldByBuy keys are source indices.
    }
  }
  // heldByBuy keys are positions in the original rows array (source indices). Rebuild rate lookup by scanning rows.
  const rows = ledger.rows;
  // heldByBuy keys may be numeric source indices; map them to rates via rows[key].
  // (allocate stores row indices into the original array, so rows[index] is the buy.)
  const rates = rows.map((r) => (r ? Number(r.rate) : NaN));

  const bands = {
    low: { grams: 0, cost: 0, lots: [] },
    mid: { grams: 0, cost: 0, lots: [] },
    high: { grams: 0, cost: 0, lots: [] },
  };

  for (const [index, held] of heldByBuy) {
    const h = Number(held);
    if (!Number.isFinite(h) || h <= 0) continue;
    const rate = rates[Number(index)];
    if (!Number.isFinite(rate)) continue;
    let band;
    if (rate < heldAvgRate - edgeValue) band = 'low';
    else if (rate > heldAvgRate + edgeValue) band = 'high';
    else band = 'mid';
    bands[band].grams += h;
    bands[band].cost += h * rate;
    bands[band].lots.push({ index: Number(index), rate, grams: h });
  }

  const bandLimits = (b) => {
    if (b.lots.length === 0) return { minRate: null, maxRate: null };
    let minRate = b.lots[0].rate;
    let maxRate = b.lots[0].rate;
    for (const lot of b.lots) {
      if (lot.rate < minRate) minRate = lot.rate;
      if (lot.rate > maxRate) maxRate = lot.rate;
    }
    return { minRate, maxRate };
  };
  const bandView = (b) => {
    const lim = bandLimits(b);
    return {
      grams: b.grams,
      avgRate: avgRateOf(b),
      lots: b.lots,
      minRate: lim.minRate,
      maxRate: lim.maxRate,
    };
  };
  const totalGrams = Number(ledger.gramsHeld);
  const sumGrams = bands.low.grams + bands.mid.grams + bands.high.grams;

  const lowView = bandView(bands.low);
  const midView = bandView(bands.mid);
  const highView = bandView(bands.high);

  return {
    edge: edgeValue,
    heldAvgRate,
    low: lowView,
    mid: midView,
    high: highView,
    sumEqualsHeld: Math.abs(sumGrams - totalGrams) <= 1e-9,
    // aliases
    buckets: {
      low: { ...lowView, lots: [...lowView.lots] },
      mid: { ...midView, lots: [...midView.lots] },
      high: { ...highView, lots: [...highView.lots] },
    },
  };
}

export { computeBuckets as computeBands };
export { computeBuckets as buckets };
export default computeBuckets;
