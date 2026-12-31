import { readFileSync } from 'node:fs';
import { allocate } from '../js/engine/lofo.js';
import { computeFigures } from '../js/engine/figures.js';

const goldenLedger = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const goldenExpected = JSON.parse(readFileSync(new URL('../fixtures/sample-expected.json', import.meta.url), 'utf8'));

const TOLG = goldenExpected.tolerance.grams;
const TOLM = goldenExpected.tolerance.money;
const TOLR = goldenExpected.tolerance.rate;
const TOLI = goldenExpected.tolerance.identity;

const baseRows = goldenLedger.rows.map((r) => ({
  kind: r.kind,
  grams: r.grams,
  rate: r.rate,
  sheetRow: r.sheetRow,
  date: r.date,
  id: r.sheetRow,
}));

// Seeded PRNG (mulberry32), same idiom as test/property.test.mjs.
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic shuffle fixed seed (LCG/xorshift-free plain mulberry32 Fisher-Yates).
function seededShuffle(rows, seed) {
  const rng = makeRng(seed);
  const out = rows.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function reverse(rows) {
  return rows.slice().reverse();
}

const variants = [
  ['original order', baseRows],
  ['full reverse', reverse(baseRows)],
  ['sorted by buy rate ascending', sortByBuyRateAscending(baseRows)],
  ['seeded shuffle 12345', seededShuffle(baseRows, 12345)],
];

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

// Sortable rate with no-rate rows last; stable, original row order as tie-break.
function sortByBuyRateAscending(rows) {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const ar = a.r.kind === 'buy' ? a.r.rate : Infinity;
      const br = b.r.kind === 'buy' ? b.r.rate : Infinity;
      if (ar !== br) return ar - br;
      return a.i - b.i;
    })
    .map((x) => x.r);
}

// Retained-lot multiset map: rate -> total held grams (zero-holder rows omitted).
function retainedMap(alloc) {
  const map = new Map();
  for (const l of alloc.lots) {
    if (l.held > 0) map.set(String(l.rate), (map.get(String(l.rate)) || 0) + l.held);
  }
  return map;
}

function assertSameRetainedMaps(label, a, b) {
  check(a.size === b.size, `${label}: retained rate count ${a.size} != ${b.size}`);
  for (const [rate, grams] of a) {
    check(b.has(rate), `${label}: rate ${rate} missing in other ordering`);
    close(b.get(rate), grams, TOLG, `${label} held grams @ rate ${rate}`);
  }
}

function assertIdentity(figures, label) {
  for (const rate of [98, 70.53]) {
    const u = figures.unrealisedAt(rate);
    const a = figures.allInAt(rate);
    check(Math.abs(figures.ledger.realised + u - a) <= TOLI, `${label}: identity realised+unrealised!=allIn @ ${rate}: ${figures.ledger.realised}+${u}-${a}`);
  }
}

// 29 rows every time.
const ledgers = new Map();
for (const [label, rows] of variants) {
  group(`sample reorder scenario: ${label}`, () => {
    check(rows.length === goldenLedger.rows.length, `row count ${rows.length}`);
    const alloc = allocate(rows);
    check(alloc, 'allocate returned null');
    check(alloc.rows.length === goldenLedger.rows.length, `${label}: allocated rows ${alloc.rows.length}`);
    ledgers.set(label, alloc);
  });
}

group('sample ledger invariants under every ordering', () => {
  for (const [label, rows] of variants) {
    const alloc = ledgers.get(label);
    const figures = computeFigures(alloc);
    close(alloc.gramsHeld, goldenExpected.gramsHeld, TOLG, `${label} gramsHeld`);
    close(alloc.heldCost, goldenExpected.heldCost, TOLM, `${label} heldCost`);
    close(alloc.heldAvgRate, goldenExpected.heldAvgRate, TOLR, `${label} heldAvgRate`);
    close(alloc.realised, goldenExpected.realised, TOLM, `${label} realised`);
    close(alloc.totalCost, goldenExpected.totalCost, TOLM, `${label} totalCost`);
    close(alloc.totalRevenue, goldenExpected.totalRevenue, TOLM, `${label} totalRevenue`);
    close(alloc.avgBuyRateAll, goldenExpected.avgBuyRateAll, TOLR, `${label} avgBuyRateAll`);
    close(figures.breakEvenRate, goldenExpected.breakEvenRate, TOLR, `${label} breakEvenRate`);
    close(figures.unrealisedAt(98), -7247.0, 0.01, `${label} unrealisedAt(98)`);
    close(figures.allInAt(98), -1921.0, 0.01, `${label} allInAt(98)`);
    close(figures.unrealisedAt(70.53), -14416.67, 0.01, `${label} unrealisedAt(70.53)`);
    close(figures.allInAt(70.53), -9090.67, 0.01, `${label} allInAt(70.53)`);
    assertIdentity(figures, label);
  }
});

group('retained-lot multiset identical across orderings (by rate, not index)', () => {
  const labels = variants.map((v) => v[0]);
  const maps = new Map(labels.map((l) => [l, retainedMap(ledgers.get(l))]));
  for (const label of labels) {
    check(maps.get(label).size === 10, `${label}: retained rate groups ${maps.get(label).size}, expected 10`);
  }
  for (const [a, am] of maps) {
    for (const [b, bm] of maps) {
      assertSameRetainedMaps(`${a} vs ${b}`, am, bm);
    }
  }
  const total = [...maps.get(labels[0]).values()].reduce((a, b) => a + b, 0);
  close(total, goldenExpected.gramsHeld, TOLG, 'sum of retained rate groups != gramsHeld');
});

group('row identity and date preserved; positions move', () => {
  const byOriginalId = new Map(baseRows.map((r) => [String(r.id), r]));
  for (const [label, rows] of variants) {
    const alloc = ledgers.get(label);
    check(alloc.rows.length === goldenLedger.rows.length, `${label}: allocated rows ${alloc.rows.length}`);
    check(alloc.rows.length === rows.length, `${label}: rows length ${alloc.rows.length}`);
    for (let i = 0; i < rows.length; i++) {
      const original = rows[i];
      const id = String(original.id);
      // allocation input must still carry its own identity
      check(alloc.rows.some((r) => String(r.id) === id), `${label}: id ${id} missing from allocated rows`);
      // find the original row and the allocated row carrying the same id
      const origRow = byOriginalId.get(id);
      check(origRow !== undefined, `${label}: id ${id} not in original set`);
      check(origRow.grams === original.grams && origRow.rate === original.rate, `${label}: id ${id} data drifted`);
      const allocated = alloc.rows.find((r) => String(r.id) === id);
      check(allocated !== undefined, `${label}: id ${id} missing from allocation rows`);
      check(allocated.kind === origRow.kind, `${label}: id ${id} kind changed`);
      close(allocated.grams, origRow.grams, 0, `${label}: id ${id} grams changed`);
      close(allocated.rate, origRow.rate, 0, `${label}: id ${id} rate changed`);
      if (origRow.date !== undefined) {
        check(allocated.date === origRow.date, `${label}: id ${id} date changed`);
      } else {
        check(allocated.date === undefined, `${label}: id ${id} gained a date`);
      }
    }
    // positions must actually change for at least the reverse and shuffled variants
    if (label === 'full reverse' || label.startsWith('seeded shuffle')) {
      let moved = 0;
      for (let i = 0; i < baseRows.length; i++) {
        if (String(alloc.rows[i].id) !== String(baseRows[i].id)) moved++;
      }
      check(moved > 0, `${label}: no rows moved, positions should change`);
    }
    // each original row must appear exactly once, at exactly one position
    check(alloc.rows.length === new Set(alloc.rows.map((r) => String(r.id))).size,
      `${label}: duplicate ids in allocated rows`);
  }
});

group('allocation independent of row order (allocated grams multiset, not indices)', () => {
  const signature = (alloc) => alloc.lots
    .map((l) => `${l.grams.toFixed(6)}@${l.rate.toFixed(6)}:${l.held.toFixed(6)}`)
    .sort();
  const baseSig = signature(ledgers.get('original order'));
  for (const [label] of variants) {
    const sig = signature(ledgers.get(label));
    check(JSON.stringify(sig) === JSON.stringify(baseSig), `${label}: (grams,rate,held) multiset differs`);
    check(sig.length === baseSig.length, `${label}: lot count ${sig.length} != ${baseSig.length}`);
  }
});

export { results, failures };