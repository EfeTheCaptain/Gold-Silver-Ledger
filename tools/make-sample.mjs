/* tools/make-sample.mjs — writes the SYNTHETIC sample ledger used by the public repo.
 * Deterministic: same values on every run. Not derived from any real workbook.
 * Output: fixtures/sample-ledger.xlsx + fixtures/sample-ledger.json
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { allocate } from '../js/engine/lofo.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

// SheetJS is a UMD browser bundle; load it into this module without npm.
const src = readFileSync(join(ROOT, 'vendor', 'xlsx.full.min.js'), 'utf8');
const load = new Function('var module=undefined,exports=undefined,globalThis=globalThis;' + src + ';return XLSX;');
const XLSX = load();

// Hardcoded, clearly synthetic ledger. 18 buys + 11 sells. Grams 1..120, rates 85..145 TL/g.
// row order = purchase order; LOFO tie-break uses it.
const BUYS = [
  { grams: 40, rate: 92 },
  { grams: 25, rate: 88 },
  { grams: 60, rate: 121 },
  { grams: 30, rate: 95 },
  { grams: 18, rate: 133 },
  { grams: 45, rate: 101 },
  { grams: 22, rate: 140 },
  { grams: 38, rate: 108 },
  { grams: 55, rate: 90 },
  { grams: 28, rate: 126 },
  { grams: 35, rate: 115 },
  { grams: 42, rate: 97 },
  { grams: 16, rate: 144 },
  { grams: 50, rate: 105 },
  { grams: 24, rate: 130 },
  { grams: 33, rate: 89 },
  { grams: 27, rate: 118 },
  { grams: 20, rate: 137 },
];
const SELLS = [
  { grams: 50, rate: 110 },
  { grams: 34, rate: 112 },
  { grams: 25, rate: 122 },
  { grams: 42, rate: 96 },
  { grams: 18, rate: 141 },
  { grams: 38, rate: 104 },
  { grams: 30, rate: 128 },
  { grams: 45, rate: 99 },
  { grams: 22, rate: 135 },
  { grams: 27, rate: 117 },
  { grams: 16, rate: 89 },
];

// Build interleaved row list in sheet order: all buys first (rows 2..19), then sells (rows 20..30).
const rows = [];
for (const b of BUYS) rows.push({ kind: 'buy', grams: b.grams, rate: b.rate });
for (const s of SELLS) rows.push({ kind: 'sell', grams: s.grams, rate: s.rate });

// LOFO allocation for H (held grams per buy lot).
const withSheetRows = rows.map((r, i) => ({ ...r, sheetRow: i + 2 }));
const alloc = allocate(withSheetRows);

// Two synthetic dates, one buy and one sell.
const DATES = { 2: '2025-01-15', 20: '2025-02-20' };

const outRows = rows.map((r, i) => {
  const sheetRow = i + 2;
  const tl = r.grams * r.rate;
  const row = { sheetRow, kind: r.kind, grams: r.grams, rate: r.rate, tl };
  if (r.kind === 'buy') row.storedH = alloc.heldByBuy.get(i) ?? 0;
  else row.storedH = 0;
  if (DATES[sheetRow]) row.date = DATES[sheetRow];
  return row;
});

const totalBought = BUYS.reduce((s, b) => s + b.grams, 0);
const totalSold = SELLS.reduce((s, s2) => s + s2.grams, 0);
const held = totalBought - totalSold;
const heldFromColH = outRows.filter((r) => r.kind === 'buy').reduce((s, r) => s + (r.storedH || 0), 0);

// --- write xlsx ---
const wb = XLSX.utils.book_new();
const aoa = [['ALIŞ(gr)', 'Kur', 'TL', 'SATIŞ(gr)', 'Kur', 'TL', 'Kalan Gramaj', 'Akıllı Gramaj']];
let g = 0;
for (const r of outRows) {
  if (r.kind === 'buy') g += r.grams; else g -= r.grams;
  if (r.kind === 'buy') aoa.push([r.grams, r.rate, r.tl, null, null, null, g, r.storedH]);
  else aoa.push([null, null, null, r.grams, r.rate, r.tl, g, 0]);
}
const ws = XLSX.utils.aoa_to_sheet(aoa);
ws['!ref'] = 'A1:H30';
XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
const XLSXPath = join(ROOT, 'fixtures', 'sample-ledger.xlsx');
const XLSXBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
writeFileSync(XLSXPath, XLSXBuf);

// --- write json (same shape as golden-ledger.json) ---
const json = {
  generatedFrom: './fixtures/sample-ledger.xlsx',
  sheetRef: 'A1:H30',
  rows: outRows.map((r) => {
    const row = { sheetRow: r.sheetRow, kind: r.kind, grams: r.grams, rate: r.rate, storedH: r.storedH, tl: r.tl };
    if (r.date) row.date = r.date;
    return row;
  }),
};
writeFileSync(join(ROOT, 'fixtures', 'sample-ledger.json'), JSON.stringify(json, null, 2) + '\n', 'utf8');

console.log(`sample-ledger: ${outRows.length} rows / ${BUYS.length} buys / ${SELLS.length} sells / held ${held.toFixed(2)} g`);
