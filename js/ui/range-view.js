/**
 * js/ui/range-view.js — PRIMARY screen: LOW/MID/HIGH bands per SPEC §5.5 + §11.
 *
 * Per-card fill bars are replaced by one shared `div.rate-map` built from pure
 * `buildRateAxis` (js/ui/band-scale.js), a what-if explorer whose slider writes
 * only the local draft (never actions.setRate), a 100% gram share bar, and gap
 * chips shown only when a market reference exists. Break-even / held average are
 * context, never a target.
 */

import { buildRateAxis } from './band-scale.js';

export function render(ctx) {
  const { state, lang, t, fmt, drafts } = ctx;
  const figures = state.figures;
  const buckets = state.buckets;
  const plain = state.plainDecimal === true;
  const opt = { lang, plainDecimal: plain };

  const heldGrams = figures && figures.totals && Number.isFinite(Number(figures.totals.gramsHeld))
    ? Number(figures.totals.gramsHeld)
    : 0;

  let html = '<section class="card" data-screen="range">';
  html += '<h2 class="card-title">' + esc(t('range.title')) + '</h2>';

  // Empty ledger path: unchanged; keeps ledger.emptyHint (folder-sheet test).
  if (!figures || !buckets || heldGrams <= 0) {
    html += '<p class="empty">' + esc(t('range.empty')) + '</p>';
    html += '<p class="card-note">' + esc(t('ledger.emptyHint')) + '</p>';
    html += '</section>';
    return html;
  }

  const edge = Number.isFinite(Number(state.bandEdge)) ? Number(state.bandEdge) : 8;
  const heldAvg = Number(figures.heldAvgRate);
  const breakEven = Number(figures.breakEvenRate);

  const bandDefs = [
    { key: 'low', label: t('range.low') },
    { key: 'mid', label: t('range.mid') },
    { key: 'high', label: t('range.high') },
  ];
  const totalGrams = (buckets.low?.grams || 0) + (buckets.mid?.grams || 0) + (buckets.high?.grams || 0);

  const market = marketReference(state);
  const markers = {
    ref: market ? market.value : null,
    active: Number.isFinite(Number(state.rate && state.rate.value)) && Number(state.rate.value) > 0
      ? Number(state.rate.value)
      : null,
    heldAvg: Number.isFinite(heldAvg) && heldAvg > 0 ? heldAvg : null,
    breakEven: Number.isFinite(breakEven) && breakEven > 0 ? breakEven : null,
  };
  const axis = buildRateAxis({ buckets, markers });

  // Stat strip
  html += '<div class="stat-strip" data-stat-strip>';
  html += '<div class="stat-tile stat-tile--held" data-stat="held">';
  html += '<div class="stat-tile-head"><span class="stat-tile-label">' + esc(t('range.heldTotal')) + '</span> '
    + tip('tip-stat-held', t('range.heldTotal'), t('tip.stat.held')) + '</div>';
  html += '<div class="stat-tile-value">' + fmt.formatGrams(totalGrams, opt) + '</div>';
  html += '</div>';
  html += '<div class="stat-tile stat-tile--avg" data-stat="avg">';
  html += '<div class="stat-tile-head"><span class="stat-tile-label">' + esc(t('range.heldAvg')) + '</span> '
    + tip('tip-stat-avg', t('range.heldAvg'), t('tip.stat.avg')) + '</div>';
  html += '<div class="stat-tile-value">' + fmt.formatRate(heldAvg, opt) + '</div>';
  html += '</div>';
  html += '<div class="stat-tile stat-tile--breakEven" data-stat="breakEven">';
  html += '<div class="stat-tile-head"><span class="stat-tile-label">' + esc(t('range.breakEven')) + '</span> '
    + tip('tip-stat-breakEven', t('range.breakEven'), t('tip.stat.breakEven')) + '</div>';
  html += '<div class="stat-tile-value">' + fmt.formatRate(breakEven, opt) + '</div>';
  html += '</div>';
  html += '</div>';

  // Split row: rate map (band-edge header) + explorer
  html += '<div class="split-row">';
  html += '<div class="rate-map" data-rate-map>';
  html += '<div class="rate-map-header">';
  html += '<h3 class="card-title">' + esc(t('range.chartTitle')) + '</h3>';
  html += '<div class="field">';
  html += '<label class="field-label" for="band-edge">' + esc(t('range.bandEdge')) + '</label>';
  html += '<div class="field-row">';
  html += '<input id="band-edge" type="number" inputmode="decimal" step="any" min="0" max="100"'
    + ' value="' + String(edge) + '" data-action="band-edge">';
  html += tip('tip-band-edge', t('range.bandEdge'), t('range.bandEdgeTip', { edge: String(edge) }));
  html += '</div>';
  html += '</div>';
  html += '</div>';

  if (axis) {
    for (const def of bandDefs) {
      const band = axis.bands.find((b) => b.key === def.key) || axis.bands[0];
      html += '<div class="rate-map-lane" data-band="' + def.key + '">';
      html += '<span class="band-label">' + esc(def.label) + '</span>';
      html += '<div class="rate-map-track">' + segmentMarkup(def.key, band) + '</div>';
      html += '<span class="rate-map-text" data-band-text="' + def.key + '">'
        + fmt.formatGrams(Number(buckets[def.key]?.grams) || 0, opt) + ' · '
        + fmt.formatRate(Number(buckets[def.key]?.avgRate) || 0, opt)
        + tip('tip-lane-' + def.key, def.label, t('tip.map.lane', { min: fmt.formatRate(Number(buckets[def.key]?.minRate) || 0, opt), max: fmt.formatRate(Number(buckets[def.key]?.maxRate) || 0, opt), avg: fmt.formatRate(Number(buckets[def.key]?.avgRate) || 0, opt) }), def.key === 'high')
        + '</span>';
      html += '</div>';
    }

    html += '<div class="rate-map-axis"><span>' + esc(fmt.formatRate(axis.min, opt)) + '</span>'
      + '<span>' + esc(fmt.formatRate(axis.max, opt)) + '</span></div>';

    const byKey = new Map(axis.markers.map((m) => [m.key, m]));
    const order = ['ref', 'active', 'heldAvg', 'breakEven'];
    const present = order.filter((key) => markers[key] != null && byKey.has(key))
      .map((key) => byKey.get(key))
      .sort((a, b) => a.pos - b.pos);
    html += '<div class="rate-map-marks" style="height:' + (present.length * 1.6).toFixed(1) + 'rem">';
    present.forEach((m, i) => {
      const key = m.key;
      let markTip = '';
      if (key === 'ref') {
        markTip = tip('tip-mark-ref', t('rate.reference'), t('range.markRefTip', {
          value: fmt.formatRate(market.value, opt),
          source: market.source || '',
          updated: fmt.formatDateTime(market.updated, lang) || market.updated || '',
        }));
      } else if (key === 'active') {
        markTip = tip('tip-mark-active', t('range.mark.active'), t('range.markActiveTip'));
      } else if (key === 'heldAvg') {
        markTip = tip('tip-mark-heldAvg', t('range.heldAvg'), t('range.heldAvgNote'));
      } else if (key === 'breakEven') {
        markTip = tip('tip-mark-breakEven', t('range.breakEven'), t('range.breakEvenNote'));
      }
      const endCls = m.pos > 0.88 ? ' rate-map-mark--end' : '';
      html += '<div class="rate-map-mark' + endCls + '" data-marker="' + key
        + '" style="left:' + (m.pos * 100).toFixed(4) + '%;top:' + (i * 1.6).toFixed(1) + 'rem">'
        + '<span class="rate-map-mark-glyph">' + MARK_GLYPH[key] + '</span>'
        + '<span class="rate-map-mark-label">' + esc(t('mark.short.' + key)) + ' ' + esc(fmt.formatRate(m.value, opt)) + '</span>'
        + markTip + '</div>';
    });
    html += '</div>';
  } else {
    html += '<p class="hint">' + esc(t('range.empty')) + '</p>';
  }
  html += '</div>';

  // Explorer: slider writes ONLY drafts.range.sliderRate.
  const STEP = 0.25;
  const gridMin = axis ? Math.floor(axis.min / STEP) * STEP : 0;
  const gridMax = axis ? Math.ceil(axis.max / STEP) * STEP : 0;
  const sliderRate = axis
    ? snapToStep(resolveSliderRate(drafts, state), gridMin, gridMax, STEP)
    : resolveSliderRate(drafts, state);
  html += '<div class="explore" data-explore>';
  html += '<h3 class="card-title">' + esc(t('range.sliderTitle')) + ' '
    + tip('tip-explore-slider', t('range.sliderTitle'), t('tip.explore.slider')) + '</h3>';
  html += '<p class="explore-note">' + esc(t('explore.preview')) + '</p>';
  html += '<input id="explore-rate" type="range" data-action="explore-rate"'
    + ' min="' + String(gridMin) + '" max="' + String(gridMax) + '"'
    + ' step="' + String(STEP) + '" value="' + String(sliderRate) + '">';
  html += '<div class="explore-results" data-explore-results>';
  html += '<div class="explore-row" data-result="rate">';
  html += '<span class="explore-row-label">' + esc(t('explore.rowRate')) + ' '
    + tip('tip-explore-rate', t('explore.rowRate'), t('tip.explore.rate')) + '</span>';
  html += '<span class="explore-row-value" data-readout="rate">' + fmt.formatRate(sliderRate, opt) + '</span>';
  html += '</div>';
  html += '<div class="explore-row" data-result="held">';
  html += '<span class="explore-row-label">' + esc(t('explore.rowHeld')) + ' '
    + tip('tip-explore-held', t('explore.rowHeld'), t('range.exploreUnrealisedDef')) + '</span>';
  const unrealisedValue = (figures && typeof figures.unrealisedAt === 'function') ? Number(figures.unrealisedAt(sliderRate)) : NaN;
  if (Number.isFinite(unrealisedValue)) {
    html += '<span class="explore-row-value ' + (unrealisedValue >= 0 ? 'value-pos' : 'value-neg') + '" data-readout="held">' + fmt.formatSignedTL(unrealisedValue, opt) + '</span>';
  } else {
    html += '<span class="explore-row-value" data-readout="held">—</span>';
  }
  html += '</div>';
  html += '<div class="explore-row" data-result="allIn">';
  html += '<span class="explore-row-label">' + esc(t('explore.rowAllIn')) + ' '
    + tip('tip-explore-allIn', t('explore.rowAllIn'), t('tip.explore.allIn')) + '</span>';
  const allInValue = (figures && typeof figures.allInAt === 'function') ? Number(figures.allInAt(sliderRate)) : NaN;
  if (Number.isFinite(allInValue)) {
    html += '<span class="explore-row-value ' + (allInValue >= 0 ? 'value-pos' : 'value-neg') + '" data-readout="allIn">' + fmt.formatSignedTL(allInValue, opt) + '</span>';
  } else {
    html += '<span class="explore-row-value" data-readout="allIn">—</span>';
  }
  html += '</div>';
  html += '</div>';
  html += '</div>';

  html += '</div>';

  // Card row: gram distribution, marker legend, gap card
  html += '<div class="card-row">';
  html += '<div class="share-bar-wrap" data-share-bar>';
  html += '<h3 class="card-title">' + esc(t('range.shareTitle')) + '</h3>';
  html += '<div class="share-bar" data-share-bar-bar>';
  for (const def of bandDefs) html += shareSegment(def.key, buckets[def.key], totalGrams, fmt, t, opt);
  html += '</div>';
  html += '</div>';
  if (market != null) {
    html += '<div class="gap-card">';
    html += '<h3 class="card-title">' + esc(t('range.gapTitle')) + '</h3>';
    html += '<div class="gap-chips" data-gap-chips>';
    for (const def of bandDefs) {
      const avg = Number(buckets[def.key]?.avgRate) || 0;
      const pct = (avg - market.value) / market.value;
      const pctText = fmt.formatPercentDigits(pct, 1, { ...opt, sign: true });
      const gapLabel = t('range.gapChip', { band: def.label, pct: pctText });
      html += '<div class="gap-chip gap-chip--' + def.key + '" data-gap-chip="' + def.key + '">'
        + esc(gapLabel)
        + tip('tip-gap-' + def.key, gapLabel, t('range.gapTip', {
          avg: fmt.formatRate(avg, opt),
          ref: fmt.formatRate(market.value, opt),
          pct: pctText,
        }), def.key === 'high')
        + '</div>';
    }
    html += '</div>';
    html += '</div>';
  } else {
    html += '<div class="gap-card">';
    html += '<h3 class="card-title">' + esc(t('range.gapTitle')) + '</h3>';
    html += '<p class="card-note">' + esc(t('range.marketMissing')) + '</p>';
    html += '</div>';
  }
  html += '</div>';

  const invariant = buckets.sumEqualsHeld === true && Math.abs(totalGrams - heldGrams) <= 1e-9;
  html += '<p class="pill ' + (invariant ? 'pill-ok' : 'pill-warn') + '">'
    + esc(invariant ? t('range.invariantOk') : t('range.invariantFail')) + '</p>';

  html += '</section>';
  return html;
}

export function bind(root, ctx) {
  if (!root) return;
  const { actions, fmt, t } = ctx;
  const lang = ctx.lang === 'en' ? 'en' : 'tr';
  const opt = { lang, plainDecimal: ctx.state && ctx.state.plainDecimal === true };
  const renderScreen = typeof ctx.renderScreen === 'function' ? ctx.renderScreen : null;

  function rerender() {
    if (!renderScreen) return;
    try { renderScreen(root, ctx); } catch { /* footer shows errors */ }
  }

  // Band-edge input: change applies through the existing action, guarded 0 < v <= 100.
  const edgeInput = root.querySelector('[data-action="band-edge"]');
  if (edgeInput) {
    edgeInput.addEventListener('change', () => {
      const value = Number(edgeInput.value);
      if (!(value > 0 && value <= 100)) {
        const current = Number(ctx.state && ctx.state.bandEdge);
        edgeInput.value = String(Number.isFinite(current) ? current : 8);
        return;
      }
      try { actions.setBandEdge(value); } catch { /* footer shows errors */ }
      rerender();
    });
  }

  // Explorer slider: writes ONLY the local draft and updates its readout in place.
  const slider = root.querySelector('[data-action="explore-rate"]');
  const figures = ctx.state && ctx.state.figures;
  function writeReadout() {
    if (!slider || !figures) return;
    const r = Number(slider.value);
    if (!Number.isFinite(r)) return;
    if (ctx.drafts && ctx.drafts.range) ctx.drafts.range.sliderRate = String(slider.value);
    const rateEl = root.querySelector('[data-readout="rate"]');
    const heldEl = root.querySelector('[data-readout="held"]');
    const allInEl = root.querySelector('[data-readout="allIn"]');
    if (rateEl) rateEl.textContent = fmt.formatRate(r, opt);
    if (heldEl) { const u = (figures && typeof figures.unrealisedAt === 'function') ? Number(figures.unrealisedAt(r)) : NaN; heldEl.textContent = Number.isFinite(u) ? fmt.formatSignedTL(u, opt) : '—'; heldEl.className = 'explore-row-value' + (Number.isFinite(u) ? ' ' + (u >= 0 ? 'value-pos' : 'value-neg') : ''); }
    if (allInEl) { const a = (figures && typeof figures.allInAt === 'function') ? Number(figures.allInAt(r)) : NaN; allInEl.textContent = Number.isFinite(a) ? fmt.formatSignedTL(a, opt) : '—'; allInEl.className = 'explore-row-value' + (Number.isFinite(a) ? ' ' + (a >= 0 ? 'value-pos' : 'value-neg') : ''); }
  }
  if (slider) {
    slider.addEventListener('input', writeReadout);
    slider.addEventListener('change', writeReadout);
  }
}

function escAttr(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MARK_GLYPH = { ref: '◆', active: '●', heldAvg: '│', breakEven: '▾' };

function marketReference(state) {
  const result = state && state.market && state.market.result;
  if (!result) return null;
  if (result.value == null || !Number.isFinite(Number(result.value))) return null;
  const candidates = Array.isArray(result.candidates) ? result.candidates : [];
  const rate = state && state.rate;
  const wanted = rate && rate.provenance === 'fetched' && rate.sourceId ? rate.sourceId : null;
  const chosen = (wanted ? candidates.find((c) => c.sourceId === wanted) : null)
    || candidates[0]
    || null;
  const value = chosen && Number.isFinite(Number(chosen.value))
    ? Number(chosen.value)
    : Number(result.value);
  const source = chosen
    ? (typeof chosen.attribution === 'string' ? chosen.attribution : String(chosen.attribution?.text ?? chosen.attribution?.sourceId ?? ''))
    : String(result.source || '');
  const updated = chosen && chosen.updatedAt != null ? chosen.updatedAt : (result.updatedAt || '');
  return { value, source: String(source), updated: String(updated) };
}

function snapToStep(value, min, max, step) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  const snapped = min + Math.round((n - min) / step) * step;
  return Math.max(min, Math.min(max, snapped));
}

function resolveSliderRate(drafts, state) {
  const stored = drafts && drafts.range ? drafts.range.sliderRate : null;
  if (stored !== null && stored !== undefined && stored !== '') {
    const n = Number(stored);
    if (Number.isFinite(n)) return n;
  }
  const active = state && state.rate && Number.isFinite(Number(state.rate.value))
    ? Number(state.rate.value)
    : 0;
  if (active > 0) return active;
  const heldAvg = state && state.figures && Number.isFinite(Number(state.figures.heldAvgRate))
    ? Number(state.figures.heldAvgRate)
    : 0;
  return heldAvg > 0 ? heldAvg : 0;
}

function segmentMarkup(key, band) {
  if (!band || !(Number(band.grams) > 0)) return '';
  if (band.hasSpan === false) {
    const pos = band ? band.avgPos : 0;
    return '<div class="rate-map-seg rate-map-seg--degenerate rate-map-seg--' + key + '" data-band="' + key
      + '" data-degenerate="true" style="left:' + (pos * 100).toFixed(4) + '%"></div>';
  }
  const start = Math.min(band.startPos, band.endPos);
  const end = Math.max(band.startPos, band.endPos);
  return '<div class="rate-map-seg rate-map-seg--' + key + '" data-band="' + key
    + '" style="left:' + (start * 100).toFixed(4) + '%;width:' + ((end - start) * 100).toFixed(4) + '%"></div>'
    + '<div class="rate-map-avg rate-map-avg--' + key + '" data-band="' + key
    + '" style="left:' + (Number(band.avgPos) * 100).toFixed(4) + '%"></div>';
}

function tip(id, label, text, end) {
  return '<span class="tip' + (end ? ' tip--end' : '') + '" tabindex="0" role="button"'
    + ' aria-label="' + escAttr(label) + '" aria-describedby="' + id + '">'
    + '<span class="tip-icon" aria-hidden="true">i</span>'
    + '<span class="tip-body" role="tooltip" id="' + id + '">' + escAttr(text) + '</span>'
    + '</span>';
}



function shareSegment(key, band, totalGrams, fmt, t, opt) {
  const grams = Number(band && band.grams) || 0;
  const pct = totalGrams > 0 ? (grams / totalGrams) * 100 : 0;
  const share = totalGrams > 0 ? grams / totalGrams : 0;
  const text = t('range.bandTip', {
    avg: fmt.formatRate(Number(band && band.avgRate) || 0, opt),
    grams: fmt.formatGrams(grams, opt),
    share: fmt.formatPercentDigits(share, 1, opt),
  });
  return '<div class="share-seg share-seg--' + key + '" style="width:' + Math.max(0, Math.min(100, pct)).toFixed(4) + '%"'
    + ' tabindex="0" aria-describedby="tip-share-' + key + '">'
    + '<span class="tip-body" role="tooltip" id="tip-share-' + key + '">' + esc(text) + '</span>'
    + '</div>';
}


