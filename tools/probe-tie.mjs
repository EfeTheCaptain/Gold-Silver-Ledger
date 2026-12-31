/* tools/probe-tie.mjs — independent re-derivation of the tied-lot answer, written WITHOUT reading
 * js/engine/lofo.js, so agreement is real corroboration rather than a shared bug.
 *
 * SPEC §1 rule, verbatim:
 *   higher(r) = Σ grams[j] over buy rows j where rate[j] > rate[r]
 *                                  OR (rate[j] == rate[r] AND index[j] > index[r])
 *   held(r)   = 0 if rate[r] <= 0 else MAX(0, MIN(bought[r], heldTotal - higher(r)))
 * "Later row loses the tie" => among equal rates the EARLIER row is the one retained.
 *
 * Tied pair (sheet rows 50, 51), both rate 108.500:
 *   row 50: 46.09 g      row 51: 48.85 g
 * Prediction from the rule: retained = the 46.09 g lot (earlier row), fully.
 * The opposite convention (later retained) would put 48.85 g in the later lot.
 */
import { readFileSync } from 'node:fs';
import { allocate } from '../js/engine/lofo.js';

const data = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const rows = data.rows.map((r) => ({ kind: r.kind, grams: r.grams, rate: r.rate, date: r.date, sheetRow: r.sheetRow }));

const buys = rows.map((r, i) => ({ ...r, i })).filter((r) => r.kind === 'buy');
const heldTotal = rows.reduce((s, r) => s + (r.kind === 'buy' ? r.grams : -r.grams), 0);

function rule(rowsArr) {
  const bs = rowsArr.map((r, i) => ({ ...r, i })).filter((r) => r.kind === 'buy');
  const total = rowsArr.reduce((s, r) => s + (r.kind === 'buy' ? r.grams : -r.grams), 0);
  const out = {};
  for (const b of bs) {
    let higher = 0;
    for (const j of bs) {
      if (j.rate > b.rate || (j.rate === b.rate && j.i > b.i)) higher += j.grams;
    }
    out[b.sheetRow] = b.rate <= 0 ? 0 : Math.max(0, Math.min(b.grams, total - higher));
  }
  return out;
}

const manual = rule(rows);
const r50 = manual[50] ?? 0, r51 = manual[51] ?? 0;
console.log('INDEPENDENT hand-derivation of the rule (spec formula, no engine code):');
console.log(`  row 50 (46.09 g @108.500) retained = ${r50.toFixed(6)}`);
console.log(`  row 51 (48.85 g @108.500) retained = ${r51.toFixed(6)}`);
console.log(`  => convention: ${r50 > 0 && r51 < 1e-9 ? 'EARLIER tied row retained (spec "later loses")'
  : r51 > 0 && r50 < 1e-9 ? 'LATER tied row retained (spec says later LOSES -> would be a MISMATCH)'
  : `BOTH partially retained: ${r50.toFixed(4)} / ${r51.toFixed(4)} -> spec tie rule incomplete`}`);

const a = allocate(rows);
const engine = {};
a.lots.forEach((l) => { const row = rows[l.index]; if (row && row.kind === 'buy') engine[row.sheetRow] = l.held; });
console.log('\nENGINE answer for the same pair:');
console.log(`  row 50 retained = ${(engine[50] ?? 0).toFixed(6)}   row 51 retained = ${(engine[51] ?? 0).toFixed(6)}`);

const SHEET = { 50: 46.09, 51: 48.85 }; // from fixtures storedH
console.log(`\nSPREADSHEET's own storedH: row 50 = ${SHEET[50]}, row 51 = ${SHEET[51]}`);

const agree = (x, y) => Math.abs(x - y) < 1e-6;
console.log('\nAGREEMENT:');
console.log('  manual rule vs engine     :', agree(r50, engine[50] ?? 0) && agree(r51, engine[51] ?? 0) ? 'MATCH' : 'DIFFER');
console.log('  manual rule vs spreadsheet :', agree(r50, SHEET[50]) && agree(r51, SHEET[51]) ? 'MATCH' : 'DIFFER');
console.log('\nFull held-lot comparison (manual rule vs engine, all buy rows):');
let diffs = 0;
for (const b of buys) {
  const m = manual[b.sheetRow] ?? 0, e = engine[b.sheetRow] ?? 0;
  if (!agree(m, e)) { console.log(`  row ${b.sheetRow}: manual ${m.toFixed(6)} vs engine ${e.toFixed(6)}`); diffs++; }
}
console.log(diffs === 0 ? '  all 24 buy rows MATCH' : `  ${diffs} rows differ`);
