import { readFileSync } from 'node:fs';

import {
  appendTransaction,
  deleteTransaction,
  migrateLog,
  newLog,
  replay,
  reviseTransaction,
} from '../store/logic.js';
import { allocate } from '../js/engine/lofo.js';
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

const goldenLedger = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const goldenExpected = JSON.parse(readFileSync(new URL('../fixtures/sample-expected.json', import.meta.url), 'utf8'));
const fixtureRows = goldenLedger.rows.map((r) => ({
  id: String(r.sheetRow),
  sheetRow: r.sheetRow,
  kind: r.kind,
  grams: r.grams,
  rate: r.rate,
  date: r.date,
}));

function logFromRows(rows) {
  let log = newLog('default');
  for (const row of rows) {
    log = appendTransaction(log, { ...row, id: row.id != null ? row.id : String(row.sheetRow) });
  }
  return log;
}

group('append preserves order and first-append position', () => {
  const log = logFromRows(fixtureRows.slice(0, 5));
  const ledger = replay(log);
  check(ledger.rows.length === 5, `rows ${ledger.rows.length}`);
  check(JSON.stringify(ledger.ids) === JSON.stringify(fixtureRows.slice(0, 5).map((r) => r.id)), 'ids order');
});

group('edit appends a revision rather than overwriting', () => {
  const log = logFromRows(fixtureRows.slice(0, 3));
  const before = replay(log);
  const id = before.rows[1].id;
  const revised = reviseTransaction(log, id, { grams: before.rows[1].grams + 100, rate: before.rows[1].rate });
  const after = replay(revised);
  check(after.rows.length === 3, `rows ${after.rows.length}`);
  check(after.rows[1].id === id, 'same id preserved');
  check(after.rows[1].grams === before.rows[1].grams + 100, 'grams replaced');
  check(after.rows[0].id === before.rows[0].id, 'position of first row unchanged');
  check(after.rows[2].id === before.rows[2].id, 'position of third row unchanged');
  check(revised.records.length === log.records.length + 1, 'one new record');
  const originalAppend = log.records.find((r) => r.type === 'append' && r.row.id === id);
  check(originalAppend.row.grams === before.rows[1].grams, 'original append unchanged');
  const rev = revised.records[revised.records.length - 1];
  check(rev.type === 'revise' && rev.id === id && rev.row.id === id, 'revision references same id');
});

group('edit preserves optional date', () => {
  const rows = fixtureRows.slice(0, 3).map((r) => ({ ...r, date: r.sheetRow === 2 ? '2025-01-15' : undefined }));
  const log = logFromRows(rows);
  const before = replay(log);
  const id2 = before.rows[0].id;
  const revised = reviseTransaction(log, id2, { grams: before.rows[0].grams });
  const after = replay(revised);
  check(after.rows[0].date === '2025-01-15', `date lost: ${after.rows[0].date}`);
});

group('tombstone deletes but keeps history', () => {
  const log = logFromRows(fixtureRows.slice(0, 3));
  const before = replay(log);
  const id = before.rows[2].id;
  const deleted = deleteTransaction(log, id);
  const after = replay(deleted);
  check(after.rows.length === 2, `rows ${after.rows.length}`);
  check(!after.ids.includes(id), 'tombstoned id gone from current');
  check(deleted.records.some((r) => r.type === 'delete' && r.id === id), 'tombstone record present');
});

group('delete of unknown id throws', () => {
  const log = logFromRows(fixtureRows.slice(0, 2));
  let threw = false;
  try {
    deleteTransaction(log, 'nope');
  } catch (err) {
    threw = /no current row/.test(err.message);
  }
  check(threw, 'expected throw for unknown id');
});

group('replay deterministic (repeat calls equal)', () => {
  const log = logFromRows(fixtureRows);
  const a = replay(log);
  const b = replay(log);
  check(JSON.stringify(a.rows) === JSON.stringify(b.rows), 'rows differ');
  check(JSON.stringify(a.ids) === JSON.stringify(b.ids), 'ids differ');
});

group('replay never reorders: edits and deletes preserve position', () => {
  let cur = logFromRows(fixtureRows);
  cur = deleteTransaction(cur, String(fixtureRows[28].id));
  cur = reviseTransaction(cur, String(fixtureRows[5].id), { grams: fixtureRows[5].grams + 1 });
  const after = replay(cur);
  const expected = fixtureRows.filter((r) => r.id !== String(fixtureRows[28].id)).map((r) => r.id);
  check(JSON.stringify(after.ids) === JSON.stringify(expected), `order mismatch: ${after.ids.join(',')}`);
});

group('portfolioId isolation', () => {
  const logA = logFromRows(fixtureRows.slice(0, 3));
  let logB = newLog('other');
  logB = appendTransaction(logB, { id: 'x1', kind: 'buy', grams: 100, rate: 100 });
  const a = replay(logA, { portfolioId: 'default' });
  const b = replay(logB, { portfolioId: 'other' });
  check(a.rows.length === 3, 'default rows');
  check(b.rows.length === 1 && b.rows[0].id === 'x1', 'other rows');
  check(replay(logA, { portfolioId: 'other' }).rows.length === 0, 'cross-portfolio leakage');
});

group('editing a row in one portfolio does not affect another', () => {
  const log = logFromRows(fixtureRows.slice(0, 3));
  const revised = reviseTransaction(log, String(fixtureRows[0].id), { grams: fixtureRows[0].grams + 1 });
  const withOther = appendTransaction(revised, { id: 'x1', kind: 'buy', grams: 100, rate: 100 }, { portfolioId: 'other' });
  const a = replay(withOther, { portfolioId: 'default' });
  const b = replay(withOther, { portfolioId: 'other' });
  check(a.rows.length === 3 && a.rows[0].grams === fixtureRows[0].grams + 1, 'default edited');
  check(b.rows.length === 1 && b.rows[0].id === 'x1' && b.rows[0].grams === 100 && b.rows[0].rate === 100, 'other untouched');
});

group('replay: delete then revises no longer write into wrong slot', () => {
  const a = appendTransaction(newLog('default'), { id: 'A', kind: 'buy', grams: 10, rate: 100 });
  const b = appendTransaction(a, { id: 'B', kind: 'buy', grams: 20, rate: 200 });
  const c = appendTransaction(b, { id: 'C', kind: 'buy', grams: 30, rate: 300 });
  const d = deleteTransaction(c, 'A');
  const e = reviseTransaction(d, 'B', { grams: 21, rate: 200 });
  const f = reviseTransaction(e, 'C', { grams: 31, rate: 300 });
  const after = replay(f);
  check(after.rows.length === 2, `rows ${after.rows.length}`);
  check(after.rows[0].id === 'B' && after.rows[0].grams === 21, `row0 ${after.rows[0] && after.rows[0].id} ${after.rows[0] && after.rows[0].grams}`);
  check(after.rows[1].id === 'C' && after.rows[1].grams === 31, `row1 ${after.rows[1] && after.rows[1].id} ${after.rows[1] && after.rows[1].grams}`);
  check(new Set(after.ids).size === 2, 'ids not unique');
  check(after.ids.join(',') === 'B,C', `ids ${after.ids.join(',')}`);
});

group('delete of a middle row then revise the following rows keeps order', () => {
  let log = newLog('default');
  for (const [id, grams] of [['a', 1], ['b', 2], ['c', 3], ['d', 4]]) {
    log = appendTransaction(log, { id, kind: 'buy', grams, rate: 100 });
  }
  log = deleteTransaction(log, 'b');
  log = reviseTransaction(log, 'c', { grams: 33 });
  log = reviseTransaction(log, 'd', { grams: 44 });
  const after = replay(log);
  check(after.rows.map((r) => r.id).join(',') === 'a,c,d', `ids ${after.ids.join(',')}`);
  check(after.rows[1].grams === 33 && after.rows[2].grams === 44, `grams ${after.rows.map((r) => r.grams).join(',')}`);
});

group('storedH survives replay unchanged on append and revise', () => {
  const log = appendTransaction(newLog('default'), { id: 'x1', kind: 'buy', grams: 21.55, rate: 115.954, storedH: 21.55 });
  const afterAppend = replay(log);
  check(afterAppend.rows.length === 1, `rows ${afterAppend.rows.length}`);
  check(afterAppend.rows[0].storedH === 21.55, `storedH ${afterAppend.rows[0].storedH}`);
  const revised = reviseTransaction(log, 'x1', { grams: 22.55 });
  const afterRevise = replay(revised);
  check(afterRevise.rows.length === 1, `rows ${afterRevise.rows.length}`);
  check(afterRevise.rows[0].storedH === 21.55, `storedH after revise ${afterRevise.rows[0].storedH}`);
  check(afterRevise.rows[0].grams === 22.55, `grams ${afterRevise.rows[0].grams}`);
});

group('storedH omitted stays omitted on replay and revise', () => {
  const log = appendTransaction(newLog('default'), { id: 'y1', kind: 'buy', grams: 5, rate: 10 });
  const afterAppend = replay(log);
  check(afterAppend.rows[0].storedH === undefined, `storedH ${afterAppend.rows[0].storedH}`);
  const revised = reviseTransaction(log, 'y1', { grams: 6 });
  check(replay(revised).rows[0].storedH === undefined, 'storedH resurrected after revise');
});

group('v1 migration to schema 2', () => {
  const v1 = { schema: 1, portfolioId: 'default', rows: fixtureRows.slice(0, 4) };
  const v2 = migrateLog(v1);
  check(v2.schema === 2, 'schema 2');
  check(v2.portfolioId === 'default', 'portfolioId kept');
  const ledger = replay(v2);
  check(JSON.stringify(ledger.ids) === JSON.stringify(fixtureRows.slice(0, 4).map((r) => r.id)), 'migrated order');
  check(ledger.rows.every((r) => r.id !== undefined), 'migrated ids');
});

group('migrateLog on already-v2 is a no-op', () => {
  const log = logFromRows(fixtureRows.slice(0, 2));
  const migrated = migrateLog(log);
  check(migrated === log, 'same object returned');
});

group('replay sample fixture feeds allocate and Σheld matches expected', () => {
  const log = logFromRows(fixtureRows);
  const ledger = replay(log);
  const alloc = allocate(ledger.rows);
  close(alloc.gramsHeld, goldenExpected.gramsHeld, 1e-9, 'Σheld');
  close(alloc.gramsBought, goldenExpected.gramsBought, 1e-9, 'gramsBought');
  close(alloc.gramsSold, goldenExpected.gramsSold, 1e-9, 'gramsSold');
  close(alloc.heldCost, goldenExpected.heldCost, 1e-4, 'heldCost');
  close(alloc.realised, goldenExpected.realised, 1e-4, 'realised');
  close(computeFigures(alloc).breakEvenRate, goldenExpected.breakEvenRate, 1e-6, 'breakEven');
});

group('rejects invalid transaction inputs', () => {
  const log = newLog();
  let threw = false;
  try {
    appendTransaction(log, { id: 'x', kind: 'buy', grams: -1, rate: 100 });
  } catch (err) {
    threw = /grams/.test(err.message);
  }
  check(threw, 'expected grams validation error');
  let threw2 = false;
  try {
    appendTransaction(log, { id: 'y', kind: 'buy', grams: 10, rate: 0 });
  } catch (err) {
    threw2 = /rate/.test(err.message);
  }
  check(threw2, 'expected rate validation error');
});

export { results, failures };
