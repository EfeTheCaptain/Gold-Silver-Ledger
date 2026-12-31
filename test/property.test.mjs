import { allocate } from '../js/engine/lofo.js';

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

// Seeded PRNG (mulberry32).
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOL = 1e-6;

function makeLedger(rng) {
  const n = 1 + Math.floor(rng() * 12);
  const rows = [];
  let buys = 0;
  // generate buys first
  const nb = 1 + Math.floor(rng() * 6);
  const buyGrams = [];
  for (let i = 0; i < nb; i++) {
    const g = Math.round((0.1 + rng() * 19.9) * 100) / 100;
    buyGrams.push(g);
    rows.push({ kind: 'buy', grams: g, rate: Math.round((80 + rng() * 60) * 1000) / 1000, id: `b${i}` });
  }
  const totalBuy = buyGrams.reduce((s, x) => s + x, 0);
  // sells: ensure total <= totalBuy
  const ns = Math.floor(rng() * 6);
  let remaining = totalBuy;
  for (let i = 0; i < ns; i++) {
    const maxG = Math.max(0.01, remaining / Math.max(1, ns - i));
    const g = Math.round(Math.min(maxG, 0.1 + rng() * Math.min(19.9, maxG)) * 100) / 100;
    if (g <= 0) continue;
    remaining -= g;
    rows.push({ kind: 'sell', grams: g, rate: Math.round((80 + rng() * 60) * 1000) / 1000, id: `s${i}` });
  }
  // shuffle rows to mix buys/sells (row order load-bearing but still valid)
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  return rows;
}

group('randomized ledgers: no grams invented or lost', () => {
  const rng = makeRng(20250308);
  let checked = 0;
  for (let t = 0; t < 300; t++) {
    const rows = makeLedger(rng);
    const alloc = allocate(rows);
    const bought = rows.filter((r) => r.kind === 'buy').reduce((s, r) => s + r.grams, 0);
    const sold = rows.filter((r) => r.kind === 'sell').reduce((s, r) => s + r.grams, 0);
    check(Math.abs(alloc.gramsHeld - (bought - sold)) <= 1e-9, `gramsHeld mismatch t=${t}`);
    check(Math.abs(alloc.gramsBought - bought) <= 1e-9, `gramsBought mismatch t=${t}`);
    check(Math.abs(alloc.gramsSold - sold) <= 1e-9, `gramsSold mismatch t=${t}`);
    // no negative lots
    for (const l of alloc.lots) {
      check(l.held >= -TOL, `negative held t=${t} lot ${l.index}`);
      check(l.consumed >= -TOL, `negative consumed t=${t} lot ${l.index}`);
    }
    // sum held
    let sumHeld = 0;
    for (const v of alloc.heldByBuy.values()) sumHeld += v;
    check(Math.abs(sumHeld - alloc.gramsHeld) <= 1e-9, `sum held mismatch t=${t}`);
    checked++;
  }
  check(checked >= 200, `only ${checked} valid ledgers`);
});

group('consume never exceeds held', () => {
  const rng = makeRng(999);
  for (let t = 0; t < 100; t++) {
    const rows = makeLedger(rng);
    const alloc = allocate(rows);
    const held = alloc.gramsHeld;
    // consume more than held
    const plan = alloc.consume(held + 5);
    const total = plan.reduce((s, x) => s + x.grams, 0);
    check(total <= held + 1e-9, `consume exceeded held t=${t}: ${total} > ${held}`);
    // consume exact held
    const plan2 = alloc.consume(held);
    const total2 = plan2.reduce((s, x) => s + x.grams, 0);
    check(Math.abs(total2 - held) <= 1e-9, `consume exact held mismatch t=${t}`);
    // consume 0
    const plan0 = alloc.consume(0);
    check(plan0.length === 0, `consume 0 should be empty t=${t}`);
  }
});

group('edit sequences preserve invariants', () => {
  const rng = makeRng(777);
  let checked = 0;
  for (let t = 0; t < 150; t++) {
    const rows = makeLedger(rng);
    // apply a few random edits
    const edited = rows.map((r) => ({ ...r }));
    const ops = 1 + Math.floor(rng() * 4);
    for (let o = 0; o < ops; o++) {
      const choice = Math.floor(rng() * 4);
      if (choice === 0 && edited.length > 0) {
        // mutate grams of a random row
        const i = Math.floor(rng() * edited.length);
        const delta = Math.round((rng() * 4 - 2) * 100) / 100;
        edited[i].grams = Math.max(0, Math.round((edited[i].grams + delta) * 100) / 100);
      } else if (choice === 1 && edited.length > 1) {
        // swap two rows
        const i = Math.floor(rng() * edited.length);
        const j = Math.floor(rng() * edited.length);
        [edited[i], edited[j]] = [edited[j], edited[i]];
      } else if (choice === 2) {
        // add a buy row
        edited.push({ kind: 'buy', grams: Math.round((1 + rng() * 5) * 100) / 100, rate: Math.round((80 + rng() * 60) * 1000) / 1000, id: `bX${t}` });
      } else if (choice === 3 && edited.length > 1) {
        // remove a row
        const i = Math.floor(rng() * edited.length);
        edited.splice(i, 1);
      }
    }
    // ensure sold <= bought; if not, skip
    const bought = edited.filter((r) => r.kind === 'buy').reduce((s, r) => s + r.grams, 0);
    const sold = edited.filter((r) => r.kind === 'sell').reduce((s, r) => s + r.grams, 0);
    if (sold > bought + 1e-9) continue;
    if (edited.length === 0) continue;
    const alloc = allocate(edited);
    check(Math.abs(alloc.gramsHeld - (bought - sold)) <= 1e-9, `edit gramsHeld mismatch t=${t}`);
    for (const l of alloc.lots) {
      check(l.held >= -TOL, `edit negative held t=${t}`);
    }
    let sumHeld = 0;
    for (const v of alloc.heldByBuy.values()) sumHeld += v;
    check(Math.abs(sumHeld - alloc.gramsHeld) <= 1e-9, `edit sum held mismatch t=${t}`);
    checked++;
  }
  check(checked >= 50, `only ${checked} valid edit sequences`);
});

export { results, failures };
