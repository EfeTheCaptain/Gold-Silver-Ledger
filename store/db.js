/**
 * store/db.js — thin IndexedDB wrapper over store/logic.js.
 * Browser-only (touches `indexedDB`); every browser global is guarded so importing
 * this file under plain Node does not throw. Not Node-tested (browser-verified at
 * Checkpoint B).
 */
import {
  DEFAULT_PORTFOLIO,
  CURRENT_SCHEMA,
  appendTransaction,
  cloneLog,
  deleteTransaction,
  findRow,
  migrateLog,
  newLog,
  replay,
  reviseTransaction,
} from './logic.js';

const DB_NAME = 'silver-ledger';
const DB_VERSION = CURRENT_SCHEMA;
const STORE = 'ledger';

export function logKeyFor(arg = 'silver') {
  return resolveMetal(arg) === 'gold' ? 'log:gold' : 'log';
}

function resolveMetal(arg) {
  if (arg == null) return 'silver';
  if (typeof arg === 'string') return arg === 'gold' ? 'gold' : 'silver';
  if (typeof arg === 'object') return arg.metal === 'gold' ? 'gold' : 'silver';
  return 'silver';
}

export function openDatabase(options = {}) {
  const { name = DB_NAME, version = DB_VERSION } = options;
  if (typeof indexedDB === 'undefined') {
    throw new Error('db: indexedDB is not available in this environment');
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'key' });
        store.createIndex('portfolioId', 'portfolioId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('db: open failed'));
    request.onblocked = () => reject(new Error('db: open blocked'));
  });
}

export async function getLog(arg = 'silver') {
  const metal = resolveMetal(arg);
  const key = logKeyFor(metal);
  const db = await openDatabase();
  try {
    const raw = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!raw || !raw.log) {
      return newLog();
    }
    return migrateLog(raw.log);
  } finally {
    db.close();
  }
}

export async function saveLog(log, options = {}) {
  const metal = resolveMetal(options);
  const key = logKeyFor(metal);
  const db = await openDatabase();
  try {
    const payload = {
      key,
      portfolioId: options.portfolioId || log.portfolioId || DEFAULT_PORTFOLIO,
      schema: CURRENT_SCHEMA,
      log,
      savedAt: options.savedAt || new Date().toISOString(),
    };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('db: transaction aborted'));
    });
    return payload;
  } finally {
    db.close();
  }
}

export async function saveLogIfEmpty(log, options = {}) {
  const metal = resolveMetal(options);
  const key = logKeyFor(metal);
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const req = store.get(key);
      let written = false;
      let savedAt = null;
      req.onsuccess = () => {
        const raw = req.result;
        const existing = raw && raw.log && Array.isArray(raw.log.records) ? raw.log : null;
        if (existing && existing.records.length > 0) return;
        savedAt = options.savedAt || new Date().toISOString();
        store.put({
          key,
          portfolioId: options.portfolioId || log.portfolioId || DEFAULT_PORTFOLIO,
          schema: CURRENT_SCHEMA,
          log,
          savedAt,
        });
        written = true;
      };
      tx.oncomplete = () => resolve({ written, savedAt });
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('db: transaction aborted'));
    });
  } finally {
    db.close();
  }
}

export async function readAll(arg) {
  // arg (metal or {metal}) is accepted for API symmetry; all records are returned.
  void arg;
  const db = await openDatabase();
  try {
    const out = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    return out.sort((a, b) => String(a.key).localeCompare(String(b.key)));
  } finally {
    db.close();
  }
}

export async function append(log, row, options = {}) {
  const next = appendTransaction(log, row, options);
  await saveLog(next, options);
  return next;
}

export async function revise(log, id, row, options = {}) {
  const next = reviseTransaction(log, id, row, options);
  await saveLog(next, options);
  return next;
}

export async function remove(log, id, options = {}) {
  const next = deleteTransaction(log, id, options);
  await saveLog(next, options);
  return next;
}

export async function getRow(log, id, portfolioId = DEFAULT_PORTFOLIO) {
  return findRow(log, id, portfolioId);
}

export async function getCurrentLedger(portfolioId = DEFAULT_PORTFOLIO) {
  const log = await getLog(portfolioId);
  return replay(log, { portfolioId });
}

export async function importLedger(log, options = {}) {
  return saveLog(log, options);
}

export async function exportSnapshot() {
  const all = await readAll();
  return { schema: CURRENT_SCHEMA, exportedAt: new Date().toISOString(), entries: all };
}

export function createAutosave(options = {}) {
  const { delayMs = 500, log: initialLog = null, onSave, onError } = options;
  let timer = null;
  let current = initialLog;

  function schedule(nextLog) {
    current = nextLog;
    if (timer != null) clearTimeout(timer);
    timer = setTimeout(async () => {
      timer = null;
      try {
        await saveLog(current, options);
        if (onSave) await onSave(current);
      } catch (err) {
        if (onError) onError(err);
      }
    }, delayMs);
  }

  async function flush() {
    if (timer != null) {
      clearTimeout(timer);
      timer = null;
    }
    if (current) {
      try {
        await saveLog(current, options);
        if (onSave) await onSave(current);
      } catch (err) {
        if (onError) onError(err);
      }
    }
    return current;
  }

  function dispose() {
    if (timer != null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  return {
    schedule,
    flush,
    dispose,
    get current() {
      return current;
    },
  };
}

export async function openStore(options = {}) {
  const db = await openDatabase(options);
  const metal = resolveMetal(options);
  const log = await getLog(metal);
  const entries = await readAll();
  return {
    db,
    log,
    ledger: replay(log, { portfolioId: log && log.portfolioId ? log.portfolioId : DEFAULT_PORTFOLIO }),
    lastSaved: entries.find((e) => e.key === logKeyFor(metal))?.savedAt || null,
  };
}

export async function closeDatabase(db) {
  if (db && typeof db.close === 'function') db.close();
}

export default openDatabase;
