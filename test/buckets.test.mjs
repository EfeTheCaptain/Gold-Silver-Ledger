import { readFileSync } from 'node:fs';
import { allocate } from '../js/engine/lofo.js';
import { computeBuckets } from '../js/engine/buckets.js';

const goldenLedger = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const goldenExpected = JSON.parse(readFileSync(new URL('../fixtures/sample-expected.json', import.meta.url), 'utf8'));

const TOLG = goldenExpected.tolerance.grams;
const TOLR = goldenExpected.tolerance.rate;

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

function check(cond, msg) { if (!cond) throw new Error(msg); }
function close(a, e, tol, msg) {
  if (Math.abs(Number(a) - Number(e)) > tol) throw new Error(`${msg}: actual=${a}, expected=${e}, diff=${Math.abs(Number(a)-Number(e))}`);
}

const ledger = allocate(rows);

group('buckets edge 8 sample', () => {
  const b = computeBuckets(ledger, 8);
  const exp = goldenExpected.bands;
  close(b.low.grams, exp.low, TOLG, 'low grams');
  close(b.mid.grams, exp.mid, TOLG, 'mid grams');
  close(b.high.grams, exp.high, TOLG, 'high grams');
  close(b.low.avgRate, 113.326087, TOLR, 'low avgRate');
  close(b.mid.avgRate, 124.127389, TOLR, 'mid avgRate');
  close(b.high.avgRate, 140.068966, TOLR, 'high avgRate');
  check(b.sumEqualsHeld === true, 'sumEqualsHeld');
});

group('sum buckets equals held', () => {
  const b = computeBuckets(ledger, 8);
  close(b.low.grams + b.mid.grams + b.high.grams, goldenExpected.gramsHeld, TOLG, 'sum grams');
});

group('changing edge changes only membership, not total', () => {
  for (const edge of [0, 3, 5, 8, 12, 50, 1000]) {
    const b = computeBuckets(ledger, edge);
    close(b.low.grams + b.mid.grams + b.high.grams, goldenExpected.gramsHeld, TOLG, `edge ${edge} sum`);
    check(b.sumEqualsHeld === true, `edge ${edge} sumEqualsHeld`);
  }
  // different edges produce different membership (at least one differs)
  const b8 = computeBuckets(ledger, 8);
  const b0 = computeBuckets(ledger, 0);
  const differs = b8.low.grams !== b0.low.grams || b8.mid.grams !== b0.mid.grams || b8.high.grams !== b0.high.grams;
  check(differs, 'changing edge should change membership');
});

group('buckets from rows', () => {
  const b = computeBuckets(rows, 8);
  close(b.low.grams, goldenExpected.bands.low, TOLG, 'from rows low');
});

group('band lots contract (edge 8)', () => {
  const b = computeBuckets(ledger, 8);
  let totalLotGrams = 0;
  for (const band of ['low', 'mid', 'high']) {
    const bb = b[band];
    check(Array.isArray(bb.lots), `${band} lots is array`);
    let sum = 0;
    for (const l of bb.lots) {
      check(l.grams > 0, `${band} lot grams > 0`);
      check(l.index !== undefined && l.rate !== undefined, `${band} lot index/rate`);
      const h = ledger.heldByBuy.get(l.index);
      check(h !== undefined && h > 0, `${band} lot ${l.index} held > 0`);
      close(l.grams, h, TOLG, `${band} lot ${l.index} grams`);
      close(l.rate, Number(rows[l.index].rate), TOLR, `${band} lot ${l.index} rate`);
      sum += l.grams;
    }
    close(sum, bb.grams, 1e-9, `${band} lots grams sum`);
    if (bb.lots.length === 0) {
      check(bb.minRate === null, `${band} minRate null`);
      check(bb.maxRate === null, `${band} maxRate null`);
    } else {
      const rates = bb.lots.map((l) => l.rate);
      check(Math.abs(Math.min(...rates) - bb.minRate) < 1e-9, `${band} minRate`);
      check(Math.abs(Math.max(...rates) - bb.maxRate) < 1e-9, `${band} maxRate`);
    }
    // alias mirror
    check(Array.isArray(b.buckets[band].lots), `alias ${band} lots array`);
    close(b.buckets[band].lots.reduce((s, l) => s + l.grams, 0), bb.grams, 1e-9, `alias ${band} lots sum`);
    check(b.buckets[band].minRate === bb.minRate, `alias ${band} minRate`);
    check(b.buckets[band].maxRate === bb.maxRate, `alias ${band} maxRate`);
    totalLotGrams += sum;
  }
  close(totalLotGrams, goldenExpected.gramsHeld, 1e-9, 'total lots grams');
  close(totalLotGrams, goldenExpected.gramsHeld, TOLG, 'total lots grams matches expected');
});

group('band lots independent min/max recompute', () => {
  const b = computeBuckets(ledger, 8);
  for (const band of ['low', 'mid', 'high']) {
    const bb = b[band];
    const idxs = bb.lots.map((l) => l.index);
    const rates = [];
    for (const i of idxs) {
      const h = ledger.heldByBuy.get(i);
      check(h !== undefined && h > 0, `band ${band} index ${i} held > 0`);
      rates.push(Number(ledger.rows[i].rate));
    }
    if (rates.length === 0) {
      check(bb.minRate === null && bb.maxRate === null, `band ${band} empty limits`);
    } else {
      check(Math.abs(Math.min(...rates) - bb.minRate) < 1e-9, `band ${band} recomputed minRate`);
      check(Math.abs(Math.max(...rates) - bb.maxRate) < 1e-9, `band ${band} recomputed maxRate`);
    }
  }
});

group('empty band edge case', () => {
  const tinyRows = [
    { kind: 'buy', grams: 4, rate: 10, sheetRow: 1 },
    { kind: 'buy', grams: 6, rate: 10, sheetRow: 2 },
  ];
  const b = computeBuckets(tinyRows, 8);
  check(b.low.lots.length === 0, 'tiny low lots []');
  check(b.high.lots.length === 0, 'tiny high lots []');
  for (const band of ['low', 'high']) {
    check(b[band].minRate === null, `${band} minRate null`);
    check(b[band].maxRate === null, `${band} maxRate null`);
    check(b[band].avgRate === 0, `${band} avgRate 0`);
  }
  check(b.sumEqualsHeld === true, 'tiny sumEqualsHeld');
  check(allocate(tinyRows), 'tiny allocate ok');
  const tot = b.low.grams + b.mid.grams + b.high.grams;
  check(Math.abs(tot - 10) < 1e-9, 'tiny total 10');
});

export { results, failures };
