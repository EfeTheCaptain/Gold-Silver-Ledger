/**
 * js/ui/dashboard.js — §6 headline + §11.5 named totals strip + lot register.
 *
 * Wrapper <div data-screen="dashboard"> holds three sibling <section class="card">
 * blocks in order: headline (data-realised / data-unrealised / data-all-in),
 * totals strip (div.totals-strip[data-totals], four cells), lot register
 * (div.lot-register[data-lots], table.lots-table). Read-only: bind() is a no-op.
 *
 * Break-even and the held-stock average are NOT here (range view only).
 */

import { buildLotRegister } from './lot-register.js';

export function render(ctx) {
  const { state, lang, t, fmt } = ctx;
  const plain = state.plainDecimal === true;
  const opt = { lang, plainDecimal: plain };
  const figures = state.figures;
  const rate = state.rate || { value: null, provenance: 'none', at: null, sourceId: null };
  const rateStatus = state.rateStatus || { stale: false, ageMs: null, reasons: [] };

  if (!figures || !figures.totals) {
    return '<div data-screen="dashboard">'
      + '<section class="card"><h2 class="card-title">' + esc(t('dash.title')) + '</h2>'
      + '<p class="empty">' + esc(t('range.empty')) + '</p>'
      + '</section></div>';
  }

  const totals = figures.totals;
  const realised = Number(figures.realised) || 0;
  const rateValue = rate.value == null ? null : Number(rate.value);
  const needRate = rateValue == null || !Number.isFinite(rateValue);
  const heldGrams = Number(totals.gramsHeld) || 0;

  // ---- 1. headline ---------------------------------------------------------
  const stale = rateStatus.stale === true;
  const provLabel = rate.provenance === 'typed'
    ? t('rate.provenance.typed')
    : rate.provenance === 'fetched'
      ? t('rate.provenance.fetched')
      : t('rate.provenance.none');
  const basisLabel = stale
    ? t('dash.savedRate', {
      rate: fmt.formatRate(rateValue, opt),
      when: [provLabel, fmt.formatDateTime(rate.at, lang) || ''].filter(Boolean).join(', '),
    })
    : t('dash.atRate', { rate: fmt.formatRate(rateValue, opt) });

  let html = '<div data-screen="dashboard">';
  html += '<section class="card">';
  html += '<h2 class="card-title">' + esc(t('dash.title')) + '</h2>';
  html += '<div class="headline">';

  html += '<div class="headline-part" data-realised>';
  html += '<p class="card-note">' + esc(t('dash.realised')) + '</p>';
  html += '<p class="card-value ' + signed(realised) + '">'
    + esc(fmt.formatSignedTL(realised, opt)) + '</p>';
  html += '<p class="card-note">' + esc(t('dash.definition.realised')) + '</p>';
  html += '</div>';

  html += '<div class="headline-part" data-unrealised>';
  html += '<p class="card-note">' + esc(t('dash.unrealised')) + '</p>';
  if (needRate) {
    html += '<p class="card-value">—</p>';
  } else {
    html += '<p class="card-value ' + signed(Number(figures.unrealisedAt(rateValue))) + '">'
      + esc(fmt.formatSignedTL(Number(figures.unrealisedAt(rateValue)), opt)) + '</p>';
  }
  html += '<p class="card-note">' + esc(t('dash.definition.unrealised')) + '</p>';
  html += '<p class="card-note">' + esc(t('dash.heldGrams', { grams: fmt.formatGrams(heldGrams, opt) })) + '</p>';
  html += '</div>';

  html += '<div class="headline-part" data-all-in>';
  html += '<p class="card-note">' + esc(t('dash.allIn')) + '</p>';
  if (needRate) {
    html += '<p class="card-value">—</p>';
  } else {
    html += '<p class="card-value ' + signed(Number(figures.allInAt(rateValue))) + '">'
      + esc(fmt.formatSignedTL(Number(figures.allInAt(rateValue)), opt)) + '</p>';
  }
  html += '<p class="card-note">' + esc(t('dash.definition.allIn')) + '</p>';
  html += '<p class="card-note">' + (needRate ? esc(t('dash.needRate')) : esc(basisLabel)) + '</p>';
  html += '</div>';

  html += '</div>';

  if (stale) {
    html += '<p class="pill pill-warn">' + esc(t('rate.stale.title')) + '</p>';
    const reasons = Array.isArray(rateStatus.reasons) ? rateStatus.reasons : [];
    for (const reason of reasons) {
      const key = typeof reason === 'string' && reason.startsWith('rate.stale.reason.') ? reason : null;
      if (key) html += '<p class="hint">' + esc(t(key)) + '</p>';
    }
  }
  if (needRate) {
    html += '<p class="hint">' + esc(t('dash.needRate')) + '</p>';
  }
  html += '</section>';

  // ---- 2. totals strip ------------------------------------------------------
  html += '<section class="card">';
  html += '<h2 class="card-title">' + esc(t('dash.totalsTitle')) + '</h2>';
  html += '<div class="totals-strip" data-totals>';

  html += '<div>';
  html += '<p class="card-note">' + esc(t('dash.totalsBought')) + '</p>';
  html += '<p class="card-value">' + esc(fmt.formatGrams(Number(totals.gramsBought) || 0, opt)) + '</p>';
  html += '<p class="card-note">' + esc(t('dash.totalsCost', { tl: fmt.formatTL(Number(totals.totalCost) || 0, opt) })) + '</p>';
  html += '</div>';

  html += '<div>';
  html += '<p class="card-note">' + esc(t('dash.totalsSold')) + '</p>';
  html += '<p class="card-value">' + esc(fmt.formatGrams(Number(totals.gramsSold) || 0, opt)) + '</p>';
  html += '<p class="card-note">' + esc(t('dash.totalsRevenue', { tl: fmt.formatTL(Number(totals.totalRevenue) || 0, opt) })) + '</p>';
  html += '</div>';

  html += '<div>';
  html += '<p class="card-note">' + esc(t('dash.totalsHeld')) + '</p>';
  html += '<p class="card-value">' + esc(fmt.formatGrams(Number(totals.gramsHeld) || 0, opt)) + '</p>';
  html += '<p class="card-note">' + esc(t('dash.totalsHeldCost', { tl: fmt.formatTL(Number(figures.heldCost) || 0, opt) })) + '</p>';
  html += '</div>';

  html += '<div>';
  html += '<p class="card-note">' + esc(t('dash.avgBuyAll')) + '</p>';
  html += '<p class="card-value">' + esc(fmt.formatRate(Number(figures.avgBuyRateAll) || 0, opt)) + '</p>';
  html += '<p class="card-note">' + esc(t('dash.avgBuyAllNote')) + '</p>';
  html += '</div>';

  html += '</div>';
  html += '</section>';

  // ---- 3. lot register ------------------------------------------------------
  html += '<section class="card">';
  html += '<h2 class="card-title">' + esc(t('dash.lotsTitle')) + '</h2>';
  const lots = buildLotRegister(state.ledger, state.buckets);
  const heldCount = lots.filter((r) => r.held > 0).length;
  html += '<p class="card-note">' + esc(t('dash.lotsCount', {
    total: lots.length,
    held: heldCount,
  })) + '</p>';

  if (lots.length === 0) {
    html += '<p class="empty">' + esc(t('range.empty')) + '</p>';
  } else {
    let sumBought = 0;
    let sumConsumed = 0;
    let sumHeld = 0;
    let sumHeldCost = 0;
    html += '<div class="lot-register" data-lots><div class="table-wrap">'
      + '<table class="ledger-table lots-table"><thead><tr>'
      + '<th scope="col" class="cell-num">' + esc(t('ledger.col.rate')) + '</th>'
      + '<th scope="col">' + esc(t('dash.lots.band')) + '</th>'
      + '<th scope="col" class="cell-num">' + esc(t('dash.lots.bought')) + '</th>'
      + '<th scope="col" class="cell-num">' + esc(t('dash.lots.consumed')) + '</th>'
      + '<th scope="col" class="cell-num">' + esc(t('dash.lots.held')) + '</th>'
      + '<th scope="col" class="cell-num">' + esc(t('dash.lots.heldCost')) + '</th>'
      + '</tr></thead><tbody>';
    for (const lot of lots) {
      sumBought += Number(lot.bought) || 0;
      sumConsumed += Number(lot.consumed) || 0;
      sumHeld += Number(lot.held) || 0;
      sumHeldCost += Number(lot.heldCost) || 0;
      const rowClass = lot.held <= 0 ? ' lot-consumed' : '';
      html += '<tr class="lot' + rowClass + '">';
      html += '<td class="cell-num">' + esc(fmt.formatRate(lot.rate, opt)) + '</td>';
      html += '<td><span class="kind-chip band-chip band-chip--' + esc(String(lot.band)) + '">'
        + esc(t('range.' + String(lot.band))) + '</span></td>';
      html += '<td class="cell-num">' + esc(fmt.formatGrams(lot.bought, opt)) + '</td>';
      html += '<td class="cell-num">' + esc(fmt.formatGrams(lot.consumed, opt)) + '</td>';
      html += '<td class="cell-num">' + esc(fmt.formatGrams(lot.held, opt)) + '</td>';
      html += '<td class="cell-num">' + esc(fmt.formatTL(lot.heldCost, opt)) + '</td>';
      html += '</tr>';
    }
    html += '</tbody><tfoot><tr>'
      + '<td class="cell-num">—</td>'
      + '<td class="cell-num">—</td>'
      + '<td class="cell-num">' + esc(fmt.formatGrams(sumBought, opt)) + '</td>'
      + '<td class="cell-num">' + esc(fmt.formatGrams(sumConsumed, opt)) + '</td>'
      + '<td class="cell-num">' + esc(fmt.formatGrams(sumHeld, opt)) + '</td>'
      + '<td class="cell-num">' + esc(fmt.formatTL(sumHeldCost, opt)) + '</td>'
      + '</tr></tfoot></table></div></div>';
  }
  html += '<p class="card-note">' + esc(t('dash.lotsNote')) + '</p>';
  html += '</section>';

  html += '</div>';
  return html;
}

export function bind(root, ctx) {
  // Dashboard is read-only: no inputs, no actions, no listeners needed.
  if (!root) return;
}

function signed(value) {
  return value > 0 ? 'value-pos' : 'value-neg';
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}