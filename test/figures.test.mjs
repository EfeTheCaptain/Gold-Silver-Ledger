import { readFileSync } from 'node:fs';
import { allocate } from '../js/engine/lofo.js';
import { computeFigures } from '../js/engine/figures.js';

const goldenLedger = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const goldenExpected = JSON.parse(readFileSync(new URL('../fixtures/sample-expected.json', import.meta.url), 'utf8'));

const TOLG = goldenExpected.tolerance.grams;
const TOLM = goldenExpected.tolerance.money;
const TOLR = goldenExpected.tolerance.rate;
const TOLI = goldenExpected.tolerance.identity;

const rows = goldenLedger.rows.map((r) => ({
  kind: r.kind,
  grams: r.grams,
  rate: r.rate,
  sheetRow: r.sheetRow,
  date: r.date,
  id: r.sheetRow,
}));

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
function close(a, e, tol, msg) {
  if (Math.abs(Number(a) - Number(e)) > tol) throw new Error(`${msg}: actual=${a}, expected=${e}, diff=${Math.abs(Number(a)-Number(e))}`);
}

const ledger = allocate(rows);
const figures = computeFigures(ledger);

group('totals', () => {
  close(ledger.gramsBought, goldenExpected.gramsBought, TOLG, 'gramsBought');
  close(ledger.gramsSold, goldenExpected.gramsSold, TOLG, 'gramsSold');
  close(ledger.gramsHeld, goldenExpected.gramsHeld, TOLG, 'gramsHeld');
  close(ledger.totalCost, goldenExpected.totalCost, TOLM, 'totalCost');
  close(ledger.totalRevenue, goldenExpected.totalRevenue, TOLM, 'totalRevenue');
  close(figures.gramsBought, goldenExpected.gramsBought, TOLG, 'figures.gramsBought');
  close(figures.gramsSold, goldenExpected.gramsSold, TOLG, 'figures.gramsSold');
  close(figures.gramsHeld, goldenExpected.gramsHeld, TOLG, 'figures.gramsHeld');
  close(figures.totalCost, goldenExpected.totalCost, TOLM, 'figures.totalCost');
  close(figures.totalRevenue, goldenExpected.totalRevenue, TOLM, 'figures.totalRevenue');
});

group('avgBuyRateAll', () => {
  close(ledger.avgBuyRateAll, goldenExpected.avgBuyRateAll, TOLR, 'avgBuyRateAll');
  close(figures.avgBuyRateAll, goldenExpected.avgBuyRateAll, TOLR, 'figures.avgBuyRateAll');
});

group('heldCost & heldAvgRate', () => {
  close(ledger.heldCost, goldenExpected.heldCost, TOLM, 'heldCost');
  close(ledger.heldAvgRate, goldenExpected.heldAvgRate, TOLR, 'heldAvgRate');
  close(figures.heldCost, goldenExpected.heldCost, TOLM, 'figures.heldCost');
  close(figures.heldAvgRate, goldenExpected.heldAvgRate, TOLR, 'figures.heldAvgRate');
});

group('realised', () => {
  close(ledger.realised, goldenExpected.realised, TOLM, 'realised');
  close(figures.realised, goldenExpected.realised, TOLM, 'figures.realised');
});

group('unrealised & allIn at 98 and 70.53', () => {
  close(figures.unrealisedAt(98), goldenExpected.unrealisedAt98, TOLM, 'unrealisedAt(98)');
  close(figures.allInAt(98), goldenExpected.allInAt98, TOLM, 'allInAt(98)');
  close(figures.unrealisedAt(70.53), goldenExpected.unrealisedAt7053, TOLM, 'unrealisedAt(70.53)');
  close(figures.allInAt(70.53), goldenExpected.allInAt7053, TOLM, 'allInAt(70.53)');
});

group('identity realised + unrealised = allIn', () => {
  for (const rate of [98, 70.53]) {
    const u = figures.unrealisedAt(rate);
    const a = figures.allInAt(rate);
    check(Math.abs(ledger.realised + u - a) <= TOLI, `identity at ${rate}: ${ledger.realised}+${u}-${a}`);
  }
});

group('breakEvenRate', () => {
  close(figures.breakEvenRate, goldenExpected.breakEvenRate, TOLR, 'breakEvenRate');
});

group('sensitivity', () => {
  const sens = figures.sensitivity([98, 70.53]);
  check(Array.isArray(sens) && sens.length === 2, 'sensitivity length');
  close(sens[0].allIn, figures.allInAt(98), 0, 'sensitivity[0].allIn');
  close(sens[1].allIn, figures.allInAt(70.53), 0, 'sensitivity[1].allIn');
  close(sens[0].unrealised, figures.unrealisedAt(98), 0, 'sensitivity[0].unrealised');
});

group('figures from rows (not just ledger)', () => {
  const f2 = computeFigures(rows);
  close(f2.heldCost, goldenExpected.heldCost, TOLM, 'from rows heldCost');
  close(f2.realised, goldenExpected.realised, TOLM, 'from rows realised');
});

export { results, failures };
