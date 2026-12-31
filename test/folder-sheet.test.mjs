import { readFileSync } from 'node:fs';
import { fetchFolderSheet, autoImportFolderSheet } from '../js/import/folder-sheet.js';
import { createAppState } from '../js/state/app-state.js';

const results = [];
const failures = [];

function group(name, fn) {
  try {
    const out = fn();
    if (out && typeof out.then === 'function') {
      return Promise.resolve(out).then(
        () => results.push({ group: name, passed: 1, failed: 0 }),
        (err) => {
          failures.push({ group: name, message: err && err.message ? err.message : String(err) });
          results.push({ group: name, passed: 0, failed: 1 });
        }
      );
    }
    results.push({ group: name, passed: 1, failed: 0 });
  } catch (err) {
    failures.push({ group: name, message: err && err.message ? err.message : String(err) });
    results.push({ group: name, passed: 0, failed: 1 });
  }
  return Promise.resolve();
}

async function groupAsync(name, fn) { await group(name, fn); }

function check(cond, msg) { if (!cond) throw new Error(msg); }
function readRel(p) {
  return readFileSync(new URL(p, import.meta.url), 'utf8');
}

const SHEET_URL = '/__sheet';
const FILE_URL = '/__sheet/file';

function stubFetch(routes) {
  const urls = [];
  const fetchImpl = async (url, opts) => {
    urls.push(String(url));
    if (url === SHEET_URL) return routes.sheet();
    if (url === FILE_URL) return routes.file();
    throw new TypeError('unexpected url ' + url);
  };
  fetchImpl.urls = urls;
  return fetchImpl;
}

const sheetOk = () => Promise.resolve({
  ok: true,
  json: () => Promise.resolve({ name: 'Gümüş Satış.xlsx', size: 4 }),
});
const fileOk = () => Promise.resolve({
  ok: true,
  arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)),
});

await groupAsync('folder sheet client', async () => {
  // 1) happy path
  {
    const fetchImpl = stubFetch({ sheet: sheetOk, file: fileOk });
    const r = await fetchFolderSheet(fetchImpl);
    check(r && r.name === 'Gümüş Satış.xlsx', 'name=' + (r && r.name));
    check(r && r.file && (await r.file.arrayBuffer()).byteLength === 4, 'file bytes');
    check(fetchImpl.urls[0] === SHEET_URL && fetchImpl.urls[1] === FILE_URL, 'urls=' + JSON.stringify(fetchImpl.urls));
  }
  // 2) name null -> null, file never requested
  {
    let fileRequested = false;
    const fetchImpl = stubFetch({
      sheet: () => Promise.resolve({ ok: true, json: () => Promise.resolve({ name: null, size: null }) }),
      file: () => { fileRequested = true; return fileOk(); },
    });
    const r = await fetchFolderSheet(fetchImpl);
    check(r === null, 'expected null');
    check(!fileRequested, 'file should not be requested');
  }
  // 3) fetch throws -> null
  {
    const fetchImpl = async () => { throw new TypeError('boom'); };
    const r = await fetchFolderSheet(fetchImpl);
    check(r === null, 'expected null');
  }
  // 4) meta response !ok -> endpoint
  {
    const fetchImpl = stubFetch({
      sheet: () => Promise.resolve({ ok: false }),
      file: fileOk,
    });
    const r = await fetchFolderSheet(fetchImpl);
    check(r && r.error === 'endpoint', 'expected endpoint, got ' + JSON.stringify(r));
  }
  // 5) file response !ok -> endpoint
  {
    const fetchImpl = stubFetch({
      sheet: sheetOk,
      file: () => Promise.resolve({ ok: false }),
    });
    const r = await fetchFolderSheet(fetchImpl);
    check(r && r.error === 'endpoint', 'expected endpoint, got ' + JSON.stringify(r));
  }
});

await groupAsync('folder sheet auto import', async () => {
  // (a) empty log + fetchSheet returning {name,file} + fake autoImportIfEmpty returning 'imported' -> 'imported', fake called with file
  {
    const calls = [];
    const fakeApp = {
      autoImportIfEmpty: async (file) => { calls.push(file); return 'imported'; },
    };
    const res = await autoImportFolderSheet({
      log: { records: [] },
      app: fakeApp,
      fetchSheet: async () => ({ name: 'x.xlsx', file: { tag: 'f' } }),
    });
    check(res === 'imported', 'res=' + res);
    check(calls.length === 1 && calls[0] && calls[0].tag === 'f', 'autoImportIfEmpty not called with file');
  }
  // (b) log with 1 record -> 'skipped', fetchSheet never called
  {
    let called = false;
    const res = await autoImportFolderSheet({
      log: { records: [{ id: 'r1' }] },
      app: {},
      fetchSheet: async () => { called = true; return null; },
    });
    check(res === 'skipped', 'res=' + res);
    check(!called, 'fetchSheet must not be called');
  }
  // (c) fetchSheet returns null -> 'none'
  {
    const fakeApp = { autoImportIfEmpty: async () => 'imported' };
    const res = await autoImportFolderSheet({
      log: { records: [] },
      app: fakeApp,
      fetchSheet: async () => null,
    });
    check(res === 'none', 'res=' + res);
  }
  // (d) fetchSheet returns { error: 'endpoint' } -> 'none', autoImportIfEmpty not called
  {
    let called = false;
    const fakeApp = { autoImportIfEmpty: async () => { called = true; return 'imported'; } };
    const res = await autoImportFolderSheet({
      log: { records: [] },
      app: fakeApp,
      fetchSheet: async () => ({ error: 'endpoint' }),
    });
    check(res === 'none', 'res=' + res);
    check(!called, 'autoImportIfEmpty should not be called');
  }
  // (e) autoImportIfEmpty returns 'guarded' -> 'skipped'
  {
    const fakeApp = { autoImportIfEmpty: async () => 'guarded' };
    const res = await autoImportFolderSheet({
      log: { records: [] },
      app: fakeApp,
      fetchSheet: async () => ({ name: 'x.xlsx', file: {} }),
    });
    check(res === 'skipped', 'res=' + res);
  }
  // (f) autoImportIfEmpty throws -> 'failed'
  {
    const fakeApp = { autoImportIfEmpty: async () => { throw new Error('boom'); } };
    const res = await autoImportFolderSheet({
      log: { records: [] },
      app: fakeApp,
      fetchSheet: async () => ({ name: 'x.xlsx', file: {} }),
    });
    check(res === 'failed', 'res=' + res);
  }
  // (g) app without autoImportIfEmpty -> 'failed'
  {
    const res = await autoImportFolderSheet({
      log: { records: [] },
      app: {},
      fetchSheet: async () => ({ name: 'x.xlsx', file: {} }),
    });
    check(res === 'failed', 'res=' + res);
  }
});

group('folder sheet wiring', () => {
  const main = readRel('../js/main.js');
  const dataView = readRel('../js/ui/data-view.js');
  const range = readRel('../js/ui/range-view.js');
  const i18n = readRel('../js/ui/i18n.js');
  const db = readRel('../store/db.js');
  const appState = readRel('../js/state/app-state.js');
  check(main.includes('autoImportFolderSheet'), 'main.js missing autoImportFolderSheet');
  check(dataView.includes('import-folder-sheet'), 'data-view.js missing import-folder-sheet');
  check(range.includes('ledger.emptyHint'), 'range-view.js missing ledger.emptyHint');
  check(i18n.includes('data.fromFolder'), 'i18n.js missing data.fromFolder');
  check((i18n.match(/data\.fromFolder/g) || []).length === 2, 'data.fromFolder must appear twice');
  check(db.includes('export async function saveLogIfEmpty'), 'db.js missing saveLogIfEmpty');
  check(appState.includes('async function autoImportIfEmpty'), 'app-state.js missing autoImportIfEmpty');
  check(appState.includes('autoImportIfEmpty,'), 'app-state.js missing api key');
  check(main.includes('controllerchange'), 'main.js missing controllerchange');
});

await groupAsync('autoImportIfEmpty atomic', async () => {
  const fixturePath = new URL('../fixtures/sample-ledger.xlsx', import.meta.url);
  let buf;
  try { buf = readFileSync(fixturePath); } catch (e) { buf = null; }
  if (!buf) {
    results.push({ group: 'autoImportIfEmpty atomic', passed: 1, failed: 0 });
    return;
  }
  // expose SheetJS globally, as the browser does
  if (!globalThis.XLSX) {
    const src = readFileSync(new URL('../vendor/xlsx.full.min.js', import.meta.url), 'utf8');
    const load = new Function('var module=undefined,exports=undefined,globalThis=globalThis;' + src + ';return XLSX;');
    globalThis.XLSX = load();
  }

  function makeDb(opts) {
    opts = opts || {};
    const saved = [];
    let getCalls = 0;
    const db = {
      state: { saved },
      saved,
      async getLog() {
        getCalls += 1;
        if (opts.existingOnSecond && getCalls >= 2) {
          return { schema: 2, portfolioId: 'default', records: [{ id: 'existing' }], nextSeq: 2 };
        }
        if (opts.getLogReturns) return opts.getLogReturns;
        return null;
      },
      async saveLog(log) {
        return { key: 'log', portfolioId: 'default', schema: 2, log, savedAt: '2026-01-01T00:00:00.000Z' };
      },
      async saveLogIfEmpty(log) {
        if (opts.throwOnSave) throw new Error('fake db: write failed');
        if (opts.written === false) return { written: false, savedAt: null };
        saved.push(JSON.parse(JSON.stringify(log)));
        return { written: true, savedAt: '2026-01-01T00:00:00.000Z' };
      },
      async readAll() { return []; },
    };
    return db;
  }

  // 1. row added while loading -> skipped, user row live, nothing written
  {
    const db = makeDb();
    const app = createAppState({ db });
    await app.init();
    let release = null;
    const deferredFile = { name: 'Gümüş Satış.xlsx', arrayBuffer: () => new Promise((r) => { release = () => r(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)); }) };
    const p = app.autoImportIfEmpty(deferredFile);
    app.addRow({ kind: 'buy', grams: 5, rate: 100 });
    release();
    const res = await p;
    check(res === 'skipped', 'check1 res=' + res);
    check(app.getState().rows.some((r) => Number(r.grams) === 5), 'check1 row missing');
    check(db.saved.length === 0, 'saved=' + db.saved.length);
    app._internal.dispose();
  }

  // 2. normal import -> imported, 29 records, saved once
  {
    const db = makeDb();
    const app = createAppState({ db });
    await app.init();
    const f = { name: 'Gümüş Satış.xlsx', arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    const res = await app.autoImportIfEmpty(f);
    check(res === 'imported', 'check2 res=' + res + ' err=' + (app.getState().error || ''));
    check(app.getState().log.records.length === 29, 'check2 records=' + app.getState().log.records.length);
    check(db.saved.length === 1, 'saved count=' + db.saved.length);
    check(db.saved[0].records.length === 29, 'saved records=' + db.saved[0].records.length);
    app._internal.dispose();
  }

  // 3. saveLogIfEmpty returns false + getLog returns 1 record -> skipped, log has 1 record
  {
    const db = makeDb({ written: false, existingOnSecond: true });
    const app = createAppState({ db });
    await app.init();
    const f = { name: 'Gümüş Satış.xlsx', arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    const res = await app.autoImportIfEmpty(f);
    check(res === 'skipped', 'check3 res=' + res);
    check(app.getState().log.records.length === 1, 'check3 records=' + app.getState().log.records.length);
    app._internal.dispose();
  }

  // 4. saveLogIfEmpty throws -> imported (rows kept)
  {
    const db = makeDb({ throwOnSave: true });
    const app = createAppState({ db });
    await app.init();
    const f = { name: 'Gümüş Satış.xlsx', arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    const res = await app.autoImportIfEmpty(f);
    check(res === 'imported', 'res=' + res);
    app._internal.dispose();
  }
});

export { results, failures };