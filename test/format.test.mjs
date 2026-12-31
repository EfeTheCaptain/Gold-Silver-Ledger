import {
  formatNumber,
  formatTL,
  formatSignedTL,
  formatGrams,
  formatRate,
  formatPercent,
  formatPercentDigits,
  formatAge,
  formatDateTime,
  roundTo
} from '../js/ui/format.js';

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

group('formatNumber tr', () => {
  check(formatNumber(1234.56) === '1.234,56', `tr 1234.56: ${formatNumber(1234.56)}`);
  check(formatNumber(12345.678) === '12.345,68', `tr 12345.678: ${formatNumber(12345.678)}`);
  check(formatNumber(-987.65) === '-987,65', `tr -987.65: ${formatNumber(-987.65)}`);
  check(formatNumber(0) === '0,00', `tr 0: ${formatNumber(0)}`);
});

group('formatNumber en', () => {
  check(formatNumber(1234.56, { lang: 'en' }) === '1,234.56', `en 1234.56: ${formatNumber(1234.56, { lang: 'en' })}`);
  check(formatNumber(12345.678, { lang: 'en' }) === '12,345.68', `en 12345.678: ${formatNumber(12345.678, { lang: 'en' })}`);
});

group('formatNumber plainDecimal', () => {
  check(formatNumber(1234.56, { lang: 'tr', plainDecimal: true }) === '1234,56', `tr plain 1234.56: ${formatNumber(1234.56, { lang: 'tr', plainDecimal: true })}`);
});

group('formatSignedTL', () => {
  check(formatSignedTL(12345.678) === '+12.345,68 TL', `signed tr pos: ${formatSignedTL(12345.678)}`);
  check(formatSignedTL(12345.678, { lang: 'en' }) === '+12,345.68 TL', `signed en pos: ${formatSignedTL(12345.678, { lang: 'en' })}`);
  check(formatSignedTL(-987.65) === '-987,65 TL', `signed neg: ${formatSignedTL(-987.65)}`);
});

group('formatGrams & formatRate', () => {
  check(formatGrams(1234.5) === '1.234,50 g', `grams: ${formatGrams(1234.5)}`);
  check(formatRate(123.456) === '123,46 TL/g', `rate: ${formatRate(123.456)}`);
});

group('formatPercent', () => {
  check(formatPercent(0.389) === '%38,9', `percent tr: ${formatPercent(0.389)}`);
  check(formatPercent(0.389, { lang: 'en' }) === '38.9%', `percent en: ${formatPercent(0.389, { lang: 'en' })}`);
});

group('formatAge', () => {
  check(formatAge(45000, 'tr') === '45 sn', `age tr 45: ${formatAge(45000, 'tr')}`);
  check(formatAge(45000, 'en') === '45 s', `age en 45: ${formatAge(45000, 'en')}`);
  check(formatAge(137000, 'tr') === '2 dk 17 sn', `age tr 137: ${formatAge(137000, 'tr')}`);
  check(formatAge(137000, 'en') === '2 min 17 s', `age en 137: ${formatAge(137000, 'en')}`);
  check(formatAge(3 * 24 * 60 * 60 * 1000, 'tr') === '3 gün', `age tr 3d: ${formatAge(3 * 24 * 60 * 60 * 1000, 'tr')}`);
  check(formatAge(3 * 24 * 60 * 60 * 1000, 'en') === '3 days', `age en 3d: ${formatAge(3 * 24 * 60 * 60 * 1000, 'en')}`);
});

group('non-finite inputs', () => {
  check(formatNumber(null) === '', 'formatNumber(null)');
  check(formatNumber(undefined) === '', 'formatNumber(undefined)');
  check(formatNumber(NaN) === '', 'formatNumber(NaN)');
  check(formatNumber(Infinity) === '', 'formatNumber(Infinity)');
  check(formatTL(null) === '', 'formatTL(null)');
  check(formatTL(undefined) === '', 'formatTL(undefined)');
  check(formatTL(NaN) === '', 'formatTL(NaN)');
  check(formatTL(Infinity) === '', 'formatTL(Infinity)');
  check(formatSignedTL(null) === '', 'formatSignedTL(null)');
  check(formatSignedTL(undefined) === '', 'formatSignedTL(undefined)');
  check(formatSignedTL(NaN) === '', 'formatSignedTL(NaN)');
  check(formatGrams(null) === '', 'formatGrams(null)');
  check(formatGrams(undefined) === '', 'formatGrams(undefined)');
  check(formatGrams(NaN) === '', 'formatGrams(NaN)');
  check(formatRate(null) === '', 'formatRate(null)');
  check(formatRate(undefined) === '', 'formatRate(undefined)');
  check(formatRate(NaN) === '', 'formatRate(NaN)');
  check(formatPercent(null) === '', 'formatPercent(null)');
  check(formatPercent(undefined) === '', 'formatPercent(undefined)');
  check(formatPercent(NaN) === '', 'formatPercent(NaN)');
  check(formatPercent(Infinity) === '', 'formatPercent(Infinity)');
  check(formatDateTime(null) === '', 'formatDateTime(null)');
  check(formatDateTime(undefined) === '', 'formatDateTime(undefined)');
  check(formatDateTime('not-a-date') === '', 'formatDateTime(invalid)');
});

group('roundTo', () => {
  check(typeof roundTo(1.005, 2) === 'number', 'roundTo(1.005,2) must return a number');
  check(Number.isInteger(roundTo(1234.567, 0)), 'roundTo(x,0) must return an integer-valued number');
});

group('formatPercentDigits (U5)', () => {
  check(formatPercentDigits(0.2936794, 1, { lang: 'tr' }) === '%29,4', `tr 0.2936794: ${formatPercentDigits(0.2936794, 1, { lang: 'tr' })}`);
  check(formatPercentDigits(0.2936794, 1, { lang: 'en' }) === '29.4%', `en 0.2936794: ${formatPercentDigits(0.2936794, 1, { lang: 'en' })}`);
  check(formatPercentDigits(0.5359, 1, { lang: 'tr', sign: true }) === '+%53,6', `tr signed: ${formatPercentDigits(0.5359, 1, { lang: 'tr', sign: true })}`);
  check(formatPercentDigits(0.5359, 1, { lang: 'en', sign: true }) === '+53.6%', `en signed: ${formatPercentDigits(0.5359, 1, { lang: 'en', sign: true })}`);
  check(formatPercentDigits(NaN, 1, {}) === '', 'formatPercentDigits(NaN) must be empty');
  check(formatPercentDigits(null, 1, {}) === '', 'formatPercentDigits(null) must be empty');
  check(formatPercentDigits(-0.052, 1, { lang: 'tr' }) === '-%5,2', `tr negative: ${formatPercentDigits(-0.052, 1, { lang: 'tr' })}`);
  check(formatPercentDigits(-0.052, 1, { lang: 'en' }) === '-5.2%', `en negative: ${formatPercentDigits(-0.052, 1, { lang: 'en' })}`);
  check(formatPercentDigits(0.5, 2, { lang: 'en' }) === '50.00%', `en decimals=2: ${formatPercentDigits(0.5, 2, { lang: 'en' })}`);
  check(formatPercentDigits(0, 1, { lang: 'tr' }) === '%0,0', `tr zero: ${formatPercentDigits(0, 1, { lang: 'tr' })}`);
  check(formatPercentDigits(1, 0, { lang: 'en' }) === '100%', `en decimals=0: ${formatPercentDigits(1, 0, { lang: 'en' })}`);
  check(formatPercentDigits(0.2936794, 1, { lang: 'tr', plainDecimal: true }) === '%29,4', `tr plainDecimal: ${formatPercentDigits(0.2936794, 1, { lang: 'tr', plainDecimal: true })}`);
});

export { results, failures };
