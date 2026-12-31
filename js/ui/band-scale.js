function finitePositive(value) {
  return Number.isFinite(Number(value)) && Number(value) > 0;
}

function position(value, min, span) {
  if (!(span > 0)) return 0;
  return Math.max(0, Math.min(1, (value - min) / span));
}

export function buildRateAxis({ buckets, markers, padRatio = 0.06 } = {}) {
  if (!buckets || typeof buckets !== 'object') return null;
  const markerInput = markers || {};
  const values = [];
  const markerKeys = ['ref', 'active', 'heldAvg', 'breakEven'];
  for (const key of markerKeys) if (finitePositive(markerInput[key])) values.push(Number(markerInput[key]));
  const keys = ['low', 'mid', 'high'];
  for (const key of keys) {
    const band = buckets[key] || {};
    if (!(Number(band.grams) > 0)) continue;
    const lo = finitePositive(band.minRate) ? Number(band.minRate) : null;
    const hi = finitePositive(band.maxRate) ? Number(band.maxRate) : null;
    if (lo != null && hi != null) values.push(lo, hi);
    else if (finitePositive(band.avgRate)) values.push(Number(band.avgRate));
  }
  if (!values.length) return null;
  const min0 = Math.min(...values);
  const max0 = Math.max(...values);
  const rawSpan = max0 - min0;
  const ratio = Number.isFinite(Number(padRatio)) && Number(padRatio) >= 0 ? Number(padRatio) : 0.06;
  const pad = rawSpan > 0 ? rawSpan * ratio : Math.max(max0 * 0.1, 1);
  const min = Math.max(0, min0 - pad);
  const max = max0 + pad;
  const span = max - min;
  const total = keys.reduce((sum, key) => sum + (Number(buckets[key]?.grams) > 0 ? Number(buckets[key].grams) : 0), 0);
  const outBands = keys.map((key) => {
    const band = buckets[key] || {};
    const grams = Number.isFinite(Number(band.grams)) ? Number(band.grams) : 0;
    const avgRate = Number(band.avgRate);
    const minRate = finitePositive(band.minRate) ? Number(band.minRate) : null;
    const maxRate = finitePositive(band.maxRate) ? Number(band.maxRate) : null;
    const avgPos = position(finitePositive(avgRate) ? avgRate : min, min, span);
    const hasSpan = grams > 0 && minRate != null && maxRate != null;
    const degenerate = hasSpan && maxRate - minRate <= 0;
    return { key, grams, avgRate, minRate, maxRate, startPos: hasSpan && !degenerate ? position(minRate, min, span) : avgPos, endPos: hasSpan && !degenerate ? position(maxRate, min, span) : avgPos, avgPos, hasSpan: hasSpan && !degenerate, share: total > 0 ? grams / total : 0 };
  });
  return {
    min, max, span,
    markers: markerKeys.filter((key) => finitePositive(markerInput[key])).map((key) => ({ key, value: Number(markerInput[key]), pos: position(Number(markerInput[key]), min, span) })),
    bands: outBands,
  };
}
