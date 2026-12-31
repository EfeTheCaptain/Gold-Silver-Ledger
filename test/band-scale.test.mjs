import { readFileSync } from 'node:fs';
import { allocate } from '../js/engine/lofo.js';
import { computeBuckets } from '../js/engine/buckets.js';
import { buildRateAxis } from '../js/ui/band-scale.js';

const goldenLedger = JSON.parse(readFileSync(new URL('../fixtures/sample-ledger.json', import.meta.url), 'utf8'));
const sampleExpected = JSON.parse(readFileSync(new URL('../fixtures/sample-expected.json', import.meta.url), 'utf8'));

const rows = goldenLedger.rows.map((r) => ({
  kind: r.kind,
  grams: r.grams,
  rate: r.rate,
  sheetRow: r.sheetRow,
  date: r.date,
  id: r.sheetRow,
}));

const ledger = allocate(rows);
const buckets = computeBuckets(ledger, 8);

const MARKERS = {
  ref: 70.53,
  active: 98,
  heldAvg: sampleExpected.heldAvgRate,
  breakEven: sampleExpected.breakEvenRate,
};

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
  if (Math.abs(Number(a) - Number(e)) > tol) {
    throw new Error(`${msg}: actual=${a}, expected=${e}, diff=${Math.abs(Number(a) - Number(e))}`);
  }
}

function posOf(axis, key) {
  const m = axis.markers.find((x) => x.key === key);
  check(m != null, `marker ${key} missing`);
  return m.pos;
}

group('buildRateAxis sample markers', () => {
  check(MARKERS.breakEven !== null, 'sample breakEven missing');
  const axis = buildRateAxis({ buckets, markers: MARKERS });
  check(axis != null, 'buildRateAxis returned null on sample buckets');
  check(axis.min < MARKERS.ref, `min=${axis.min} not below ref=${MARKERS.ref}`);
  check(axis.max > Math.max(buckets.high.maxRate, buckets.mid.maxRate, buckets.low.maxRate),
    `max=${axis.max} not above highest band max rate`);
  for (const m of axis.markers) {
    check(m.pos > 0 && m.pos < 1, `marker ${m.key} pos not strictly inside: ${m.pos}`);
    check(Number.isFinite(m.value) && Number.isFinite(m.pos), `marker ${m.key} non-finite`);
  }
  check(posOf(axis, 'ref') < axis.bands[0].startPos,
    `ref pos=${posOf(axis, 'ref')} not left of low start=${axis.bands[0].startPos}`);
  const refVal = axis.markers.find((m) => m.key === 'ref').value;
  const heldAvgVal = axis.markers.find((m) => m.key === 'heldAvg').value;
  const breakEvenVal = axis.markers.find((m) => m.key === 'breakEven').value;
  check(!Number.isFinite(breakEvenVal) || breakEvenVal === MARKERS.breakEven, 'breakEven marker value mismatch');
  check(MARKERS.heldAvg === heldAvgVal, 'heldAvg marker value mismatch');
  check(MARKERS.active === axis.markers.find((m) => m.key === 'active').value, 'active marker value mismatch');
  check(MARKERS.breakEven === breakEvenVal, 'breakEven marker value mismatch');
  const byValue = [...axis.markers].sort((a, b) => a.value - b.value);
  let prev = -Infinity;
  for (const m of byValue) {
    check(m.pos > prev, `marker pos not increasing with value: ${m.key}`);
    prev = m.pos;
  }
  let sumShares = 0;
  for (const band of axis.bands) sumShares += band.share;
  check(Math.abs(sumShares - 1) <= 1e-9, `band shares sum=${sumShares}`);
  check(axis.bands.reduce((s, b) => s + b.grams, 0)
    === (buckets.low.grams + buckets.mid.grams + buckets.high.grams),
    'band grams do not sum to bucket grams');
  const totalGrams = buckets.low.grams + buckets.mid.grams + buckets.high.grams;
  check(axis.bands.every((b) => Math.abs(b.share - b.grams / totalGrams) <= 1e-12),
    'shares not grams/total');
  const allVals = [MARKERS.ref, MARKERS.active, MARKERS.heldAvg, MARKERS.breakEven]
    .concat(...axis.bands.filter((b) => b.grams > 0 && b.minRate != null && b.maxRate != null)
      .flatMap((b) => [b.minRate, b.maxRate]))
    .filter(Number.isFinite);
  const min0 = Math.min(...allVals);
  const max0 = Math.max(...allVals);
  const pad = (max0 - min0) * 0.06;
  check(Math.abs(axis.min - Math.max(0, min0 - pad)) < 1e-9,
    `axis.min=${axis.min} expected=${Math.max(0, min0 - pad)}`);
  check(Math.abs(axis.max - (max0 + pad)) < 1e-9,
    `axis.max=${axis.max} expected=${max0 + pad}`);
});

group('buildRateAxis degenerate inputs', () => {
  check(buildRateAxis({ buckets: null }) === null, 'buildRateAxis(null buckets) must return null');
  check(buildRateAxis({ buckets: undefined }) === null, 'buildRateAxis(undefined buckets) must return null');
  check(buildRateAxis({}) === null, 'buildRateAxis({}) must return null');

  const single = { low: { grams: 10, avgRate: 100, minRate: 100, maxRate: 100 }, mid: { grams: 0, avgRate: 0, minRate: null, maxRate: null }, high: { grams: 0, avgRate: 0, minRate: null, maxRate: null } };
  const singleAxis = buildRateAxis({ buckets: single, markers: { ref: null, active: 100, heldAvg: 100, breakEven: 100 } });
  check(singleAxis != null, 'single-point axis returned null');
  check(singleAxis.bands.every((b) => b.grams === 0 || b.hasSpan === false), 'single-point band must not have a span');
  for (const m of singleAxis.markers) check(Number.isFinite(m.pos) && m.pos >= 0 && m.pos <= 1, `single point ${m.key} pos ${m.pos}`);
  for (const band of singleAxis.bands) check(Number.isFinite(band.startPos) && Number.isFinite(band.endPos) && Number.isFinite(band.avgPos), `single band ${band.key} non-finite pos`);
  check(singleAxis.bands[0].grams === 10 && singleAxis.bands[0].hasSpan === false, 'single band with zero width must have hasSpan false');

  const refNull = buildRateAxis({ buckets, markers: { ref: null, active: 98, heldAvg: sampleExpected.heldAvgRate, breakEven: sampleExpected.breakEvenRate } });
  check(refNull != null, 'axis with ref:null returned null');
  check(!refNull.markers.some((m) => m.key === 'ref'), 'ref marker must be omitted');
  check(refNull.markers.some((m) => m.key === 'active'), 'active marker missing');
  check(refNull.markers.some((m) => m.key === 'heldAvg'), 'heldAvg marker missing');
  check(refNull.markers.some((m) => m.key === 'breakEven'), 'breakEven marker missing');

  const zeroGram = {
    low: { grams: 0, avgRate: 0, minRate: null, maxRate: null },
    mid: { grams: 0, avgRate: 0, minRate: null, maxRate: null },
    high: { grams: 0, avgRate: 0, minRate: null, maxRate: null },
  };
  const zeroAxis = buildRateAxis({ buckets: zeroGram, markers: { ref: 10, active: 20, heldAvg: 30, breakEven: 40 } });
  check(zeroAxis != null, 'zero-gram buckets should still return an axis from markers');
  for (const band of zeroAxis.bands) {
    check(band.hasSpan === false, `zero-gram band ${band.key} has a span`);
    check(band.startPos === band.endPos && band.avgPos === band.startPos, `zero band ${band.key} positions differ`);
    check(Number.isFinite(band.share) && band.share === 0, `zero band ${band.key} share ${band.share}`);
  }
  check(buildRateAxis({ buckets: zeroGram, markers: { ref: null, active: null, heldAvg: null, breakEven: null } }) == null,
    'zero grams and no markers must return null');

  const nullNumbers = buildRateAxis({ buckets: { low: { grams: 5, avgRate: NaN, minRate: NaN, maxRate: NaN }, mid: { grams: 0, avgRate: 0, minRate: null, maxRate: null }, high: { grams: 0, avgRate: 0, minRate: null, maxRate: null } }, markers: { ref: 10, active: 20, heldAvg: 30, breakEven: 40 } });
  check(nullNumbers != null, 'non-finite band rates returned null');
  for (const band of nullNumbers.bands) {
    check(Number.isFinite(band.startPos) && Number.isFinite(band.endPos) && Number.isFinite(band.avgPos), `band ${band.key} non-finite pos`);
    check(band.startPos >= 0 && band.startPos <= 1 && band.endPos >= 0 && band.endPos <= 1, `band ${band.key} pos out of range`);
  }
  for (const m of nullNumbers.markers) check(m.pos >= 0 && m.pos <= 1, `marker ${m.key} pos out of range`);

  // padRatio variations must not break the contract.
  const tight = buildRateAxis({ buckets, markers: MARKERS, padRatio: 0.01 });
  const wide = buildRateAxis({ buckets, markers: MARKERS, padRatio: 0.5 });
  check(tight != null && wide != null, 'padRatio variants returned null');
  check(wide.min <= tight.min && wide.max >= tight.max, 'padRatio=0.5 should widen the axis');
});

group('buildRateAxis band geometry', () => {
  const axis = buildRateAxis({ buckets, markers: MARKERS });
  for (const band of axis.bands) {
    check(['low', 'mid', 'high'].includes(band.key), `unknown band key ${band.key}`);
    check(Number.isFinite(band.avgPos) && band.avgPos >= 0 && band.avgPos <= 1, `band ${band.key} avgPos out of range`);
    check(Number.isFinite(band.startPos) && Number.isFinite(band.endPos), `band ${band.key} pos non-finite`);
    if (band.hasSpan) {
      check(Math.abs((band.endPos - band.startPos) - (band.maxRate - band.minRate) / axis.span) < 1e-9,
        `band ${band.key} span width mismatch`);
      check(band.startPos <= band.endPos, `band ${band.key} inverted span`);
    } else {
      check(band.startPos === band.endPos && band.endPos === band.avgPos, `band ${band.key} zero-span not collapsed`);
    }
  }
});

export { results, failures };
