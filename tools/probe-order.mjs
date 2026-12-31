/* tools/probe-order.mjs — adversarial probe, not part of the suite.
 * Question: if the ledger array is RE-SORTED (the exact thing a UI table sort would do),
 * do the headline totals survive while lot identity silently changes? If yes, the UI must
 * be pinned to ledger order and the engine should detect re-ordering.
 */
import { readFileSync } from 'node:fs';
import { allocate } from '../js/engine/lofo.js';
import { computeFigures } from '../js/engine/figures.js';
import { computeBuckets } from '../js/engine/buckets.js';

const data = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const rows = data.rows.map((r) => ({ kind: r.kind, grams: r.grams, rate: r.rate, date: r.date, sheetRow: r.sheetRow }));

function signature(rs) {
  const a = allocate(rs);
  const f = computeFigures(a);
  // multiset of retained (rate, grams) pairs, rounded to 6dp
  const lots = a.lots.filter((l) => l.held > 1e-9).map((l) => `${l.rate.toFixed(6)}|${l.held.toFixed(6)}`).sort();
  return { a, f, lots };
}

const base = signature(rows);

const cases = {
  'as-is (sheet order)': rows,
  'sorted by rate ascending': [...rows].sort((x, y) => x.rate - y.rate),
  'sorted by rate descending': [...rows].sort((x, y) => y.rate - x.rate),
  'buys first then sells': [...rows].sort((x, y) => (x.kind === y.kind ? 0 : x.kind === 'buy' ? -1 : 1)),
  'reversed': [...rows].reverse(),
};

for (const [name, rs] of Object.entries(cases)) {
  const s = signature(rs);
  const sameTotals = Math.abs(s.f.heldCost - base.f.heldCost) < 1e-6
    && Math.abs(s.f.gramsHeld - base.f.gramsHeld) < 1e-9
    && Math.abs(s.f.realised - base.f.realised) < 1e-6
    && Math.abs(s.f.heldAvgRate - base.f.heldAvgRate) < 1e-9;
  const sameLots = JSON.stringify(s.lots) === JSON.stringify(base.lots);
  const sameBuckets = (() => {
    const b1 = computeBuckets(base.a, 8), b2 = computeBuckets(s.a, 8);
    return ['low', 'mid', 'high'].every((k) => Math.abs(b1[k].grams - b2[k].grams) < 1e-9);
  })();
  console.log(`${name.padEnd(26)} totals ${sameTotals ? 'SAME' : 'DIFFER'}   buckets ${sameBuckets ? 'SAME' : 'DIFFER'}   lot identity ${sameLots ? 'SAME' : 'DIFFERS'}`);
}

console.log('\nHeld lots as-is:', base.lots.length, 'lots');
console.log('Held lots rate-sorted:', signature(cases['sorted by rate ascending']).lots.length, 'lots');

/* THE DECIDING TEST. The orderings above destroy the relative order of the tied rows, so if the
 * only observable effect of reordering is that 50 g remaps BETWEEN two equal-rate lots, they are
 * blind to it: the retained multiset is same-mass by construction. So swap ONLY the tied pair
 * (sheet rows 50 and 51, both 46.09 g and 48.85 g at rate 108.500) and diff the retained lot
 * IDENTITY mapping, not just its mass.
 */
console.log('\n=== decisive test: swap ONLY the tied rows 50/51, diff lot identity mapping ===');
const idx50 = rows.findIndex((r) => r.sheetRow === 50);
const idx51 = rows.findIndex((r) => r.sheetRow === 51);
console.log('tied pair:', JSON.stringify(rows[idx50]), JSON.stringify(rows[idx51]));

function identityMap(rs) {
  const a = allocate(rs);
  // retained grams keyed by the row's sheetRow, so identity survives position changes
  const m = {};
  for (const l of a.lots) if (l.held > 1e-9) m[rows[0] && l.sheetRow != null ? l.sheetRow : l.index] = +l.held.toFixed(6);
  const bySheet = {};
  a.lots.forEach((l) => {
    const row = rs[l.index];
    if (row && row.kind === 'buy' && l.held > 1e-9) bySheet[row.sheetRow] = +l.held.toFixed(6);
  });
  return bySheet;
}

const before = identityMap(rows);
const swappedRows = [...rows];
[swappedRows[idx50], swappedRows[idx51]] = [swappedRows[idx51], swappedRows[idx50]];
const after = identityMap(swappedRows);

const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
let remapped = 0;
for (const k of keys) {
  const b = before[k] ?? 0, a = after[k] ?? 0;
  if (Math.abs(b - a) > 1e-9) { console.log(`  sheetRow ${k}: held ${b} -> ${a}`); remapped++; }
}
console.log(remapped === 0
  ? '  RESULT: identity mapping IDENTICAL -> retained grams follow the RATE, not the row label. SPEC 1 non-commutativity refuted.'
  : `  RESULT: ${remapped} lot(s) REMAPPED -> identity follows row position. SPEC 1 non-commutativity CONFIRMED (cosmetic only).`);

const massSame = Math.abs(Object.values(before).reduce((s, x) => s + x, 0) - Object.values(after).reduce((s, x) => s + x, 0)) < 1e-9;
console.log('  retained mass identical:', massSame, '(must be true either way)');
const sb = signature(rows), sa = signature(swappedRows);
console.log('  figures identical after tied swap:',
  Math.abs(sb.f.heldCost - sa.f.heldCost) < 1e-9 && Math.abs(sb.f.realised - sa.f.realised) < 1e-9);

