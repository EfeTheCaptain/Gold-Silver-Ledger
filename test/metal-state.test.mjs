import {
  createAppState,
  DEFAULT_METAL,
  METAL_CONFIG,
  PREFS_KEY,
  readPrefs,
  writePrefs,
} from '../js/state/app-state.js';
import { logKeyFor } from '../store/db.js';
import { autoImportFolderSheet } from '../js/import/folder-sheet.js';
import { newLog, appendTransaction } from '../store/logic.js';
import { buildJsonSnapshot } from '../js/export/exporter.js';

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

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

// Fake metal-aware IndexedDB module: entries keyed by 'log' / 'log:gold'.
function fakeMetalDb() {
  const keys = new Map();
  const state = { savedOptions: [], getLogCalls: [], saveCalls: 0 };
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const keyFor = (opts) => (opts && typeof opts === 'object'
    ? (opts.metal === 'gold' ? 'log:gold' : 'log')
    : (opts === 'gold' ? 'log:gold' : 'log'));
  return {
    keys,
    state,
    async getLog(metal) {
      state.getLogCalls.push(metal);
      const k = keyFor(metal);
      const log = keys.get(k);
      return log ? clone(log) : newLog('default');
    },
    async saveLog(log, options = {}) {
      state.saveCalls += 1;
      state.savedOptions.push(options);
      const k = keyFor(options);
      keys.set(k, clone(log));
      return { key: k, portfolioId: 'default', schema: 2, log, savedAt: '2026-01-01T00:00:00.000Z' };
    },
    async saveLogIfEmpty(log, options = {}) {
      const k = keyFor(options);
      const existing = keys.get(k);
      if (existing && Array.isArray(existing.records) && existing.records.length > 0) {
        return { written: false, savedAt: null };
      }
      keys.set(k, clone(log));
      return { written: true, savedAt: '2026-01-01T00:00:00.000Z' };
    },
    async readAll() {
      const out = [];
      for (const [key, log] of keys.entries()) out.push({ key, savedAt: '2026-01-01T00:00:00.000Z', log });
      return out;
    },
  };
}

async function testPrefsShapeAndLegacyMigration() {
  const fresh = readPrefs(fakeStorage());
  check(fresh.metal === 'silver', 'default metal silver');
  check(fresh.rates && fresh.rates.silver === null && fresh.rates.gold === null, 'rates {silver:null,gold:null}');
  check(!('rate' in fresh), 'no top-level rate key in fresh prefs');

  const legacyRaw = {
    lang: 'en',
    plainDecimal: true,
    bandEdge: 8,
    rate: { value: 98, provenance: 'typed', at: '2026-12-20T00:00:00.000Z', sourceId: null },
  };
  const st = fakeStorage({ [PREFS_KEY]: JSON.stringify(legacyRaw) });
  const migrated = readPrefs(st);
  check(migrated.rates.silver && migrated.rates.silver.value === 98, 'legacy rate migrated into rates.silver');
  check(migrated.rates.gold === null, 'gold rate stays null');
  check(migrated.lang === 'en' && migrated.plainDecimal === true, 'other prefs preserved');
  check(migrated.metal === 'silver', 'metal defaults silver');

  const ok = writePrefs(migrated, st);
  check(ok === true, 'writePrefs true');
  const written = JSON.parse(st.getItem(PREFS_KEY));
  check(!('rate' in written), 'written prefs carry no top-level rate');
  check(written.rates && written.rates.silver && written.rates.silver.value === 98, 'written rates.silver kept');
  check(written.metal === 'silver' && written.bandEdge === 8, 'written metal/bandEdge');

  const roundTrip = readPrefs(st);
  check(roundTrip.rates.silver.value === 98, 'round-trip keeps silver rate');
  check(DEFAULT_METAL === 'silver', 'DEFAULT_METAL is silver');
  check(METAL_CONFIG.gold.logKey === 'log:gold' && METAL_CONFIG.silver.logKey === 'log', 'METAL_CONFIG keys');
}

async function testLogKeyFor() {
  check(logKeyFor() === 'log', 'default log');
  check(logKeyFor('silver') === 'log', 'silver log');
  check(logKeyFor('gold') === 'log:gold', 'gold log');
  check(logKeyFor({ metal: 'gold' }) === 'log:gold', 'object gold log');
  check(logKeyFor({ metal: 'silver' }) === 'log', 'object silver log');
  check(logKeyFor({ metal: 'bogus' }) === 'log', 'bogus falls to silver log');
}

async function testMetalSwitchIsolation() {
  const db = fakeMetalDb();
  const app = createAppState({ db });
  await app.init();
  let snap = app.getState();
  check(snap.metal === 'silver', 'default silver');
  check(snap.rate && snap.rate.value === null, 'rate is normalized object even when unset');
  check(app.addRow({ kind: 'buy', grams: 10, rate: 100 }) === true, 'silver buy accepted');
  check((await app._internal.saveNow()) === true, 'silver saved');
  check(db.keys.get('log').records.length === 1, 'silver written to log');
  check(!db.keys.has('log:gold'), 'gold untouched');

  check((await app.setMetal('gold')) === true, 'setMetal gold true');
  snap = app.getState();
  check(snap.metal === 'gold', 'state metal gold');
  check(snap.log.records.length === 0, 'gold log starts empty');
  check(app.addRow({ kind: 'buy', grams: 5, rate: 200 }) === true, 'gold buy accepted');
  check((await app._internal.saveNow()) === true, 'gold saved');
  check(db.keys.get('log:gold').records.length === 1, 'gold written to log:gold');
  check(db.keys.get('log').records.length === 1, 'silver log still has 1 record');

  check((await app.setMetal('nope')) === false, 'setMetal invalid false');
  check(app.getState().metal === 'gold', 'invalid switch is a no-op');

  check((await app.setMetal('silver')) === true, 'back to silver');
  snap = app.getState();
  check(snap.metal === 'silver', 'metal silver');
  check(snap.log.records.length === 1, 'silver rows restored');
  check(snap.log.records[0].row.grams === 10, 'silver row is the silver one');
  app._internal.dispose();
}

async function testExistingGoldLogLoads() {
  const db = fakeMetalDb();
  let gold = newLog('default');
  gold = appendTransaction(gold, { id: 'g1', kind: 'buy', grams: 3, rate: 300 });
  db.keys.set('log:gold', gold);
  const app = createAppState({ db });
  await app.init();
  check(app.getState().log.records.length === 0, 'silver still empty');
  await app.setMetal('gold');
  check(app.getState().log.records.length === 1, 'gold records loaded from log:gold');
  check(app.getState().rows.length === 1 && app.getState().rows[0].id === 'g1', 'gold row present');
  app._internal.dispose();
}

async function testExportJsonMetalAndFilename() {
  const db = fakeMetalDb();
  const app = createAppState({ db });
  await app.init();
  app.addRow({ kind: 'buy', grams: 10, rate: 100 });

  const downloads = [];
  const hadDocument = 'document' in globalThis;
  const prevDocument = globalThis.document;
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;
  try {
    globalThis.document = {
      createElement: () => ({
        href: '',
        download: '',
        click() {},
        remove() {},
      }),
      body: {
        appendChild(a) { downloads.push(a.download); },
      },
    };
    URL.createObjectURL = () => 'blob:fake';
    URL.revokeObjectURL = () => {};

    const silverBlob = await app.exportJson();
    check(silverBlob != null, 'silver export blob');
    const silverSnap = JSON.parse(await silverBlob.text());
    check(silverSnap.metal === 'silver', 'silver snapshot.metal');
    check(downloads[downloads.length - 1].startsWith('gumus-defteri-'), 'silver filename stem');
    check(downloads[downloads.length - 1].endsWith('.json'), 'silver filename json');

    await app.setMetal('gold');
    app.addRow({ kind: 'buy', grams: 5, rate: 200 });
    const goldBlob = await app.exportJson();
    check(goldBlob != null, 'gold export blob');
    const goldSnap = JSON.parse(await goldBlob.text());
    check(goldSnap.metal === 'gold', 'gold snapshot.metal');
    check(downloads[downloads.length - 1].startsWith('altin-defteri-'), 'gold filename stem');
    check(downloads[downloads.length - 1].endsWith('.json'), 'gold filename json');
  } finally {
    if (hadDocument) globalThis.document = prevDocument;
    else delete globalThis.document;
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
    app._internal.dispose();
  }
}

async function testAutoImportGoldGuards() {
  const db = fakeMetalDb();
  const app = createAppState({ db });
  await app.init();
  await app.setMetal('gold');
  const fakeFile = { name: 'x.xlsx', arrayBuffer: async () => new ArrayBuffer(0) };

  check((await app.autoImportIfEmpty(fakeFile)) === 'skipped', 'autoImportIfEmpty on gold skipped');
  check((await app.autoImportIfEmpty(fakeFile, 'silver')) === 'skipped', 'cross-metal autoImport skipped while gold active');
  check(!db.keys.has('log:gold') && !db.keys.has('log'), 'no log written by guarded auto-import');

  let fetched = 0;
  const res = await autoImportFolderSheet({
    log: app.getState().log,
    app,
    metal: 'gold',
    fetchSheet: async () => { fetched += 1; return { name: 'x.xlsx', file: fakeFile }; },
  });
  check(res === 'skipped', 'folder import skipped for gold');
  check(fetched === 0, 'folder fetch not even attempted for gold');
  check(!db.keys.has('log:gold') && !db.keys.has('log'), 'no log written after folder guard');
  app._internal.dispose();
}

async function testRateSeparationAcrossSwitch() {
  const db = fakeMetalDb();
  const app = createAppState({ db });
  await app.init();
  app.setRate(98, 'typed');
  check(app.getState().rate.value === 98, 'silver rate set');
  check(app.getState().rate.provenance === 'typed', 'silver provenance');
  await app.setMetal('gold');
  check(app.getState().rate.value === null, 'gold rate starts null after switch');
  app.setRate(50, 'typed');
  check(app.getState().rate.value === 50, 'gold rate set');
  await app.setMetal('silver');
  check(app.getState().rate.value === 98, 'silver rate intact after round-trip');
  check(app.prefs.rates.silver.value === 98, 'prefs.rates.silver kept');
  check(app.prefs.rates.gold.value === 50, 'prefs.rates.gold kept');
  app._internal.dispose();
}

async function testJsonImportOnActiveMetal() {
  const db = fakeMetalDb();
  const app = createAppState({ db });
  await app.init();
  await app.setMetal('gold');

  // Workbook on gold is refused and writes nothing.
  const wbRes = await app.importFile({ name: 'book.xlsx', arrayBuffer: async () => new ArrayBuffer(8) });
  check(wbRes && wbRes.ok === false && wbRes.reason === 'workbook-on-gold', 'workbook refused on gold');
  check(app.getPendingImport() === null, 'no pending import after gold workbook refusal');

  // JSON snapshot exported as silver still imports into the active (gold) log.
  const snap = buildJsonSnapshot([{ id: 'j1', sheetRow: 2, kind: 'buy', grams: 10, rate: 100 }], { metal: 'silver' });
  check(snap.format === 'silver-ledger-export' && snap.version === 2, 'snapshot format/version');
  const bytes = new TextEncoder().encode(JSON.stringify(snap));
  const diff = await app.importFile({ name: 'snap.json', arrayBuffer: async () => bytes.buffer });
  check(diff && diff.summary && diff.summary.added === 1, 'json diff added 1');
  check(await app.confirmImport() === true, 'confirm import true');
  check(app._internal.getLog().records.length === 1, 'gold log has imported row');
  check((await app._internal.saveNow()) === true, 'gold save true');
  check(db.keys.get('log:gold').records.length === 1, 'import written to log:gold');
  check(!db.keys.has('log'), 'silver log untouched by gold json import');

  // Snapshot without metal field also imports into active metal (no refusal).
  await app.setMetal('silver');
  const noMetal = { rows: [{ id: 'm1', sheetRow: 9, kind: 'buy', grams: 2, rate: 50 }] };
  const bytes2 = new TextEncoder().encode(JSON.stringify(noMetal));
  const diff2 = await app.importFile({ name: 'plain.json', arrayBuffer: async () => bytes2.buffer });
  check(diff2 && diff2.summary.added === 1, 'no-metal snapshot adds row on silver');
  await app.confirmImport();
  check(app._internal.getLog().records.length === 1, 'silver log has imported row');
  app._internal.dispose();
}

export default async function run() {
  await group('prefs: default shape, legacy rate migration, writePrefs drops top-level rate', testPrefsShapeAndLegacyMigration);
  await group('logKeyFor: silver/gold/object mapping', testLogKeyFor);
  await group('setMetal: gold and silver logs isolated under log and log:gold', testMetalSwitchIsolation);
  await group('setMetal gold loads an existing log:gold ledger', testExistingGoldLogLoads);
  await group('exportJson: snapshot.metal and altin/gumus filenames', testExportJsonMetalAndFilename);
  await group('auto-import guards: gold never auto-imports; cross-metal skipped', testAutoImportGoldGuards);
  await group('rates: silver and gold rates stay separate across metal switch', testRateSeparationAcrossSwitch);
  await group('import: JSON acts on active metal; workbook refused on gold', testJsonImportOnActiveMetal);
  return { results, failures };
}
