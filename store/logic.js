/**
 * store/logic.js — pure replay over an append-only transaction log.
 *
 * Log shape (JSON-serialisable):
 *   { schema: 2, portfolioId: 'default', records: [record, ...], nextSeq }
 *
 * record kinds:
 *   { type:'append', id, seq, at, portfolioId, row:{sheetRow,kind,grams,rate,date?,id} }
 *   { type:'revise', id, seq, at, revision, row:<replacement row, same id & sheetRow> }
 *   { type:'delete', id, seq, at }              // tombstone
 *
 * Invariants:
 *  - append-only: edits add a revision referencing the same id; deletes tombstone.
 *    Nothing is overwritten or destroyed.
 *  - every record carries portfolioId ("default" default); other portfolios isolated.
 *  - replay is deterministic and never reorders: order == first-append order,
 *    revisions preserve position, dates are carried but never used for ordering.
 *  - schema 1 (flat rows array or old records) migrates to schema 2 via migrateLog.
 */

export const DEFAULT_PORTFOLIO = 'default';
export const CURRENT_SCHEMA = 2;

export function newLog(portfolioId = DEFAULT_PORTFOLIO) {
  return {
    schema: CURRENT_SCHEMA,
    portfolioId,
    records: [],
    nextSeq: 1,
  };
}

export function cloneRow(row) {
  if (!row || typeof row !== 'object') return null;
  const out = {};
  for (const k of ['sheetRow', 'kind', 'grams', 'rate', 'date', 'id', 'storedH']) {
    if (row[k] === undefined) continue;
    if (k === 'storedH') {
      if (row.storedH == null) continue;
      const n = Number(row.storedH);
      if (!Number.isFinite(n)) continue;
      out[k] = n;
      continue;
    }
    out[k] = row[k];
  }
  return out;
}

export function cloneLog(log) {
  return JSON.parse(JSON.stringify(log));
}

function ensureSchema(log) {
  if (!log || typeof log !== 'object') throw new Error('appendRecord: log required');
  if (log.schema === 1 || (Array.isArray(log.records) === false && Array.isArray(log.rows))) {
    throw new Error('appendRecord: log schema 1 must be migrated via migrateLog first');
  }
  if (log.schema !== CURRENT_SCHEMA) throw new Error(`appendRecord: unsupported log schema ${log.schema}`);
  return log;
}

export function appendRecord(log, record, options = {}) {
  ensureSchema(log);
  if (!record || typeof record !== 'object') throw new Error('appendRecord: record required');
  const portfolioId = options.portfolioId || log.portfolioId || DEFAULT_PORTFOLIO;
  if (record.portfolioId !== undefined && record.portfolioId !== portfolioId) {
    throw new Error(`appendRecord: record belongs to portfolio ${record.portfolioId}, log is ${portfolioId}`);
  }
  const seq = record.seq != null ? record.seq : (log.nextSeq != null ? log.nextSeq : (log.records.length + 1));
  if (log.nextSeq != null && seq < log.nextSeq) throw new Error(`appendRecord: seq ${seq} behind nextSeq ${log.nextSeq}`);
  const out = { ...record, seq, portfolioId: record.portfolioId || portfolioId };
  if (out.at == null) out.at = new Date().toISOString();
  const records = log.records.map((r) => r);
  records.push(out);
  return { schema: CURRENT_SCHEMA, portfolioId, records, nextSeq: seq + 1 };
}

export function appendTransaction(log, row, options = {}) {
  if (!row || typeof row !== 'object') throw new Error('appendTransaction: row required');
  if (row.kind !== 'buy' && row.kind !== 'sell') throw new Error(`appendTransaction: invalid kind "${row.kind}"`);
  const grams = Number(row.grams);
  const rate = Number(row.rate);
  if (!Number.isFinite(grams) || grams < 0) throw new Error('appendTransaction: grams must be finite and >= 0');
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('appendTransaction: rate must be finite and > 0');
  const id = row.id != null ? String(row.id) : `row-${log.nextSeq}`;
  const base = {
    id,
    kind: row.kind,
    grams,
    rate,
    sheetRow: row.sheetRow,
    date: row.date,
    storedH: row.storedH,
    portfolioId: options.portfolioId || log.portfolioId || DEFAULT_PORTFOLIO,
  };
  return appendRecord(log, { type: 'append', row: base }, options);
}

export function reviseTransaction(log, id, row, options = {}) {
  if (id == null || id === '') throw new Error('reviseTransaction: id required');
  if (!row || typeof row !== 'object') throw new Error('reviseTransaction: row required');
  const portfolioId = options.portfolioId || log.portfolioId || DEFAULT_PORTFOLIO;
  const current = findRow(log, id, portfolioId);
  if (!current) throw new Error(`reviseTransaction: no current row with id "${id}"`);
  const kind = row.kind != null ? row.kind : current.kind;
  if (kind !== 'buy' && kind !== 'sell') throw new Error(`reviseTransaction: invalid kind "${kind}"`);
  const grams = row.grams != null ? Number(row.grams) : Number(current.grams);
  const rate = row.rate != null ? Number(row.rate) : Number(current.rate);
  if (!Number.isFinite(grams) || grams < 0) throw new Error('reviseTransaction: grams must be finite and >= 0');
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('reviseTransaction: rate must be finite and > 0');
  const replacement = {
    id: String(id),
    kind,
    grams,
    rate,
    sheetRow: row.sheetRow != null ? row.sheetRow : current.sheetRow,
    // date: preserved (edit must not synthesise or drop it)
    date: row.date !== undefined ? row.date : current.date,
    // storedH (column H source sheet) is preserved across revisions
    storedH: row.storedH != null ? row.storedH : current.storedH,
    portfolioId,
  };
  const revision = revisionOf(log, id, portfolioId) + 1;
  return appendRecord(log, { type: 'revise', id: String(id), revision, row: replacement }, options);
}

export function deleteTransaction(log, id, options = {}) {
  if (id == null || id === '') throw new Error('deleteTransaction: id required');
  const portfolioId = options.portfolioId || log.portfolioId || DEFAULT_PORTFOLIO;
  if (!findRow(log, id, portfolioId)) throw new Error(`deleteTransaction: no current row with id "${id}"`);
  return appendRecord(log, { type: 'delete', id: String(id) }, options);
}

export function reorderTransaction(log, orderedIds, options = {}) {
  if (!log || typeof log !== 'object') throw new Error('reorderTransaction: log required');
  if (log.schema === 1) throw new Error('reorderTransaction: log schema 1 must be migrated via migrateLog first');
  if (!Array.isArray(orderedIds)) throw new Error('reorderTransaction: orderedIds must be an array');
  return appendRecord(log, { type: 'reorder', order: orderedIds.map(String) }, options);
}

export function revisionOf(log, id, portfolioId = DEFAULT_PORTFOLIO) {
  const key = String(id);
  let rev = 0;
  for (const rec of log.records) {
    if (rec.type === 'revise' && rec.portfolioId === portfolioId && String(rec.id) === key) rev += 1;
  }
  return rev;
}

export function findRow(log, id, portfolioId = DEFAULT_PORTFOLIO) {
  if (!log || !Array.isArray(log.records)) return null;
  const key = String(id);
  let found = null;
  for (const rec of log.records) {
    if (rec.portfolioId !== portfolioId) continue;
    if (rec.type === 'append') {
      if (String(rec.row.id) === key) found = rec.row;
    } else if (rec.type === 'revise') {
      if (String(rec.id) === key) found = rec.row;
    } else if (rec.type === 'delete') {
      if (String(rec.id) === key) found = null;
    }
  }
  return found;
}

export function tombstones(log, portfolioId = DEFAULT_PORTFOLIO) {
  const set = new Set();
  if (!log || !Array.isArray(log.records)) return set;
  for (const rec of log.records) {
    if (rec.type === 'delete' && (rec.portfolioId || portfolioId) === portfolioId) set.add(String(rec.id));
  }
  return set;
}

export function replay(log, options = {}) {
  const portfolioId = options.portfolioId || (log && log.portfolioId) || DEFAULT_PORTFOLIO;
  if (!log || typeof log !== 'object') {
    return { schema: 0, portfolioId, rows: [], ids: [], tombstoned: [], revisions: {} };
  }
  if (log.schema === 1) throw new Error('replay: log schema 1 must be migrated via migrateLog first');
  if (log.schema !== CURRENT_SCHEMA) throw new Error(`replay: unsupported log schema ${log.schema}`);
  if (!Array.isArray(log.records)) throw new Error('replay: log.records must be an array');

  let rows = [];
  const indexById = new Map();
  const tombstoned = [];
  let lastOrder = null;
  for (const rec of log.records) {
    if (!rec || typeof rec !== 'object' || typeof rec.type !== 'string') continue;
    if ((rec.portfolioId || portfolioId) !== portfolioId) continue;
    if (rec.type === 'reorder') {
      if (Array.isArray(rec.order)) lastOrder = rec.order;
    } else if (rec.type === 'append') {
      const id = String(rec.row.id);
      if (indexById.has(id)) continue; // duplicate append: keep first, deterministic
      rows.push(cloneRow(rec.row));
      indexById.set(id, rows.length - 1);
    } else if (rec.type === 'revise') {
      const id = String(rec.id);
      const idx = indexById.get(id);
      if (idx != null) rows[idx] = cloneRow(rec.row);
    } else if (rec.type === 'delete') {
      const id = String(rec.id);
      const idx = indexById.get(id);
      if (idx != null) {
        rows.splice(idx, 1);
        indexById.delete(id);
        rows.forEach((r, i) => indexById.set(String(r.id), i));
        tombstoned.push(id);
      }
    }
  }
  if (lastOrder) {
    const rowsById = new Map();
    for (const row of rows) rowsById.set(String(row.id), row);
    const ordered = [];
    const placed = new Set();
    for (const rawId of lastOrder) {
      const id = String(rawId);
      if (rowsById.has(id) && !placed.has(id)) {
        placed.add(id);
        ordered.push(rowsById.get(id));
      }
    }
    for (const row of rows) {
      const id = String(row.id);
      if (!placed.has(id)) ordered.push(row);
    }
    rows = ordered;
  }
  const revisions = {};
  for (const rec of log.records) {
    if (rec.type === 'revise' && (rec.portfolioId || portfolioId) === portfolioId) {
      const k = String(rec.id);
      revisions[k] = Math.max(revisions[k] || 0, rec.revision || 0);
    }
  }
  return {
    schema: log.schema,
    portfolioId,
    rows,
    ids: rows.map((r) => String(r.id)),
    tombstoned,
    revisions,
  };
}

/** v1 -> v2 migration. Accepts a flat rows array (legacy) or schema-1 log. */
export function migrateLog(log) {
  if (!log || typeof log !== 'object') throw new Error('migrateLog: log required');
  if (log.schema === CURRENT_SCHEMA) return log;
  if (log.schema > CURRENT_SCHEMA) throw new Error(`migrateLog: unknown schema ${log.schema}`);

  const portfolioId = log.portfolioId || DEFAULT_PORTFOLIO;
  const flat = Array.isArray(log.rows)
    ? log.rows
    : Array.isArray(log.records)
      ? log.records
      : [];
  const migrated = newLog(portfolioId);
  let seq = 1;
  for (const raw of flat) {
    if (!raw || typeof raw !== 'object') continue;
    if (raw.type && raw.row) {
      migrated.records.push({ ...raw, seq: seq++, portfolioId: raw.portfolioId || portfolioId });
      if (raw.seq != null) seq = Math.max(seq, raw.seq + 1);
    } else {
      const id = raw.id != null ? String(raw.id) : `row-${seq}`;
      migrated.records.push({
        type: 'append',
        seq: seq++,
        portfolioId,
        row: { ...cloneRow(raw), id: String(id) },
      });
    }
  }
  migrated.nextSeq = seq;
  migrated.schema = CURRENT_SCHEMA;
  return migrated;
}

export function applyLog(log, options = {}) {
  const ledger = replay(log, options);
  return ledger;
}

export function cloneLogForTest(log) {
  return cloneLog(log);
}

export { cloneRow as copyRow };
export default replay;
