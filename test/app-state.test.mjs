import { createAppState, DEFAULT_BAND_EDGE } from '../js/state/app-state.js';
import { newLog, appendTransaction, replay } from '../store/logic.js';

const results = [];
const failures = [];

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function group(name, fn) {
  try {
    await fn();
    results.push({ group: name, passed: 1, failed: 0 });
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    failures.push({ group: name, message });
    results.push({ group: name, passed: 0, failed: 1 });
  }
}

function fakeDb() {
  const state = {
    getLogCalls: 0,
    saveLogCalls: 0,
    getLogFails: false,
    saveLogFailsOnce: false,
    savedLogs: [],
  };
  return {
    state,
    async getLog() {
      state.getLogCalls += 1;
      if (state.getLogFails) throw new Error('fake db: unavailable');
      return null;
    },
    async saveLog(log) {
      state.saveLogCalls += 1;
      if (state.saveLogFailsOnce) {
        state.saveLogFailsOnce = false;
        throw new Error('fake db: write failed');
      }
      state.savedLogs.push(JSON.parse(JSON.stringify(log)));
      return { key: 'log', portfolioId: 'default', schema: 2, log, savedAt: '2026-01-01T00:00:00.000Z' };
    },
    async readAll() {
      return [];
    },
  };
}

async function testAddRow() {
  const db = fakeDb();
  const app = createAppState({ db });
  await app.init();
  check(app.getState().ready === true, 'ready');
  check(app.addRow({ kind: 'buy', grams: 100, rate: 100 }) === true, 'buy accepted');
  check(app.addRow({ kind: 'sell', grams: 150, rate: 110 }) === false, 'oversell sell rejected');
  check(app._internal.getLog().records.length === 1, 'log unchanged after oversell');
  check(app.addRow({ kind: 'sell', grams: 50, rate: 110 }) === true, 'valid sell accepted');
  check(app._internal.getLog().records.length === 2, 'log has sell record');
  app._internal.dispose();
}

async function testReorder() {
  const db = fakeDb();
  const app = createAppState({ db });
  await app.init();
  check(app.addRow({ kind: 'buy', grams: 100, rate: 10 }) === true, 'r1');
  check(app.addRow({ kind: 'buy', grams: 100, rate: 20 }) === true, 'r2');
  check(app.addRow({ kind: 'buy', grams: 100, rate: 30 }) === true, 'r3');
  const snap0 = app.getState();
  const ids = snap0.rows.map((r) => r.id);
  check(ids.length === 3, 'three rows');
  const ok = await app.reorderRows([ids[2], ids[0], ids[1]]);
  check(ok === true, 'reorder true');
  const snap1 = app.getState();
  check(JSON.stringify(snap1.rows.map((r) => r.id)) === JSON.stringify([ids[2], ids[0], ids[1]]), 'replay order changed');
  check(JSON.stringify(snap1.figures.totals) === JSON.stringify(snap0.figures.totals), 'figures equal');
  app._internal.dispose();
}

async function testFailedLoad() {
  const db = fakeDb();
  db.state.getLogFails = true;
  const app = createAppState({ db });
  await app.init();
  check(app.getState().ready === true, 'ready despite load failure');
  check(app.getState().error != null, 'error recorded');
  check(db.state.saveLogCalls === 0, 'saveLog never called');
  check(app.addRow({ kind: 'buy', grams: 10, rate: 5 }) === false, 'addRow blocked while load failed');
  check(app._internal.getLog().records.length === 0, 'log untouched');
  db.state.getLogFails = false;
  await app.init();
  check(app.getState().error === null, 'error cleared on fresh init');
  check(app.addRow({ kind: 'buy', grams: 10, rate: 5 }) === true, 'addRow works after fresh init');
  const p = app._internal.saveNow();
  check((await p) === true, 'saveNow true');
  check(db.state.saveLogCalls === 1, 'saveLog called');
  app._internal.dispose();
}

async function testSaveSerialisation() {
  const db = fakeDb();
  const app = createAppState({ db });
  await app.init();
  let log1 = newLog('default');
  log1 = appendTransaction(log1, { id: 'r1', kind: 'buy', grams: 10, rate: 5 });
  let log2 = newLog('default');
  log2 = appendTransaction(log2, { id: 'r1', kind: 'buy', grams: 10, rate: 5 });
  log2 = appendTransaction(log2, { id: 'r2', kind: 'buy', grams: 10, rate: 6 });
  app._internal.setLog(log1);
  const p1 = app._internal.saveNow();
  app._internal.setLog(log2);
  const p2 = app._internal.saveNow();
  check((await p1) === true, 'p1 true');
  check((await p2) === true, 'p2 true');
  check(db.state.saveLogCalls === 2, 'two saveLog calls');
  check(db.state.savedLogs.every((l) => l.records.length === 2), 'both writes used the latest log');
  app._internal.dispose();
}

async function testSaveRetry() {
  const db = fakeDb();
  db.state.saveLogFailsOnce = true;
  const app = createAppState({ db });
  await app.init();
  let baseLog = newLog('default');
  baseLog = appendTransaction(baseLog, { id: 'r1', kind: 'buy', grams: 10, rate: 5 });
  app._internal.setLog(baseLog);
  const p = app._internal.saveNow();
  check((await p) === false, 'first saveNow false');
  check(db.state.saveLogCalls === 1, 'saveLog attempted once');
  check(app._internal.isDirty() === true, 'logDirty kept');
  await new Promise((r) => setTimeout(r, 2300));
  check(db.state.saveLogCalls === 2, 'retry saveLog');
  check(app._internal.isDirty() === false, 'logDirty false after retry');
  app._internal.dispose();
}

async function testPersistentlyFailingSave() {
  const state = { saveLogCalls: 0 };
  const db = {
    async getLog() { return null; },
    async saveLog() {
      state.saveLogCalls += 1;
      throw new Error('fake db: write failed');
    },
    async readAll() { return []; },
  };
  const app = createAppState({ db });
  await app.init();
  let log = newLog('default');
  log = appendTransaction(log, { id: 'r1', kind: 'buy', grams: 10, rate: 5 });
  app._internal.setLog(log);
  const p = app._internal.saveNow();
  check((await p) === false, 'first saveNow false');
  check(state.saveLogCalls === 1, 'one initial call');
  check(app._internal.isDirty() === true, 'logDirty true');
  await new Promise((r) => setTimeout(r, 4500));
  check(state.saveLogCalls === 2, 'exactly one retry (got ' + state.saveLogCalls + ')');
  check(app._internal.isDirty() === true, 'logDirty stays true');
  check(app.addRow({ kind: 'buy', grams: 20, rate: 6 }) === true, 'new edit accepted');
  await new Promise((r) => setTimeout(r, 800));
  check(state.saveLogCalls === 3, 'fresh attempt after new edit (got ' + state.saveLogCalls + ')');
  await new Promise((r) => setTimeout(r, 2600));
  check(state.saveLogCalls === 4, 'fresh retry once, no more (got ' + state.saveLogCalls + ')');
  check(state.saveLogCalls < 5, 'no endless retries');
  app._internal.dispose();
}

async function testRecomputeBandEdgeValidation() {
  const app = createAppState({ db: fakeDb() });
  await app.init();
  let snap = app.recompute(101);
  check(snap.bandEdge === DEFAULT_BAND_EDGE, '101 falls back to default');
  snap = app.recompute(0);
  check(snap.bandEdge === DEFAULT_BAND_EDGE, '0 falls back to default');
  snap = app.recompute(NaN);
  check(snap.bandEdge === DEFAULT_BAND_EDGE, 'NaN falls back to default');
  snap = app.recompute(8);
  check(snap.bandEdge === 8, '8 used');
  snap = app.recompute(50);
  check(snap.bandEdge === 50, '50 used');
  app._internal.dispose();
}

async function testAutoImportSkip() {
  const db = fakeDb();
  const app = createAppState({ db });
  await app.init();
  check(app.addRow({ kind: 'buy', grams: 1, rate: 1 }) === true, 'row added');
  const res = await app.autoImportIfEmpty({ name: 'x.xlsx', arrayBuffer: async () => new ArrayBuffer(0) });
  check(res === 'skipped', 'res=' + res);
  check(db.state.saveLogCalls === 0, 'saveLogCalls=' + db.state.saveLogCalls);
  app._internal.dispose();
}

async function testConfirmImport() {
  const db = fakeDb();
  const app = createAppState({ db });
  await app.init();
  let baseLog = newLog('default');
  baseLog = appendTransaction(baseLog, { id: 'row-7', kind: 'buy', grams: 100, rate: 50, sheetRow: 31 });
  app._internal.setLog(baseLog);
  // pendingImport.rows (= diff.resultingRows) carries the stored id on matched rows.
  app._internal.setPendingImport([{ id: 'row-7', kind: 'buy', grams: 100, rate: 50, sheetRow: 31 }]);
  const ok = await app.confirmImport();
  check(ok === true, 'identical confirmImport true');
  check(app._internal.getLog().records.length === 1, 'records unchanged');
  check(db.state.saveLogCalls === 0, 'no save on no-change confirm');
  check(app.getPendingImport() === null, 'pendingImport cleared');

  const app2 = createAppState({ db: fakeDb() });
  await app2.init();
  let baseLog2 = newLog('default');
  baseLog2 = appendTransaction(baseLog2, { id: 'row-7', kind: 'buy', grams: 100, rate: 50, sheetRow: 31 });
  app2._internal.setLog(baseLog2);
  app2._internal.setPendingImport([{ id: 'row-7', kind: 'buy', grams: 100, rate: 60, sheetRow: 31 }]);
  const ok2 = await app2.confirmImport();
  check(ok2 === true, 'changed confirmImport true');
  const log2 = app2._internal.getLog();
  check(log2.records.length === 2, 'one revise record added');
  check(log2.records[1].type === 'revise' && log2.records[1].id === 'row-7', 'revise of row-7');
  const rows = replay(log2).rows;
  check(rows.length === 1 && rows[0].id === 'row-7' && rows[0].rate === 60, 'row-7 revised to rate 60');
  app._internal.dispose();
  app2._internal.dispose();
}

async function testSetScreen() {
  const db = fakeDb();
  const app = createAppState({ db });
  await app.init();
  check(app.getState().screen === 'range', 'default screen is range');
  app.setScreen('data');
  check(app.getState().screen === 'data', 'setScreen data');
  app.setScreen('nonsense');
  check(app.getState().screen === 'data', 'invalid screen ignored');
  app.setScreen('ledger');
  check(app.getState().screen === 'ledger', 'setScreen ledger still works');
  app._internal.dispose();
}

export default async function run() {
  await group('addRow: oversell rejected, valid sell accepted', testAddRow);
  await group('reorderRows: full id list, order changes, figures equal', testReorder);
  await group('failed load blocks mutations and saving until fresh init', testFailedLoad);
  await group('saveNow: overlapping calls serialised to latest log', testSaveSerialisation);
  await group('saveNow: failure retries once then logDirty false', testSaveRetry);
  await group('persistently failing save retries exactly once per streak', testPersistentlyFailingSave);
  await group('recompute bandEdge validation mirrors setBandEdge', testRecomputeBandEdgeValidation);
  await group('confirmImport: identical re-import records nothing; changed rate revises row-7', testConfirmImport);
  await group('autoImportIfEmpty skip', testAutoImportSkip);
  await group('setScreen accepts data, ignores invalid screens', testSetScreen);
  return { results, failures };
}
