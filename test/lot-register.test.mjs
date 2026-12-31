import { readFileSync } from 'node:fs';
import { allocate } from '../js/engine/lofo.js';
import { computeBuckets } from '../js/engine/buckets.js';
import { computeFigures } from '../js/engine/figures.js';
import { buildLotRegister, bandOfLot } from '../js/ui/lot-register.js';
import { render } from '../js/ui/dashboard.js';

const goldenLedger = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const goldenExpected = JSON.parse(readFileSync(new URL('../fixtures/sample-expected.json', import.meta.url), 'utf8'));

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
const buckets = computeBuckets(ledger, 8);
const reg = buildLotRegister(ledger, buckets);
const figures = computeFigures(ledger);

function sum(rowsIn, key) {
  let s = 0;
  for (const r of rowsIn) s += Number(r[key]) || 0;
  return s;
}

const stubT = (k, vars) => {
  let out = '[' + k + ']';
  if (vars) {
    for (const k2 of Object.keys(vars)) out = out.split('{' + k2 + '}').join(String(vars[k2]));
  }
  return out;
};
const stubFmt = {
  formatSignedTL: (v) => String(v),
  formatTL: (v) => String(v) + ' TL',
  formatRate: (v) => String(v) + ' TL/g',
  formatGrams: (v) => String(v) + ' g',
  formatDateTime: () => 'dt',
};

const ctx = (state, rate) => ({
  state: {
    figures,
    ledger,
    buckets,
    rate: rate || { value: 98, provenance: 'typed', at: null },
    rateStatus: { stale: false, reasons: [] },
    plainDecimal: false,
    lang: 'tr',
  },
  lang: 'tr',
  t: stubT,
  fmt: stubFmt,
});

group('lot register sample', () => {
  check(reg.length === goldenExpected.counts.buys, `length ${goldenExpected.counts.buys}, got ${reg.length}`);
  close(sum(reg, 'held'), goldenExpected.gramsHeld, 1e-9, 'sum held');
  close(sum(reg, 'heldCost'), goldenExpected.heldCost, 1e-3, 'sum heldCost');
  close(sum(reg, 'consumed'), figures.totals.gramsSold, 1e-6, 'sum consumed == gramsSold');
  close(sum(reg, 'consumed'), goldenExpected.gramsSold, 1e-6, 'sum consumed matches expected');

  for (let i = 1; i < reg.length; i++) {
    check(reg[i - 1].rate <= reg[i].rate, `rate order at ${i}`);
    if (reg[i - 1].rate === reg[i].rate) {
      check(reg[i - 1].index <= reg[i].index, `tie index order at ${i}`);
    }
  }

  const heldRows = reg.filter((r) => r.held > 0);
  check(heldRows.length === 10, `held>0 count 10, got ${heldRows.length}`);

  for (const band of ['low', 'mid', 'high']) {
    const s = reg.filter((r) => r.band === band).reduce((acc, r) => acc + r.held, 0);
    const expected = { low: goldenExpected.bands.low, mid: goldenExpected.bands.mid, high: goldenExpected.bands.high }[band];
    close(s, expected, 1e-9, `held band ${band}`);
  }

  close(sum(reg, 'heldCost'), figures.heldCost, 1e-6, 'sum heldCost == figures.heldCost');
  check(figures.totals.gramsBought > 0, 'figures totals present');
});

group('lot register permutations', () => {
  const keys = ['kind', 'grams', 'rate', 'sheetRow', 'date'];
  const strip = (r) => {
    const out = {};
    for (const k of keys) out[k] = r[k];
    return out;
  };
  const base = buildLotRegister(allocate(rows.map(strip)), buckets);
  const byRate = rows.map(strip);
  const permutations = [
    byRate.slice().sort((a, b) => (Number(a.rate) - Number(b.rate)) || (Number(a.sheetRow) - Number(b.sheetRow))),
    byRate.slice().sort((a, b) => (Number(b.rate) - Number(a.rate)) || (Number(b.sheetRow) - Number(a.sheetRow))),
    byRate.slice().reverse(),
    byRate.filter((r) => r.kind === 'buy').concat(byRate.filter((r) => r.kind === 'sell')),
  ];
  check(permutations.length === 4, '4 permutations');
  let baseHeld = 0;
  let baseConsumed = 0;
  let baseBought = 0;
  for (const r of base) { baseHeld += r.held; baseConsumed += r.consumed; baseBought += r.bought; }
  for (const perm of permutations) {
    const led = allocate(perm);
    const other = buildLotRegister(led, computeBuckets(led, 8));
    check(other.length === base.length, `perm length ${other.length}`);
    check(other.length === goldenExpected.counts.buys, 'perm length buys');
    close(sum(other, 'held'), baseHeld, 1e-9, 'perm total held');
    close(sum(other, 'consumed'), baseConsumed, 1e-9, 'perm total consumed');
    close(sum(other, 'bought'), baseBought, 1e-9, 'perm total bought');
    for (const band of ['low', 'mid', 'high']) {
      const bandHeld = other.filter((r) => r.band === band).reduce((s, r) => s + r.held, 0);
      close(bandHeld, { low: goldenExpected.bands.low, mid: goldenExpected.bands.mid, high: goldenExpected.bands.high }[band], 1e-9, `perm band held ${band}`);
    }
  }
  for (const perm of permutations) {
    const led = allocate(perm);
    const r = buildLotRegister(led, computeBuckets(led, 8));
    for (let i = 1; i < r.length; i++) {
      check(r[i - 1].rate <= r[i].rate, `perm sorted rate ${i}`);
      if (r[i - 1].rate === r[i].rate) {
        check(r[i - 1].index <= r[i].index, `perm sorted index ${i}`);
      }
    }
  }
});

group('lot register empty', () => {
  check(buildLotRegister(null, null).length === 0, 'null ledger -> []');
  check(buildLotRegister({}, null).length === 0, 'empty ledger -> []');
  check(buildLotRegister(allocate([]), null).length === 0, 'no lots -> []');
});

group('bandOfLot direct', () => {
  const low = buckets.low.lots[0];
  const mid = buckets.mid.lots[0];
  const high = buckets.high.lots[0];
  check(low && mid && high, 'golden buckets have lots');
  check(bandOfLot({ index: low.index, rate: low.rate }, buckets) === 'low', 'low first lot');
  check(bandOfLot({ index: mid.index, rate: mid.rate }, buckets) === 'mid', 'mid first lot');
  check(bandOfLot({ index: high.index, rate: high.rate }, buckets) === 'high', 'high first lot');
  const fallback = { heldAvgRate: 100, edge: 8 };
  check(bandOfLot({ index: 999, rate: 90 }, fallback) === 'low', 'fallback low');
  check(bandOfLot({ index: 999, rate: 100 }, fallback) === 'mid', 'fallback mid');
  check(bandOfLot({ index: 999, rate: 110 }, fallback) === 'high', 'fallback high');
});

group('dashboard render smoke', () => {
  const html = render(ctx({}));
  check(html.includes('data-screen="dashboard"'), 'wrapper');
  check(html.includes('data-realised'), 'realised part');
  check(html.includes('data-unrealised'), 'unrealised part');
  check(html.includes('data-all-in'), 'all-in part');
  check(html.includes('data-totals'), 'totals strip');
  check(html.includes('data-lots'), 'lot register');
  check(html.includes('[dash.definition.unrealised]'), 'unrealised definition');
  check(html.includes('kind-chip band-chip band-chip--low'), 'low band chip');
  check((html.match(/lot-consumed/g) || []).length >= 1, 'muted consumed rows');
  check(html.includes('<tfoot>'), 'tfoot present');
  check(html.includes('[dash.lots.heldCost]'), 'heldCost column');
  check((html.match(/<tr/g) || []).length === 20, `20 tr total, got ${(html.match(/<tr/g) || []).length}`);
  check(!html.includes('range.breakEven'), 'no break-even key');
  check(!html.includes('range.heldAvg'), 'no heldAvg key');
  check(!html.includes('range.heldAvgNote'), 'no heldAvgNote key');
  check(html.includes('261'), 'tfoot held grams');

  const noRate = render(ctx({}, { value: null, provenance: 'none', at: null }));
  check(noRate.includes('data-totals'), 'totals without rate');
  check(noRate.includes('data-lots'), 'lots without rate');
  check(noRate.includes('[dash.needRate]'), 'needRate hint without rate');
  check(noRate.includes('—'), 'em dash without rate');

  const empty = render(ctx({}));
  check(empty.length > 0, 'render returns html');
});

export { results, failures };