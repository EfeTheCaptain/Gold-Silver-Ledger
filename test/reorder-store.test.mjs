import {
  appendTransaction,
  deleteTransaction,
  newLog,
  replay,
  reorderTransaction,
  reviseTransaction,
} from '../store/logic.js';
import { computeFigures } from '../js/engine/figures.js';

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

function fixtureLog() {
  let log = newLog();
  log = appendTransaction(log, { id: 'a', kind: 'buy', grams: 10, rate: 100 });
  log = appendTransaction(log, { id: 'b', kind: 'buy', grams: 20, rate: 110 });
  log = appendTransaction(log, { id: 'c', kind: 'sell', grams: 5, rate: 120 });
  log = appendTransaction(log, { id: 'd', kind: 'buy', grams: 15, rate: 90 });
  return log;
}

group('reorder sets ids in listed order and preserves rows order', () => {
  const log = fixtureLog();
  const before = replay(log);
  check(before.ids.join(',') === 'a,b,c,d', `append order ${before.ids.join(',')}`);
  const reordered = reorderTransaction(log, ['c', 'a', 'b', 'd']);
  const after = replay(reordered);
  check(JSON.stringify(after.ids) === JSON.stringify(['c', 'a', 'b', 'd']), `ids ${after.ids.join(',')}`);
  check(JSON.stringify(after.rows.map((r) => r.id)) === JSON.stringify(['c', 'a', 'b', 'd']), `rows ${after.rows.map((r) => r.id).join(',')}`);
  check(after.rows.length === after.ids.length, 'rows/ids same length');
});

group('unlisted ids come last in relative order', () => {
  const log = fixtureLog();
  const reordered = reorderTransaction(log, ['d', 'b']);
  const after = replay(reordered);
  check(JSON.stringify(after.ids) === JSON.stringify(['d', 'b', 'a', 'c']), `ids ${after.ids.join(',')}`);
});

group('unknown id skipped', () => {
  const log = fixtureLog();
  const reordered = reorderTransaction(log, ['zzz', 'a']);
  const after = replay(reordered);
  check(after.ids[0] === 'a', `first id ${after.ids[0]}`);
  check(JSON.stringify(after.ids) === JSON.stringify(['a', 'b', 'c', 'd']), `ids ${after.ids.join(',')}`);
  check(!after.ids.includes('zzz'), 'unknown id must not appear');
});

group('original log object not mutated by reorder', () => {
  const log = fixtureLog();
  const before = replay(log);
  const recordCount = log.records.length;
  const reordered = reorderTransaction(log, ['c', 'a', 'b', 'd']);
  check(log.records.length === recordCount, `records ${log.records.length} vs ${recordCount}`);
  check(JSON.stringify(replay(log).ids) === JSON.stringify(before.ids), 'original replay unchanged');
  check(reordered.records.length === recordCount + 1, `new records ${reordered.records.length}`);
});

group('delete of listed id is skipped, deletes only remove row', () => {
  let log = fixtureLog();
  log = deleteTransaction(log, 'b');
  const reordered = reorderTransaction(log, ['b', 'c', 'a', 'd']);
  const after = replay(reordered);
  check(JSON.stringify(after.ids) === JSON.stringify(['c', 'a', 'd']), `ids ${after.ids.join(',')}`);
  check(after.ids.length === 3, `rows ${after.ids.length}`);
});

group('revise after reorder keeps row position; delete removes only row', () => {
  let log = fixtureLog();
  log = reorderTransaction(log, ['c', 'a', 'b', 'd']);
  log = reviseTransaction(log, 'c', { id: 'c', kind: 'sell', grams: 6, rate: 120 });
  let after = replay(log);
  check(JSON.stringify(after.ids) === JSON.stringify(['c', 'a', 'b', 'd']), `order ${after.ids.join(',')}`);
  const revised = after.rows.find((r) => r.id === 'c');
  check(revised && revised.grams === 6, `grams ${revised && revised.grams}`);
  log = deleteTransaction(log, 'b');
  after = replay(log);
  check(JSON.stringify(after.ids) === JSON.stringify(['c', 'a', 'd']), `ids ${after.ids.join(',')}`);
  check(!after.ids.includes('b'), 'deleted id must be gone');
});

group('second reorder replaces first (last wins)', () => {
  let log = fixtureLog();
  log = reorderTransaction(log, ['c', 'a', 'b', 'd']);
  log = reorderTransaction(log, ['d']);
  const after = replay(log);
  check(after.ids[0] === 'd', `first id ${after.ids[0]}`);
  check(JSON.stringify(after.ids) === JSON.stringify(['d', 'a', 'b', 'c']), `ids ${after.ids.join(',')}`);
});

group('no reorder record rows stay in append order', () => {
  const log = fixtureLog();
  const ids = [];
  for (let i = 0; i < 3; i += 1) {
    ids.push(replay(log).ids.join(','));
  }
  check(ids[0] === 'a,b,c,d', `ids ${ids[0]}`);
  check(ids[0] === ids[1] && ids[1] === ids[2], `non-deterministic ${ids.join(' | ')}`);
});

group('figures do not change after reorder', () => {
  const log = fixtureLog();
  const before = replay(log);
  const beforeFigures = computeFigures(before.rows);
  const reordered = reorderTransaction(log, ['c', 'a', 'b', 'd']);
  const after = replay(reordered);
  const afterFigures = computeFigures(after.rows);
  close(afterFigures.gramsHeld, beforeFigures.gramsHeld, 1e-9, 'gramsHeld');
  close(afterFigures.realised, beforeFigures.realised, 1e-9, 'realised');
});

group('guard errors throw exact messages', () => {
  const log = fixtureLog();
  const cases = [
    [() => reorderTransaction(null, []), 'reorderTransaction: log required'],
    [() => reorderTransaction({ schema: 1, rows: [] }, []), 'reorderTransaction: log schema 1 must be migrated via migrateLog first'],
    [() => reorderTransaction(log, 'a'), 'reorderTransaction: orderedIds must be an array'],
  ];
  for (const [fn, expected] of cases) {
    let threw = null;
    try {
      fn();
    } catch (err) {
      threw = err;
    }
    check(threw, `expected throw: ${expected}`);
    check(threw && threw.message === expected, `message: ${threw && threw.message}`);
  }
});

export { results, failures };
