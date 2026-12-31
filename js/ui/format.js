function isFiniteNumber(value) {
  return typeof value === 'number' && isFinite(value);
}

function groupInt(int, sep) {
  let out = '';
  const len = int.length;
  for (let i = 0; i < len; i++) {
    out += int[i];
    if ((len - i - 1) % 3 === 0 && i < len - 1) out += sep;
  }
  return out;
}

function buildNumber(value, opts) {
  if (!isFiniteNumber(value)) return '';
  const lang = opts.lang === 'en' ? 'en' : 'tr';
  let decimals = opts.decimals;
  if (typeof decimals !== 'number' || !isFinite(decimals) || decimals < 0) decimals = 2;
  let s = value.toFixed(decimals);
  let neg = false;
  if (s.charCodeAt(0) === 45) { neg = true; s = s.slice(1); }
  let intPart = s;
  let fracPart = '';
  const dot = s.indexOf('.');
  if (dot !== -1) {
    intPart = s.slice(0, dot);
    fracPart = s.slice(dot + 1, dot + 1 + decimals);
  }
  if (intPart === '') intPart = '0';
  let out = intPart;
  if (!opts.plainDecimal) out = groupInt(out, lang === 'tr' ? '.' : ',');
  if (fracPart.length > 0) out += (lang === 'tr' ? ',' : '.') + fracPart;
  if (neg) out = '-' + out;
  return out;
}

function buildPercent(p, lang) {
  let r = Number(p.toFixed(6));
  let neg = false;
  if (r < 0) { neg = true; r = -r; }
  let s = String(r);
  let intPart = s;
  let fracPart = '';
  const dot = s.indexOf('.');
  if (dot !== -1) { intPart = s.slice(0, dot); fracPart = s.slice(dot + 1); }
  fracPart = fracPart.replace(/0+$/, '');
  let out = groupInt(intPart, lang === 'tr' ? '.' : ',');
  if (fracPart.length > 0) out += (lang === 'tr' ? ',' : '.') + fracPart;
  if (lang === 'tr') out = '%' + out; else out = out + '%';
  if (neg) out = '-' + out;
  return out;
}

export function formatNumber(value, opts = {}) {
  return buildNumber(value, opts);
}

export function formatTL(value, opts = {}) {
  if (!isFiniteNumber(value)) return '';
  return buildNumber(value, opts) + ' TL';
}

export function formatSignedTL(value, opts = {}) {
  if (!isFiniteNumber(value)) return '';
  let body = buildNumber(value, opts);
  if (value > 0) body = '+' + body;
  return body + ' TL';
}

export function formatGrams(value, opts = {}) {
  if (!isFiniteNumber(value)) return '';
  return buildNumber(value, opts) + ' g';
}

export function formatRate(value, opts = {}) {
  if (!isFiniteNumber(value)) return '';
  return buildNumber(value, opts) + ' TL/g';
}

export function formatPercent(value, opts = {}) {
  if (!isFiniteNumber(value)) return '';
  return buildPercent(value * 100, opts.lang === 'en' ? 'en' : 'tr');
}

export function formatPercentDigits(ratio, decimals = 1, opts = {}) {
  if (!isFiniteNumber(ratio)) return '';
  const lang = opts.lang === 'en' ? 'en' : 'tr';
  const value = Number(ratio) * 100;
  const negative = value < 0;
  const magnitude = buildNumber(Math.abs(value), { ...opts, decimals });
  const sign = negative ? '-' : (opts.sign === true && value > 0 ? '+' : '');
  return lang === 'tr' ? sign + '%' + magnitude : sign + magnitude + '%';
}

export function formatAge(ageMs, lang = 'tr') {
  if (typeof ageMs !== 'number' || !isFinite(ageMs) || ageMs < 0) return '';
  const totalSec = Math.floor(ageMs / 1000);
  if (totalSec < 0) return '';
  const daySec = 86400;
  const minSec = 60;
  const d = Math.floor(totalSec / daySec);
  const m = Math.floor((totalSec % daySec) / minSec);
  const s = totalSec % minSec;
  const units = [];
  if (d > 0) units.push([d, lang === 'tr' ? 'gün' : 'days']);
  if (m > 0) units.push([m, lang === 'tr' ? 'dk' : 'min']);
  if (s > 0) units.push([s, lang === 'tr' ? 'sn' : 's']);
  const picked = units.slice(0, 2);
  return picked.map((u) => u[0] + ' ' + u[1]).join(' ');
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

export function formatDateTime(iso, lang = 'tr') {
  if (typeof iso !== 'string' || iso.length === 0) return '';
  const t = Date.parse(iso);
  if (isNaN(t)) return '';
  const d = new Date(t);
  if (lang === 'en') {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

export function roundTo(value, decimals = 2) {
  if (typeof value !== 'number' || !isFinite(value)) return value;
  let d = decimals;
  if (typeof d !== 'number' || !isFinite(d) || d < 0) d = 2;
  const f = Math.pow(10, d);
  return Math.round((value * f) * (1 + Number.EPSILON)) / f;
}
