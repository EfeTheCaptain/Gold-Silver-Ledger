/**
 * js/export/exporter.js — same-shape XLSX, CSV, and full JSON snapshot builders.
 *
 * XLSX: columns A–H exactly as the user's sheet (A ALIŞ(gr), B Kur, C TL, D SATIŞ(gr),
 * E Kur, F TL, G Kalan Gümüş, H Akıllı Gramaj). Row 1 is the header; data starts
 * row 2. Row i in data is sheet row i+1. SheetJS is the vendored UMD bundle passed in
 * (browser global or explicit argument), not imported as an ES module.
 */
import { computeFigures } from '../engine/figures.js';
import { allocate } from '../engine/lofo.js';

const HEADER = [
  'ALIŞ(gr)',
  'Kur',
  'TL',
  'SATIŞ(gr)',
  'Kur',
  'TL',
  'Kalan Gümüş',
  'Akıllı Gramaj',
];

export function rowToCsv(row, G, storedH) {
  const g = Math.round((G ?? 0) * 1e6) / 1e6;
  const base = row.kind === 'buy'
    ? [num(row.grams), num(row.rate), num(row.tl), 0, 0, 0, num(g), num(storedH ?? 0)]
    : [0, 0, 0, num(row.grams), num(row.rate), num(row.tl), num(g), num(storedH ?? 0)];
  let line = base.join(',');
  if (row && row.date != null && /[",\r\n]/.test(String(row.date))) {
    line += ',' + csvCell(row.date);
  }
  return line;
}

export function num(v) {
  return v === null || v === undefined ? 0 : Number(v);
}

export function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows, options = {}) {
  const ledger = allocate(rows);
  const heldByIndex = ledger.heldByBuy;
  const heldOf = (i) => {
    const v = heldByIndex.get(i);
    return typeof v === 'number' ? v : 0;
  };
  const heldLast = heldOf(rows.length - 1);
  const G = rows.reduce((acc, row) => acc + num(row.grams) * (row.kind === 'buy' ? 1 : -1), 0);
  const header = options.header === false ? null
    : ['ALIŞ(gr)', 'Kur', 'TL', 'SATIŞ(gr)', 'Kur', 'TL', 'Kalan Gümüş', 'Akıllı Gramaj'].join(',');
  const lines = [];
  if (header) lines.push(header);
  let running = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const G_i = running + num(row.grams) * (row.kind === 'buy' ? 1 : -1);
    running = G_i;
    lines.push(rowToCsv(row, G_i, num(row.storedH)));
  }
  if (rows.length === 0) lines.push(rowToCsv({ kind: 'buy', grams: 0, rate: 0, tl: 0 }, heldLast, heldLast));
  return lines.join('\n') + '\n';
}

export function buildXlsxRows(rows, options = {}) {
  const ledger = allocate(rows);
  const heldByIndex = ledger.heldByBuy;
  const out = [];
  out.push({ sheetRow: 1, kind: 'header' });
  let running = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const G = Math.round((running + num(row.grams) * (row.kind === 'buy' ? 1 : -1)) * 1e6) / 1e6;
    running = G;
    const storedH = num(row.storedH);
    if (row.kind === 'buy') {
      out.push({ sheetRow: i + 2, kind: 'buy', grams: num(row.grams), rate: num(row.rate), tl: num(row.grams) * num(row.rate), d: 0, erate: 0, etl: 0, G, storedH });
    } else {
      out.push({ sheetRow: i + 2, kind: 'sell', grams: 0, rate: 0, tl: 0, d: num(row.grams), erate: num(row.rate), etl: num(row.grams) * num(row.rate), G, storedH });
    }
  }
  return out;
}

export function buildXlsx(rows, XLSX) {
  if (!XLSX || !XLSX.utils || !XLSX.write) throw new Error('buildXlsx: SheetJS XLSX object is required');
  const sheetRows = buildXlsxRows(rows);
  const aoa = [HEADER.slice()];
  for (const r of sheetRows.slice(1)) {
    if (r.kind === 'buy') {
      aoa.push([num(r.grams), num(r.rate), num(r.tl), 0, 0, 0, num(r.G), num(r.storedH)]);
    } else {
      aoa.push([0, 0, 0, num(r.d), num(r.erate), num(r.etl), num(r.G), num(r.storedH)]);
    }
  }
  const built = XLSX.utils.aoa_to_sheet(aoa);
  built['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, built, 'Sheet1');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Uint8Array(out);
}

export function buildXlsxBlob(rows, XLSX) {
  const arr = buildXlsx(rows, XLSX);
  const bytes = new Uint8Array(arr);
  if (typeof Blob === 'undefined') throw new Error('buildXlsxBlob: Blob is not available');
  return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function buildJsonSnapshot(rows, options = {}) {
  const ledger = allocate(rows);
  const log = options.log || null;
  const figures = computeFigures(ledger);
  return {
    format: 'silver-ledger-export',
    version: 2,
    schema: options.schema || 2,
    portfolioId: options.portfolioId || 'default',
    metal: options.metal || 'silver',
    exportedAt: options.exportedAt || new Date().toISOString(),
    counts: { rows: rows.length },
    totals: {
      gramsBought: ledger.gramsBought,
      gramsSold: ledger.gramsSold,
      gramsHeld: ledger.gramsHeld,
      totalCost: ledger.totalCost,
      totalRevenue: ledger.totalRevenue,
    },
    figures: {
      heldCost: figures.heldCost,
      heldAvgRate: figures.heldAvgRate,
      avgBuyRateAll: figures.avgBuyRateAll,
      realised: figures.realised,
      breakEvenRate: figures.breakEvenRate,
      totals: figures.totals,
      unrealisedAt: figures.unrealisedAt,
      allInAt: figures.allInAt,
      sensitivity: figures.sensitivity,
    },
    rows: rows.map((r) => ({ ...r })),
    log,
  };
}

export function snapshotToRows(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.rows)) throw new Error('snapshotToRows: snapshot.rows required');
  return snapshot.rows.map((r) => ({
    id: r.id != null ? r.id : `row-${r.sheetRow}`,
    sheetRow: r.sheetRow,
    kind: r.kind,
    grams: Number(r.grams),
    rate: Number(r.rate),
    date: r.date,
  }));
}

export function compareFigures(a, b, tolerance = 1e-9) {
  const keys = ['gramsBought', 'gramsSold', 'gramsHeld', 'totalCost', 'totalRevenue', 'heldCost', 'heldAvgRate', 'avgBuyRateAll', 'realised', 'breakEvenRate'];
  const diffs = [];
  for (const k of keys) {
    const av = a[k];
    const bv = b[k];
    if (Math.abs(Number(av) - Number(bv)) > tolerance) diffs.push({ key: k, a: av, b: bv });
  }
  return diffs;
}

export function roundTripRows(rows, XLSX) {
  const exported = buildXlsx(rows, XLSX);
  const reimported = reimportXlsx(exported, XLSX);
  return { exported, reimported, diffs: compareFigures(computeFigures(rows), computeFigures(reimported)) };
}

export function reimportXlsx(input, XLSX) {
  if (!XLSX || !XLSX.read || !XLSX.utils) throw new Error('reimportXlsx: SheetJS XLSX object is required');
  const wb = XLSX.read(input, { type: 'array', cellDates: false });
  const ws = wb.Sheets.Sheet1 || wb.Sheets[wb.SheetNames[0]];
  const range = XLSX.utils.decode_range(ws['!ref']);
  const rows = [];
  for (let r = 1; r <= range.e.r; r++) {
    const sheetRow = r + 1;
    const a = cellNum(ws, XLSX, r, 0);
    const b = cellNum(ws, XLSX, r, 1);
    const c = cellNum(ws, XLSX, r, 2);
    const d = cellNum(ws, XLSX, r, 3);
    const e = cellNum(ws, XLSX, r, 4);
    const f = cellNum(ws, XLSX, r, 5);
    const h = cellNum(ws, XLSX, r, 7);
    const buy = a !== 0;
    const sell = d !== 0;
    if (!buy && !sell) continue;
    if (buy && sell) throw new Error(`row ${sheetRow} has both buy and sell amounts; ambiguous row`);
    rows.push({
      id: `row-${sheetRow}`,
      sheetRow,
      kind: buy ? 'buy' : 'sell',
      grams: buy ? a : d,
      rate: buy ? b : e,
      tl: buy ? c : f,
      storedH: h,
    });
  }
  return rows;
}

function cellNum(ws, XLSX, r, c) {
  const addr = XLSX.utils.encode_cell({ r, c });
  const cell = ws[addr];
  const v = cell ? cell.v : null;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export default { buildXlsx, buildXlsxBlob, toCsv, buildJsonSnapshot, compareFigures, roundTripRows, reimportXlsx };
