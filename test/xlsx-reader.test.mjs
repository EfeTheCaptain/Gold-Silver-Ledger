import { readFileSync } from 'node:fs';

import { parseXlsx, toNumberOrNull } from '../js/import/xlsx-reader.js';
import { allocate } from '../js/engine/lofo.js';
import { computeFigures } from '../js/engine/figures.js';
import { diffRows, mergeRows, rowKey } from '../js/import/preview.js';

const src = readFileSync(new URL('../vendor/xlsx.full.min.js', import.meta.url), 'utf8');
const load = new Function('var module=undefined,exports=undefined,globalThis=globalThis;' + src + ';return XLSX;');
const XLSX = load();

const goldenLedger = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const goldenExpected = JSON.parse(readFileSync(new URL('../fixtures/sample-expected.json', import.meta.url), 'utf8'));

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

const buf = readFileSync(new URL('../fixtures/sample-ledger.xlsx', import.meta.url));
const wb = XLSX.read(buf, { type: 'buffer', cellDates: false });
const parsed = parseXlsx(wb, XLSX, { sheet: 'Sheet1', dates: { 2: '2025-01-15', 3: null, 20: '2025-02-20', 60: null } });
const base = parsed.map((r) => ({ ...r, id: r.sheetRow }));
group('parses committed sample workbook into 29 rows', () => {
  check(parsed.length === 29, `rows=${parsed.length}, expected 29`);
  check(parsed.every((r) => r.kind === 'buy' || r.kind === 'sell'), 'all rows have kind buy/sell');
});

group('imported rows deep-equal sample-ledger.json', () => {
  check(parsed.length === goldenLedger.rows.length, `length ${parsed.length} vs ${goldenLedger.rows.length}`);
  for (let i = 0; i < parsed.length; i++) {
    const a = parsed[i];
    const b = goldenLedger.rows[i];
    check(a.sheetRow === b.sheetRow, `row ${i} sheetRow ${a.sheetRow} vs ${b.sheetRow}`);
    check(a.kind === b.kind, `row ${i} kind ${a.kind} vs ${b.kind}`);
    check(Math.abs(a.grams - b.grams) <= goldenExpected.tolerance.grams, `row ${i} grams ${a.grams} vs ${b.grams}`);
    check(Math.abs(a.rate - b.rate) <= goldenExpected.tolerance.rate, `row ${i} rate ${a.rate} vs ${b.rate}`);
    check(Math.abs(a.storedH - b.storedH) <= goldenExpected.tolerance.grams, `row ${i} storedH ${a.storedH} vs ${b.storedH}`);
    check(Math.abs(a.tl - b.tl) <= goldenExpected.tolerance.money, `row ${i} tl ${a.tl} vs ${b.tl}`);
    check((a.date || null) === (b.date || null), `row ${i} date ${a.date} vs ${b.date}`);
  }
});

group('counts 18 buys / 11 sells / 29 rows', () => {
  const buys = parsed.filter((r) => r.kind === 'buy').length;
  const sells = parsed.filter((r) => r.kind === 'sell').length;
  check(buys === 18, `buys ${buys}`);
  check(sells === 11, `sells ${sells}`);
  check(parsed.length === goldenExpected.counts.rows, `rows ${parsed.length}`);
  check(goldenExpected.counts.buys === 18 && goldenExpected.counts.sells === 11, 'sample counts sanity');
});

group('rows 2 and 20 carry dates, others do not', () => {
  const byRow = new Map(parsed.map((r) => [r.sheetRow, r]));
  check(byRow.get(2).date === '2025-01-15', `row2 date ${byRow.get(2).date}`);
  check(byRow.get(20).date === '2025-02-20', `row20 date ${byRow.get(20).date}`);
  check(byRow.get(4).date === undefined, `row4 date ${byRow.get(4).date}`);
  check(byRow.get(19).date === undefined, `row19 date ${byRow.get(19).date}`);
});

group('dated rows 2 and 20 feed engine and match sample figures', () => {
  const rows = parsed.map((r) => ({ ...r, id: r.sheetRow }));
  const ledger = allocate(rows);
  const fig = computeFigures(ledger);
  close(ledger.gramsBought, goldenExpected.gramsBought, goldenExpected.tolerance.grams, 'gramsBought');
  close(ledger.gramsSold, goldenExpected.gramsSold, goldenExpected.tolerance.grams, 'gramsSold');
  close(ledger.gramsHeld, goldenExpected.gramsHeld, goldenExpected.tolerance.grams, 'gramsHeld');
  close(ledger.totalCost, goldenExpected.totalCost, goldenExpected.tolerance.money, 'totalCost');
  close(ledger.totalRevenue, goldenExpected.totalRevenue, goldenExpected.tolerance.money, 'totalRevenue');
  close(ledger.heldCost, goldenExpected.heldCost, goldenExpected.tolerance.money, 'heldCost');
  close(ledger.heldAvgRate, goldenExpected.heldAvgRate, goldenExpected.tolerance.rate, 'heldAvgRate');
  close(ledger.realised, goldenExpected.realised, goldenExpected.tolerance.money, 'realised');
  close(fig.breakEvenRate, goldenExpected.breakEvenRate, goldenExpected.tolerance.rate, 'breakEvenRate');
});

group('mixed buy+sell row rejected', () => {
  // Build a workbook-like sheet object with one row carrying both A and D.
  const sheet = {
    '!ref': 'A1:H3',
    A1: { v: 'ALIŞ(gr)' }, B1: { v: 'Kur' }, C1: { v: 'TL' }, D1: { v: 'SATIŞ(gr)' }, E1: { v: 'Kur' }, F1: { v: 'TL' }, G1: { v: 'Kalan Gümüş' }, H1: { v: 'Akıllı Gramaj' },
    A2: { v: 5 }, B2: { v: 100 }, D2: { v: 3 }, E2: { v: 120 },
    A3: { v: 10 }, B3: { v: 110 }, H3: { v: 10 },
  };
  let threw = false;
  try {
    parseXlsx(sheet, XLSX, { sheet: 'Sheet1' });
  } catch (err) {
    threw = true;
    check(/row 2 carries both a buy/.test(err.message), `unexpected error message: ${err.message}`);
  }
  check(threw, 'expected a throw for a row with both buy and sell');
});

group('row with only A, row with only D, blank rows import', () => {
  const sheet = {
    '!ref': 'A1:H6',
    A1: { v: 'ALIŞ(gr)' }, B1: { v: 'Kur' }, C1: { v: 'TL' }, D1: { v: 'SATIŞ(gr)' }, E1: { v: 'Kur' }, F1: { v: 'TL' }, G1: { v: 'Kalan Gümüş' }, H1: { v: 'Akıllı Gramaj' },
    A2: { v: 10 }, B2: { v: 100 }, C2: { v: 1000 }, H2: { v: 10 },
    D3: { v: 4 }, E3: { v: 120 }, F3: { v: 480 },
    A4: { v: 0 }, B4: { v: 0 }, D4: { v: 0 }, E4: { v: 0 }, G4: { v: 0 }, H4: { v: 0 },
    A5: { v: 6 }, B5: { v: 99 }, H5: { v: 6 },
  };
  const rows = parseXlsx(sheet, XLSX, { sheet: 'Sheet1' });
  check(rows.length === 3, `rows=${rows.length}`);
  check(rows[0].kind === 'buy' && rows[0].grams === 10 && rows[0].rate === 100, 'row2 buy');
  check(rows[1].kind === 'sell' && rows[1].grams === 4 && rows[1].rate === 120, 'row3 sell');
  check(rows[2].kind === 'buy' && rows[2].grams === 6 && rows[2].rate === 99, 'row5 buy');
});

group('text/numeric cells tolerated', () => {
  const sheet = {
    '!ref': 'A1:H3',
    A1: { v: 'ALIŞ(gr)' }, B1: { v: 'Kur' }, C1: { v: 'TL' }, D1: { v: 'SATIŞ(gr)' }, E1: { v: 'Kur' }, F1: { v: 'TL' }, G1: { v: 'Kalan Gümüş' }, H1: { v: 'Akıllı Gramaj' },
    A2: { v: '10,5' }, B2: { v: '100,25' }, C2: { v: '1052.625' }, H2: { v: 10.5 },
    D3: { v: 2 }, E3: { v: 120 }, F3: { v: 240 }, H3: { v: 0 },
  };
  const rows = parseXlsx(sheet, XLSX, { sheet: 'Sheet1' });
  check(rows.length === 2, `rows=${rows.length}`);
  close(rows[0].grams, 10.5, 1e-9, 'text grams');
  close(rows[0].rate, 100.25, 1e-9, 'text rate');
  check(rows[0].storedH === 10.5, 'storedH text row');
  check(rows[1].kind === 'sell', 'second sell');
});

group('adding a date to any row changes no computed figure', () => {
  const withDates = base.map((r, i) => (i === 10 ? { ...r, date: '2025-01-01' } : r));
  const a = computeFigures(allocate(base));
  const b = computeFigures(allocate(withDates));
  for (const key of ['gramsBought', 'gramsSold', 'gramsHeld', 'totalCost', 'totalRevenue', 'heldCost', 'heldAvgRate', 'realised', 'breakEvenRate']) {
    close(b[key], a[key], 1e-9, `date-added ${key}`);
  }
  check(withDates.length === base.length, 'length unchanged');
});

group('preview diff: stored id-based row vs freshly parsed sheetRow row is a no change', () => {
  const sheetRow = 30;
  const parsedRow = parsed.find((r) => r.sheetRow === sheetRow);
  check(parsedRow != null, `parsed row ${sheetRow} exists`);
  const stored = { id: 'row-7', sheetRow, kind: parsedRow.kind, grams: parsedRow.grams, rate: parsedRow.rate, date: parsedRow.date };
  const incoming = [parsedRow];
  const d = diffRows([stored], incoming);
  check(d.summary.added === 0, `added ${d.summary.added}`);
  check(d.summary.changed === 0, `changed ${d.summary.changed}`);
  check(d.summary.removed === 0, `removed ${d.summary.removed}`);
  check(d.summary.total === 1, `total ${d.summary.total}`);
});

group('preview diff: stored id-based row, changed rate on same sheetRow reports one change and keeps id', () => {
  const sheetRow = 30;
  const parsedRow = parsed.find((r) => r.sheetRow === sheetRow);
  check(parsedRow != null, `parsed row ${sheetRow} exists`);
  const stored = { id: 'row-7', sheetRow, kind: parsedRow.kind, grams: parsedRow.grams, rate: parsedRow.rate + 1, date: parsedRow.date };
  const incoming = [parsedRow];
  const d = diffRows([stored], incoming);
  check(d.summary.added === 0, `added ${d.summary.added}`);
  check(d.summary.removed === 0, `removed ${d.summary.removed}`);
  check(d.summary.changed === 1, `changed ${d.summary.changed}`);
  check(d.changed[0].old.id === 'row-7', `old id ${d.changed[0].old.id}`);
  const merged = mergeRows([stored], incoming);
  check(merged.length === 1, `merged length ${merged.length}`);
  check(merged[0].id === 'row-7', `merged id ${merged[0].id}`);
  check(merged[0].rate === parsedRow.rate, `merged rate ${merged[0].rate}`);
  check(rowKey(stored) === 'sheet:' + String(sheetRow), 'rowKey sheetRow wins over id');
  check(rowKey({ id: 'row-1' }) === 'id:row-1', 'rowKey id when no sheetRow');
  check(rowKey({}) === null, 'rowKey null');
});

group('preview diff: stored row whose sheetRow is missing from incoming is a removal', () => {
  const sheetRow = 30;
  const parsedRow = parsed.find((r) => r.sheetRow === sheetRow);
  check(parsedRow != null, `parsed row ${sheetRow} exists`);
  const stored = { id: 'row-7', sheetRow, kind: parsedRow.kind, grams: parsedRow.grams, rate: parsedRow.rate };
  const incoming = [];
  const d = diffRows([stored], incoming);
  check(d.summary.added === 0, `added ${d.summary.added}`);
  check(d.summary.changed === 0, `changed ${d.summary.changed}`);
  check(d.summary.removed === 1, `removed ${d.summary.removed}`);
  check(d.removed[0].id === 'row-7', `removed id ${d.removed[0].id}`);
});

group('toNumberOrNull: ambiguous text cells (both separators)', () => {
  const cases = [
    ['1,000.50', 1000.5],
    ['1.000,50', 1000.5],
    ['1,234,567.8', 1234567.8],
  ];
  for (const [text, expected] of cases) {
    close(toNumberOrNull(text), expected, 1e-9, `both separators ${text}`);
  }
});

group('toNumberOrNull: thousands-comma groups vs single comma decimal', () => {
  close(toNumberOrNull('1,000,000'), 1000000, 1e-9, 'thousands comma groups');
  close(toNumberOrNull('115,954'), 115.954, 1e-9, 'single comma decimal');
  close(toNumberOrNull('1,5'), 1.5, 1e-9, 'single comma decimal 2');
  close(toNumberOrNull('1,000'), 1, 1e-9, 'single comma decimal 3');
});

group('toNumberOrNull: non-numeric text still null', () => {
  check(toNumberOrNull('ALIŞ(gr)') === null, 'text label');
  check(toNumberOrNull('') === null, 'empty string');
  check(toNumberOrNull(null) === null, 'null');
  check(toNumberOrNull(undefined) === null, 'undefined');
  check(toNumberOrNull(true) === null, 'boolean');
});

group('preview diff reports added/changed/removed: empty store adds every incoming row', () => {
  const incoming = parsed.slice(0, 10).map((r) => ({ ...r, id: r.sheetRow }));
  const d = diffRows([], incoming);
  check(d.summary.added === 10, `added ${d.summary.added}`);
  check(d.added.length === 10, `added row count ${d.added.length}`);
  check(d.summary.changed === 0, `changed ${d.summary.changed}`);
  check(d.summary.removed === 0, `removed ${d.summary.removed}`);
  check(d.summary.total === 10, `total ${d.summary.total}`);
  check(d.summary.figures != null, 'resulting figures present');
});

group('preview diff reports added/changed/removed: identical store and incoming', () => {
  const d = diffRows(base, base.map((r) => ({ ...r })));
  check(d.summary.added === 0, `added ${d.summary.added}`);
  check(d.summary.changed === 0, `changed ${d.summary.changed}`);
  check(d.summary.removed === 0, `removed ${d.summary.removed}`);
  check(d.summary.unchanged === 29, `unchanged ${d.summary.unchanged}`);
  check(d.summary.figures != null, 'resulting figures present');
  close(d.summary.figures.gramsHeld, computeFigures(base).gramsHeld, 1e-9, 'preview gramsHeld');
});

group('preview diff reports added/changed/removed: missing incoming row is the only removal', () => {
  const target = base.find((r) => r.sheetRow === 4);
  check(target != null, 'row sheetRow 4 exists in base');
  const incoming = base.filter((r) => r.sheetRow !== 4);
  const d = diffRows(base, incoming);
  check(d.summary.added === 0, `added ${d.summary.added}`);
  check(d.summary.changed === 0, `changed ${d.summary.changed}`);
  check(d.summary.removed === 1, `removed ${d.summary.removed}`);
  check(d.removed.length === 1, `removed row count ${d.removed.length}`);
  check(d.removed[0].sheetRow === 4 && d.removed[0].id === target.id, 'removed row identity');
});

group('preview diff reports added/changed/removed: one modified row reports exactly one change', () => {
  const target = base.find((r) => r.sheetRow === 4);
  check(target != null, 'row sheetRow 4 exists in base');
  const modified = base.map((r) => (r.sheetRow === 4 ? { ...r, grams: r.grams + 1, rate: r.rate + 1 } : r));
  const d = diffRows(base, modified);
  check(d.summary.added === 0, `added ${d.summary.added}`);
  check(d.summary.changed === 1, `changed ${d.summary.changed}`);
  check(d.summary.removed === 0, `removed ${d.summary.removed}`);
  check(d.changed.length === 1, `changed row count ${d.changed.length}`);
  check(d.changed[0].old.sheetRow === 4, `changed old sheetRow ${d.changed[0].old.sheetRow}`);
  check(d.changed[0].old.grams === target.grams && d.changed[0].old.rate === target.rate, 'changed old before values');
  check(d.changed[0].next.grams === target.grams + 1, `changed next grams ${d.changed[0].next.grams}`);
  check(d.changed[0].next.rate === target.rate + 1, `changed next rate ${d.changed[0].next.rate}`);
});

group('mergeRows: stored row absent from incoming is dropped from resultingRows', () => {
  const A = { id: 'row-1', sheetRow: 2, kind: 'buy', grams: 10, rate: 100 };
  const B = { id: 'row-2', sheetRow: 3, kind: 'sell', grams: 4, rate: 120 };
  const A2 = { sheetRow: 2, kind: 'buy', grams: 10, rate: 100 };
  const d = diffRows([A, B], [A2]);
  check(d.summary.removed === 1, `removed ${d.summary.removed}`);
  check(d.removed.length === 1, `removed count ${d.removed.length}`);
  check(d.removed[0].id === 'row-2', `removed id ${d.removed[0].id}`);
  check(d.resultingRows.length === 1, `resultingRows length ${d.resultingRows.length}`);
  check(d.resultingRows[0].id === 'row-1', `resulting id ${d.resultingRows[0].id}`);
  check(!d.resultingRows.some((r) => r.sheetRow === 3), 'no sheetRow 3 in resultingRows');
  check(d.summary.figures != null, 'figures present');
  close(d.summary.figures.gramsHeld, computeFigures([A]).gramsHeld, 1e-9, 'figures gramsHeld');
});

group('mergeRows: new incoming row appended without id, stored row keeps id and order', () => {
  const A = { id: 'row-1', sheetRow: 2, kind: 'buy', grams: 10, rate: 100 };
  const B = { id: 'row-2', sheetRow: 3, kind: 'sell', grams: 4, rate: 120 };
  const A2 = { sheetRow: 2, kind: 'buy', grams: 10, rate: 100 };
  const C = { sheetRow: 9, kind: 'sell', grams: 5, rate: 130 };
  const d = diffRows([A, B], [A2, C]);
  check(d.resultingRows.length === 2, `resultingRows length ${d.resultingRows.length}`);
  check(d.resultingRows[0].id === 'row-1', `id0 ${d.resultingRows[0].id}`);
  check(d.resultingRows[0].sheetRow === 2, `sheetRow0 ${d.resultingRows[0].sheetRow}`);
  check(d.resultingRows[1].id === undefined, `id1 ${d.resultingRows[1].id}`);
  check(d.resultingRows[1].sheetRow === 9, `sheetRow1 ${d.resultingRows[1].sheetRow}`);
  check(d.removed.length === 1, `removed ${d.removed.length}`);
  check(d.summary.figures != null, 'figures present');
});

export { results, failures };
