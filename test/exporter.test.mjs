import { readFileSync } from 'node:fs';

import {
  buildJsonSnapshot,
  buildXlsx,
  buildXlsxBlob,
  compareFigures,
  reimportXlsx,
  roundTripRows,
  toCsv,
} from '../js/export/exporter.js';
import { parseXlsx } from '../js/import/xlsx-reader.js';
import { allocate } from '../js/engine/lofo.js';
import { computeFigures } from '../js/engine/figures.js';
import * as logic from '../store/logic.js';

const src = readFileSync(new URL('../vendor/xlsx.full.min.js', import.meta.url), 'utf8');
const load = new Function('var module=undefined,exports=undefined,globalThis=globalThis;' + src + ';return XLSX;');
const XLSX = load();

const goldenLedger = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const goldenExpected = JSON.parse(readFileSync(new URL('../fixtures/sample-expected.json', import.meta.url), 'utf8'));
const buf = readFileSync(new URL('../fixtures/sample-ledger.xlsx', import.meta.url));
const wb = XLSX.read(buf, { type: 'buffer', cellDates: false });
const parsed = parseXlsx(wb, XLSX, { sheet: 'Sheet1' });
const rows = parsed.map((r) => ({ ...r, id: r.sheetRow }));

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

group('XLSX export has same column layout A–H', () => {
  const out = buildXlsx(rows, XLSX);
  check(out instanceof Uint8Array || Array.isArray(out), 'export produced bytes');
  const wb2 = XLSX.read(out, { type: 'array', cellDates: false });
  check(wb2.SheetNames.includes('Sheet1'), `sheetnames ${JSON.stringify(wb2.SheetNames)}`);
  const ws = wb2.Sheets.Sheet1;
  const ref = XLSX.utils.decode_range(ws['!ref']);
  check(ref.e.c === 7, `last col index ${ref.e.c} (expected 7 = H)`);
  check(ref.e.r === rows.length, `last row index ${ref.e.r} (expected ${rows.length})`);
  const header = [ws.A1.v, ws.B1.v, ws.C1.v, ws.D1.v, ws.E1.v, ws.F1.v, ws.G1.v, ws.H1.v];
  check(JSON.stringify(header) === JSON.stringify(['ALIŞ(gr)', 'Kur', 'TL', 'SATIŞ(gr)', 'Kur', 'TL', 'Kalan Gümüş', 'Akıllı Gramaj']), `header ${JSON.stringify(header)}`);
});

group('XLSX round-trip preserves figures', () => {
  const original = computeFigures(rows);
  const { reimported, diffs } = roundTripRows(rows, XLSX);
  check(diffs.length === 0, `figure diffs: ${JSON.stringify(diffs)}`);
  check(reimported.length === rows.length, `rows ${reimported.length}`);
  const refig = computeFigures(reimported);
  close(refig.gramsHeld, original.gramsHeld, 1e-9, 'gramsHeld');
  close(refig.heldCost, original.heldCost, 1e-9, 'heldCost');
  close(refig.realised, original.realised, 1e-9, 'realised');
  close(refig.totalCost, original.totalCost, 1e-9, 'totalCost');
  close(refig.totalRevenue, original.totalRevenue, 1e-9, 'totalRevenue');
});

group('XLSX re-import rows equal original rows (id, kind, grams, rate, tl, storedH)', () => {
  const { reimported } = roundTripRows(rows, XLSX);
  check(reimported.length === rows.length, `rows ${reimported.length}`);
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i];
    const b = reimported[i];
    check(a.kind === b.kind, `row ${i} kind ${a.kind} vs ${b.kind}`);
    close(a.grams, b.grams, 1e-9, `row ${i} grams`);
    close(a.rate, b.rate, 1e-9, `row ${i} rate`);
    close(a.tl, b.tl, 1e-6, `row ${i} tl`);
    close(a.storedH, b.storedH, 1e-9, `row ${i} storedH`);
    check(a.sheetRow === b.sheetRow, `row ${i} sheetRow ${a.sheetRow} vs ${b.sheetRow}`);
  }
});

group('CSV header/escaping', () => {
  const csv = toCsv(rows.slice(0, 3));
  const lines = csv.split('\n').filter(Boolean);
  check(lines[0] === 'ALIŞ(gr),Kur,TL,SATIŞ(gr),Kur,TL,Kalan Gümüş,Akıllı Gramaj', `header: ${lines[0]}`);
  check(lines.length === 4, `lines ${lines.length}`);
  check(/^40,92,3680,0,0,0,40,0$/.test(lines[1]), `buy row: ${lines[1]}`);
  check(/^25,88,2200,0,0,0,65,0$/.test(lines[2]), `buy row: ${lines[2]}`);

  const escaped = toCsv([{ id: 'e', sheetRow: 1, kind: 'buy', grams: 1, rate: 100, tl: 100, date: 'a,b' }]);
  check(escaped.includes('"a,b"'), `quote escaping: ${escaped}`);
  const quoted = toCsv([{ id: 'q', sheetRow: 1, kind: 'buy', grams: 1, rate: 100, tl: 100, date: 'say "hi"' }]);
  check(quoted.includes('"say ""hi"""'), `double-quote escaping: ${quoted}`);
  check(toCsv(rows.slice(0, 1), { header: false }).split('\n')[0].startsWith('40,'), 'headerless csv');
});

group('CSV does not feed figures (pure text)', () => {
  const csv = toCsv(rows);
  check(csv.includes(String(goldenExpected.gramsHeld)), 'held grams in csv column G');
  check(computeFigures(rows).gramsHeld === goldenExpected.gramsHeld, 'engine figures from rows');
});

group('JSON snapshot reloads identical ledger', () => {
  const snap = buildJsonSnapshot(rows, { schema: 2, portfolioId: 'default' });
  check(snap.rows.length === rows.length, `snapshot rows ${snap.rows.length}`);
  check(snap.totals.gramsHeld === goldenExpected.gramsHeld, `snapshot totals.gramsHeld ${snap.totals.gramsHeld}`);
  check(snap.figures.realised === goldenExpected.realised, `snapshot realised ${snap.figures.realised}`);
  const reloaded = snap.rows.map((r) => ({ ...r, id: r.id != null ? r.id : String(r.sheetRow) }));
  check(JSON.stringify(reloaded.map((r) => [r.id, r.kind, r.grams, r.rate, r.date ?? null]))
    === JSON.stringify(rows.map((r) => [r.id, r.kind, r.grams, r.rate, r.date ?? null])),
    'reloaded rows differ');
  close(computeFigures(reloaded).gramsHeld, goldenExpected.gramsHeld, 1e-9, 'reloaded gramsHeld');
});

group('JSON snapshot with raw log round-trips through logic', () => {
  runLogRoundTrip();
});

function runLogRoundTrip() {
  const log = logic.newLog('default');
  let cur = log;
  for (const r of rows) cur = logic.appendTransaction(cur, r);
  const snap = buildJsonSnapshot(rows, { schema: 2, portfolioId: 'default', log: cur });
  check(snap.log && snap.log.records.length === rows.length, `log records ${snap.log && snap.log.records.length}`);
  const replayed = logic.replay(snap.log, { portfolioId: 'default' });
  check(JSON.stringify(replayed.ids) === JSON.stringify(rows.map((r) => String(r.id))), 'log replay ids');
  check(replayed.rows.length === rows.length, `log replay rows ${replayed.rows.length}`);
  const recalc = computeFigures(replayed.rows);
  close(recalc.gramsHeld, goldenExpected.gramsHeld, 1e-9, 'log replay gramsHeld');
  close(recalc.realised, goldenExpected.realised, 1e-4, 'log replay realised');
}

group('snapshotToRows rebuilds ledger from JSON', () => {
  const snap = buildJsonSnapshot(rows, { schema: 2, portfolioId: 'default' });
  const rebuilt = snap.rows.map((r) => ({ id: r.id != null ? r.id : `row-${r.sheetRow}`, sheetRow: r.sheetRow, kind: r.kind, grams: Number(r.grams), rate: Number(r.rate), date: r.date }));
  check(computeFigures(rebuilt).gramsHeld === goldenExpected.gramsHeld, 'rebuilt gramsHeld');
});

group('compareFigures detects drift', () => {
  const a = computeFigures(rows);
  const b = computeFigures(rows.map((r) => (r.sheetRow === 4 ? { ...r, grams: r.grams + 1 } : r)));
  const diffs = compareFigures(a, b);
  check(diffs.length > 0, 'expected drift detected');
  check(diffs.some((d) => d.key === 'gramsHeld'), 'gramsHeld in diffs');
  check(compareFigures(a, a).length === 0, 'no diffs on identical');
});

export { results, failures };
