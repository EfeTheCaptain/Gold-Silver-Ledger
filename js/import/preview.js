/**
 * js/import/preview.js — pure diff between current store ledger and incoming rows.
 * Nothing is written here; the caller confirms, then applies via store/logic.js.
 */
import { computeFigures } from '../engine/figures.js';

export function rowKey(row) {
  if (row == null) return null;
  if (row.sheetRow != null && row.sheetRow !== '') return 'sheet:' + String(row.sheetRow);
  if (row.id != null) return 'id:' + String(row.id);
  return null;
}

export function diffRows(currentRows, incomingRows) {
  const current = Array.isArray(currentRows) ? currentRows : [];
  const incoming = Array.isArray(incomingRows) ? incomingRows : [];

  const keyOf = rowKey;

  const currentByKey = new Map();
  for (const row of current) {
    if (!row) continue;
    const k = keyOf(row);
    if (k == null) continue;
    if (!currentByKey.has(k)) currentByKey.set(k, row);
  }
  const incomingByKey = new Map();
  for (const row of incoming) {
    if (!row) continue;
    const k = keyOf(row);
    if (k == null) continue;
    if (!incomingByKey.has(k)) incomingByKey.set(k, row);
  }

  const added = [];
  const changed = [];
  const removed = [];

  for (const [k, row] of incomingByKey) {
    const old = currentByKey.get(k);
    if (!old) { added.push(row); continue; }
    if (!sameRow(old, row)) changed.push({ old, next: row });
  }
  for (const [k, row] of currentByKey) {
    if (!incomingByKey.has(k)) removed.push(row);
  }

  const addedRows = added.map((r) => ({ kind: r.kind, grams: r.grams, rate: r.rate, date: r.date, id: r.id, sheetRow: r.sheetRow }));
  const changedRows = changed.map((c) => ({
    old: { kind: c.old.kind, grams: c.old.grams, rate: c.old.rate, date: c.old.date, id: c.old.id, sheetRow: c.old.sheetRow },
    next: { kind: c.next.kind, grams: c.next.grams, rate: c.next.rate, date: c.next.date, id: c.next.id, sheetRow: c.next.sheetRow },
  }));
  const removedRows = removed.map((r) => ({ kind: r.kind, grams: r.grams, rate: r.rate, date: r.date, id: r.id, sheetRow: r.sheetRow }));

  const resultingRows = mergeRows(current, incoming);
  let resulting = null;
  try {
    resulting = computeFigures(resultingRows);
  } catch (err) {
    resulting = null;
  }

  const summary = {
    added: addedRows.length,
    changed: changedRows.length,
    removed: removedRows.length,
    total: incoming.length,
    unchanged: incoming.length - addedRows.length - changedRows.length,
    figures: resulting
      ? {
          gramsBought: resulting.gramsBought,
          gramsSold: resulting.gramsSold,
          gramsHeld: resulting.gramsHeld,
          heldCost: resulting.heldCost,
          heldAvgRate: resulting.heldAvgRate,
          totalCost: resulting.totalCost,
          totalRevenue: resulting.totalRevenue,
          realised: resulting.realised,
          breakEvenRate: resulting.breakEvenRate,
        }
      : null,
  };

  return {
    added,
    changed: changedRows,
    removed,
    summary,
    resultingRows,
  };
}

function sameRow(a, b) {
  return a.kind === b.kind && num(a.grams) === num(b.grams) && num(a.rate) === num(b.rate);
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

export function mergeRows(current, incoming) {
  const currentRows = Array.isArray(current) ? current : [];
  const incomingRows = Array.isArray(incoming) ? incoming : [];
  const result = [];
  const seen = new Set();
  const byKey = new Map();
  for (const r of currentRows) {
    if (!r) continue;
    const key = rowKey(r);
    if (key == null) continue;
    seen.add(key);
  }
  for (const r of incomingRows) {
    if (!r) continue;
    const key = rowKey(r);
    if (key == null || byKey.has(key)) continue;
    byKey.set(key, r);
  }
  for (const r of currentRows) {
    if (!r) continue;
    const key = rowKey(r);
    if (key == null) continue;
    if (!byKey.has(key)) continue;
    const rep = byKey.get(key);
    result.push({ ...r, kind: rep.kind, grams: rep.grams, rate: rep.rate, date: rep.date, id: r.id, sheetRow: r.sheetRow });
  }
  for (const r of incomingRows) {
    if (!r) continue;
    const key = rowKey(r);
    if (key == null || seen.has(key)) continue;
    result.push({ kind: r.kind, grams: r.grams, rate: r.rate, date: r.date, sheetRow: r.sheetRow });
  }
  return result;
}

export { mergeRows as applyDiff };
export default diffRows;
