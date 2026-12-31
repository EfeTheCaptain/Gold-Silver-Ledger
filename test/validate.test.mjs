import { validateEntry, validate, validateRow } from '../js/engine/validate.js';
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

const baseRows = [
  { kind: 'buy', grams: 10, rate: 100, id: 'b1' },
  { kind: 'buy', grams: 5, rate: 110, id: 'b2' },
];

group('zero/negative rate refused', () => {
  const r0 = validateEntry({ kind: 'buy', grams: 1, rate: 0 }, baseRows);
  check(r0.blocked === true, 'rate 0 should block');
  check(r0.errors.length > 0, 'rate 0 errors');
  const rn = validateEntry({ kind: 'buy', grams: 1, rate: -5 }, baseRows);
  check(rn.blocked === true, 'negative rate should block');
});

group('oversell refused', () => {
  const r = validateEntry({ kind: 'sell', grams: 100, rate: 105 }, baseRows);
  check(r.blocked === true, 'oversell should block');
  check(r.errors.some((e) => /oversell/i.test(e)), 'oversell error message');
  const ok = validateEntry({ kind: 'sell', grams: 5, rate: 105 }, baseRows);
  check(ok.blocked === false, 'valid sell should pass');
});

group('out-of-band rate is warning not block', () => {
  const r = validateEntry({ kind: 'buy', grams: 1, rate: 1000 }, baseRows);
  check(r.blocked === false, 'out-of-band should not block');
  check(r.warnings.length > 0, 'out-of-band should warn');
  const r2 = validateEntry({ kind: 'buy', grams: 1, rate: 105 }, baseRows);
  check(r2.warnings.length === 0, 'in-band should not warn');
});

group('date never blocks or alters validation', () => {
  const withDate = validateEntry({ kind: 'buy', grams: 1, rate: 105, date: '2025-01-01' }, baseRows);
  const withoutDate = validateEntry({ kind: 'buy', grams: 1, rate: 105 }, baseRows);
  check(withDate.blocked === withoutDate.blocked, 'date changed blocked');
  check(withDate.errors.length === withoutDate.errors.length, 'date changed errors');
  check(withDate.warnings.length === withoutDate.warnings.length, 'date changed warnings');
  // date-only entry still validated by rate/grams, not date
  const weirdDate = validateEntry({ kind: 'buy', grams: 1, rate: 105, date: 'not-a-date' }, baseRows);
  check(weirdDate.blocked === false, 'bad date should not block');
});

group('alias functions exist', () => {
  check(typeof validate === 'function', 'validate alias');
  check(typeof validateRow === 'function', 'validateRow alias');
});

group('validate uses ledger context', () => {
  const ledger = allocate(baseRows);
  const r = validateEntry({ kind: 'sell', grams: 3, rate: 105 }, ledger);
  check(r.blocked === false, 'sell within held via ledger context');
});

export { results, failures };
