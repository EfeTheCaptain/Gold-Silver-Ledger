/**
 * js/engine/figures.js — derived figures from a ledger (or rows).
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
  throw new TypeError('figures: ledger result or rows required');
}

export function computeFigures(input) {
  const ledger = asLedger(input);
  const gramsBought = Number(ledger.gramsBought);
  const gramsSold = Number(ledger.gramsSold);
  const gramsHeld = Number(ledger.gramsHeld);
  const totalCost = Number(ledger.totalCost);
  const totalRevenue = Number(ledger.totalRevenue);
  const heldCost = Number(ledger.heldCost);
  const heldAvgRate = Number(ledger.heldAvgRate);
  const realised = Number(ledger.realised);
  const avgBuyRateAll = gramsBought > 0 ? totalCost / gramsBought : 0;

  if (!Number.isFinite(gramsHeld) || !Number.isFinite(heldAvgRate) ||
      !Number.isFinite(totalRevenue) || !Number.isFinite(totalCost) || !Number.isFinite(realised) ||
      !Number.isFinite(heldCost)) {
    throw new TypeError('computeFigures: ledger figures must be finite numbers');
  }

  const unrealisedAt = (rate) => (Number(rate) - heldAvgRate) * gramsHeld;
  const allInAt = (rate) => totalRevenue + gramsHeld * Number(rate) - totalCost;
  const breakEvenRate = gramsHeld > 0 ? (totalCost - totalRevenue) / gramsHeld : 0;

  const sensitivity = (rates) => {
    if (!Array.isArray(rates)) throw new TypeError('sensitivity: rates must be an array');
    return rates.map((rate) => {
      const r = Number(rate);
      if (!Number.isFinite(r)) throw new TypeError('sensitivity: rates must be finite numbers');
      return { rate: r, unrealised: unrealisedAt(r), allIn: allInAt(r) };
    });
  };

  const totals = { gramsBought, gramsSold, gramsHeld, totalCost, totalRevenue };

  return {
    ledger,
    totals,
    gramsBought,
    gramsSold,
    gramsHeld,
    totalCost,
    totalRevenue,
    avgBuyRateAll,
    heldCost,
    heldAvgRate,
    realised,
    unrealisedAt,
    allInAt,
    breakEvenRate,
    sensitivity,
    identity(rate) {
      const r = unrealisedAt(rate);
      return Math.abs(realised + r - allInAt(rate));
    },
  };
}

export { computeFigures as deriveFigures };
export { computeFigures as figures };
export { computeFigures as computeAllFigures };
export default computeFigures;
