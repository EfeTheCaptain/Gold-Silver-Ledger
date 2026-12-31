/**
 * js/engine/lofo.js — pure LOFO (lowest-cost-first-out) silver ledger allocation.
 *
 * CHEAPEST grams are consumed by sales first, so the grams still held are the ones
 * bought at the highest rates. For each buy row:
 *
 *   higher(r) = Σ grams[j] over buy rows j where
 *                   rate[j] > rate[r]
 *               OR (rate[j] == rate[r] AND index[j] > index[r])   # later row loses the tie
 *   held[r] = 0                                   if rate[r] <= 0
 *           = MAX(0, MIN(bought[r], heldTotal - higher(r)))          otherwise
 *
 *   heldTotal = totalBought - totalSold
 *
 * Row order is the tie-breaker; nothing is sorted. `date` (and any other field) is
 * ignored entirely.
 *
 * Pure: no imports, no browser globals.
 */

function toNumber(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function normalizeRows(rows) {
  if (!Array.isArray(rows)) {
    throw new TypeError('allocate(rows): rows must be an array');
  }
  return rows.map((row, index) => {
    if (row === null || typeof row !== 'object') {
      throw new TypeError(`allocate: row ${index} is not an object`);
    }
    if (row.kind !== 'buy' && row.kind !== 'sell') {
      throw new TypeError(`allocate: row ${index} has invalid kind "${row.kind}"`);
    }
    const grams = Number(row.grams);
    const rate = Number(row.rate);
    if (!Number.isFinite(grams) || grams < 0) {
      throw new TypeError(`allocate: row ${index} has invalid grams`);
    }
    if (!Number.isFinite(rate)) {
      throw new TypeError(`allocate: row ${index} has invalid rate`);
    }
    return {
      sourceIndex: index,
      id: row.id != null ? row.id : null,
      kind: row.kind,
      grams,
      rate,
      sheetRow: row.sheetRow != null ? row.sheetRow : null,
      date: row.date, // ignored
      original: row,
    };
  });
}

export function allocate(rows) {
  const norm = normalizeRows(rows);

  // Totals.
  let gramsBought = 0;
  let gramsSold = 0;
  let totalCost = 0;
  let totalRevenue = 0;
  for (const r of norm) {
    if (r.kind === 'buy') {
      gramsBought += r.grams;
      totalCost += r.grams * r.rate;
    } else {
      gramsSold += r.grams;
      totalRevenue += r.grams * r.rate;
    }
  }
  const heldTotal = gramsBought - gramsSold;

  // Buy lots in row order.
  const buys = norm
    .map((r, i) => (r.kind === 'buy' ? { rowIndex: r.sourceIndex, position: i, id: r.id, sheetRow: r.sheetRow, grams: r.grams, rate: r.rate } : null))
    .filter(Boolean);

  // Per-buy held grams via the closed form.
  const heldByIndex = new Map(); // source row index -> held grams
  for (const buy of buys) {
    if (buy.rate <= 0) {
      heldByIndex.set(buy.rowIndex, 0);
      continue;
    }
    let higher = 0;
    for (const other of buys) {
      if (other.rowIndex === buy.rowIndex) continue;
      const strictlyHigher = other.rate > buy.rate;
      const tiedLater = other.rate === buy.rate && other.rowIndex > buy.rowIndex;
      if (strictlyHigher || tiedLater) higher += other.grams;
    }
    const held = Math.max(0, Math.min(buy.grams, heldTotal - higher));
    heldByIndex.set(buy.rowIndex, held);
  }

  // Lot descriptors.
  const lots = buys.map((buy) => {
    const held = heldByIndex.get(buy.rowIndex);
    return {
      index: buy.rowIndex,
      id: buy.id,
      sheetRow: buy.sheetRow,
      grams: buy.grams,        // bought
      rate: buy.rate,
      held,                   // retained
      consumed: buy.grams - held, // grams of this lot consumed by sales
    };
  });

  // Held lots sorted cheapest-first (the order a further sale would consume them).
  const heldLots = lots
    .filter((l) => l.held > 0)
    .slice()
    .sort((a, b) => (a.rate - b.rate) || (a.index - b.index));

  const consumptionOrder = heldLots.map((l) => l.index);

  // Hypothetical further sale: consuming all currently held grams, cheapest-first.
  const hypotheticalConsumption = heldLots.map((l) => ({
    index: l.index,
    id: l.id,
    sheetRow: l.sheetRow,
    rate: l.rate,
    grams: l.held,
  }));

  // Cost of held stock.
  let heldCost = 0;
  for (const l of lots) heldCost += l.held * l.rate;
  const gramsHeld = heldTotal;
  const heldAvgRate = gramsHeld > 0 ? heldCost / gramsHeld : 0;

  // Function Stage D reuses: grams a sale of `amount` would consume, cheapest-first.
  function consume(amount) {
    const need = Number(amount);
    if (!Number.isFinite(need) || need < 0) {
      throw new TypeError('consume(amount): amount must be a non-negative finite number');
    }
    const out = [];
    let left = need;
    for (const lot of heldLots) {
      if (left <= 0) break;
      const take = Math.min(left, lot.held);
      if (take > 0) {
        out.push({
          index: lot.index,
          id: lot.id,
          sheetRow: lot.sheetRow,
          rate: lot.rate,
          grams: take,
        });
        left -= take;
      }
    }
    return out;
  }

  const heldByBuy = new Map(heldByIndex);

  const result = {
    rows: norm.map((r) => r.original),
    normalizedRows: norm,
    buys,
    lots,
    heldLots,
    heldByBuy,
    held: heldByBuy,
    retained: heldByBuy,
    retainedGrams: lots.map((l) => l.held),
    buyHeld: lots.map((l) => l.held),
    gramsBought,
    gramsSold,
    gramsHeld,
    totalCost,
    totalRevenue,
    heldCost,
    heldAvgRate,
    avgBuyRateAll: gramsBought > 0 ? totalCost / gramsBought : 0,
    realised: totalRevenue - (totalCost - heldCost),
    consumptionOrder,
    consumeOrder: consumptionOrder,
    cheapestFirst: consumptionOrder,
    hypotheticalConsumption,
    saleConsumption: hypotheticalConsumption,
    furtherSaleConsumption: hypotheticalConsumption,
    consumePlan: hypotheticalConsumption,
    consume,
    consumeSale: consume,
    consumeLots: consume,
  };

  return result;
}

export { allocate as computeLedger };
export { allocate as computeAllocation };
export const consumeSale = (rows, amount) => allocate(rows).consume(amount);
export const consumeLots = (rows, amount) => allocate(rows).consume(amount);
export function consume(rows, amount) {
  return allocate(rows).consume(amount);
}
export default allocate;
