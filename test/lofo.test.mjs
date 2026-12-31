import { readFileSync } from 'node:fs';
import { allocate } from '../js/engine/lofo.js';

const goldenLedger = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const goldenExpected = JSON.parse(readFileSync(new URL('../fixtures/sample-expected.json', import.meta.url), 'utf8'));

const TOLG = goldenExpected.tolerance.grams;
const TOLM = goldenExpected.tolerance.money;

const rows = goldenLedger.rows.map((r) => ({
  kind: r.kind,
  grams: r.grams,
  rate: r.rate,
  sheetRow: r.sheetRow,
  date: r.date,
  id: r.sheetRow,
}));

const results = [];
const failures = [];

function group(name, fn) {
  try {
    fn();
    results.push({ group: name, passed: 1, failed: 0 });
  } catch (err) {
    failures.push({ group: name, message: err && err.message ? err.message : String(err) });
    results.push({ group: name, passed: 0, failed: 1 });
  }
}

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

function close(a, e, tol, msg) {
  if (Math.abs(Number(a) - Number(e)) > tol) {
    throw new Error(`${msg}: actual=${a}, expected=${e}, diff=${Math.abs(Number(a) - Number(e))}`);
  }
}

let alloc;
group('allocate sample ledger', () => {
  alloc = allocate(rows);
  check(alloc, 'allocate returned null');
});

group('storedH reproduction (all buy rows)', () => {
  // per-value equality for every buy row (storedH null/0 -> 0)
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].kind !== 'buy') continue;
    const sr = rows[i].sheetRow;
    const fixtureRow = goldenLedger.rows.find((r) => r.sheetRow === sr);
    const expected = fixtureRow && fixtureRow.storedH != null ? fixtureRow.storedH : 0;
    const actual = alloc.heldByBuy.get(i);
    close(actual, expected, TOLG, `sheet row ${sr} held`);
  }
});

group('positive-set equality', () => {
  const enginePositive = new Set();
  rows.forEach((r, i) => {
    if (r.kind === 'buy' && alloc.heldByBuy.get(i) > TOLG) enginePositive.add(r.sheetRow);
  });
  const fixturePositive = new Set();
  for (const r of goldenLedger.rows) {
    if (r.kind === 'buy' && r.storedH != null && r.storedH > TOLG) fixturePositive.add(r.sheetRow);
  }
  check(enginePositive.size === 10, `engine positive count ${enginePositive.size}, expected 10`);
  check(fixturePositive.size === 10, `fixture positive count ${fixturePositive.size}, expected 10`);
  for (const v of enginePositive) check(fixturePositive.has(v), `engine-only positive row ${v}`);
  for (const v of fixturePositive) check(enginePositive.has(v), `fixture-only positive row ${v}`);
});

group('sum held invariant', () => {
  let sum = 0;
  for (const v of alloc.heldByBuy.values()) sum += v;
  close(sum, goldenExpected.gramsHeld, TOLG, 'sum held');
  close(alloc.gramsHeld, goldenExpected.gramsHeld, TOLG, 'gramsHeld');
});

group('sample partial lot (rate 108)', () => {
  const idx = rows.findIndex((r) => r.sheetRow === 9);
  close(alloc.heldByBuy.get(idx), 11, TOLG, 'row 9 (rate 108) held');
});

group('sample cheapest lots fully consumed', () => {
  for (const sr of [3, 17]) {
    const idx = rows.findIndex((r) => r.sheetRow === sr);
    close(alloc.heldByBuy.get(idx), 0, TOLG, `row ${sr} held`);
  }
});

group('non-commutativity of equal-rate lots', () => {
  const tieRows = [
    { id: 'a', kind: 'buy', grams: 50, rate: 100 },
    { id: 'b', kind: 'buy', grams: 50, rate: 100 },
    { id: 's', kind: 'sell', grams: 50, rate: 110 },
  ];
  const forward = allocate(tieRows);
  const swapped = allocate([tieRows[1], tieRows[0], tieRows[2]]);

  // map by id using row index in each ledger
  const heldForward = {};
  forward.rows.forEach((r, i) => { if (r.kind === 'buy') heldForward[r.id] = forward.heldByBuy.get(i) ?? 0; });
  // swapped rows reordered; find buy ids
  const heldSwapped = {};
  swapped.rows.forEach((r, i) => { if (r.kind === 'buy') heldSwapped[r.id] = swapped.heldByBuy.get(i) ?? 0; });

  // forward: a 0, b 50 ; swapped: a 50, b 0 (per TIE_CASE)
  close(heldForward.a, 0, 0, 'forward a');
  close(heldForward.b, 50, 0, 'forward b');
  close(heldSwapped.a, 50, 0, 'swapped a');
  close(heldSwapped.b, 0, 0, 'swapped b');
  check(heldForward.a !== heldSwapped.a, 'swap must change which lot holds');
  check(heldForward.b !== heldSwapped.b, 'swap must change which lot holds (b)');

  // multiset unchanged
  const multiset = (led) => led.rows
    .map((r, i) => ({ kind: r.kind, grams: r.grams, rate: r.rate, held: led.heldByBuy.get(i) ?? 0 }))
    .filter((x) => x.kind === 'buy')
    .map((x) => `${x.grams}@${x.rate}:${x.held}`)
    .sort();
  check(JSON.stringify(multiset(forward)) === JSON.stringify(multiset(swapped)),
    'retained (grams,rate,held) multiset must be unchanged by swap');
});

group('date never changes numbers', () => {
  const dated = rows.map((r) => {
    const fixed = goldenLedger.rows.find((x) => x.sheetRow === r.sheetRow && x.date);
    return { ...r, date: fixed ? fixed.date : (r.date || '2024-01-01') };
  });
  const dalloc = allocate(dated);
  close(dalloc.gramsHeld, alloc.gramsHeld, 0, 'date gramsHeld');
  close(dalloc.heldCost, alloc.heldCost, 0, 'date heldCost');
  close(dalloc.realised, alloc.realised, 0, 'date realised');
  close(dalloc.totalCost, alloc.totalCost, 0, 'date totalCost');
  close(dalloc.totalRevenue, alloc.totalRevenue, 0, 'date totalRevenue');
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].kind !== 'buy') continue;
    close(dalloc.heldByBuy.get(i), alloc.heldByBuy.get(i), 0, `date held row ${i}`);
  }
});

export { results, failures, alloc as ledger, rows as interleaved };
