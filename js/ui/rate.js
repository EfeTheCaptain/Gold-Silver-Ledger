/**
 * js/ui/rate.js — the rate box: active rate, provenance, age and staleness.
 *
 * IMPORTANT: importable under Node. No DOM access at module scope (only inside
 * render/bind) and no browser globals at module scope. `rateStatus` is pure and
 * shared with js/state/app-state.js.
 *
 * The user's own rate is the active rate. A market reference is a separate,
 * labelled, attributed number and never feeds any figure.
 */

export const STALE_AGE_MS = 24 * 60 * 60 * 1000; // 24 h
export const STALE_DRIFT = 0.10;                 // 10 %

/**
 * rateStatus(rate, marketResult, now) -> { stale, ageMs, driftRatio, reasons }
 *
 * stale is true when there is no usable rate, when the rate is older than
 * STALE_AGE_MS, or when it differs from the market reference by more than
 * STALE_DRIFT. Reasons are i18n keys (or stable reason keys) for presentation.
 */
export function rateStatus(rate, marketResult, now) {
  const tNow = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const rateValue = rate && Number.isFinite(Number(rate.value)) && Number(rate.value) > 0
    ? Number(rate.value)
    : null;
  const at = rate && typeof rate.at === 'string' ? rate.at : null;
  const atMs = at ? Date.parse(at) : NaN;
  const ageMs = Number.isFinite(atMs) ? tNow - atMs : null;

  const ref = marketResult && marketResult.value != null ? Number(marketResult.value) : null;
  const refUsable = ref != null && Number.isFinite(ref) && ref > 0;

  let driftRatio = null;
  if (rateValue != null && refUsable) {
    driftRatio = Math.abs(rateValue - ref) / ref;
  }

  const reasons = [];
  let stale = false;

  if (rateValue == null) {
    stale = true;
    reasons.push('rate.stale.reason.none');
  } else if (ageMs == null) {
    stale = true;
    reasons.push('rate.stale.reason.ageUnknown');
  } else if (ageMs > STALE_AGE_MS) {
    stale = true;
    reasons.push('rate.stale.reason.age');
  }

  if (rateValue != null && refUsable && driftRatio != null && driftRatio > STALE_DRIFT) {
    stale = true;
    reasons.push('rate.stale.reason.drift');
  }

  return {
    stale,
    ageMs,
    driftRatio,
    reasons,
  };
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Attribution may be a plain string ('Data: Turkpidya') or an object
// ({ text, url }). These two helpers normalise either shape for display.
function attrText(a) {
  if (typeof a === 'string') return a;
  if (a && typeof a === 'object') return String(a.text == null ? '' : a.text);
  return '';
}

function attrUrl(a) {
  if (a && typeof a === 'object' && typeof a.url === 'string' && a.url) return a.url;
  return null;
}

function attrMarkup(a) {
  const text = attrText(a);
  if (!text) return '';
  const url = attrUrl(a);
  if (!url) return esc(text);
  return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(text) + '</a>';
}

function formatRate(value, lang, plainDecimal, fmtNs) { if (value == null || !Number.isFinite(Number(value))) return '—';
  const opts = { lang, plainDecimal: plainDecimal === true };
  try {
    if (fmtNs && typeof fmtNs.formatRate === 'function') return fmtNs.formatRate(Number(value), opts);
    return String(value);
  } catch {
    return String(value);
  }
}

// `fmt` is injected per-render through ctx; cached per render call to keep the
// module free of imports that might pull DOM code.
let fmtFallback = null;
function setFmt(fn) {
  fmtFallback = fn;
}

export function render(ctx) {
  const { state, lang, t } = ctx;
  setFmt((value, opts) => {
    try {
      const fmtNs = ctx.fmt || null;
      if (fmtNs && typeof fmtNs.formatRate === 'function') return fmtNs.formatRate(value, opts || { lang });
      return String(value);
    } catch {
      return String(value);
    }
  });
  const fmt = ctx.fmt || { formatRate: (v) => String(v), formatAge: (v) => (v == null ? '' : String(v)), formatDateTime: () => '' };

  const rate = state.rate || { value: null, provenance: 'none', at: null, sourceId: null };
  const status = state.rateStatus || { stale: true, ageMs: null, driftRatio: null, reasons: [] };
  const market = state.market || { loading: false, result: null };
  const result = market.result || null;
  const value = rate.value == null ? null : Number(rate.value);
  const stale = status.stale === true;
  const reasons = Array.isArray(status.reasons) ? status.reasons : [];
  const ageLabel = fmt.formatAge(status.ageMs, lang) || t('rate.ageUnknown');

  const provenanceLabel = rate.provenance === 'typed'
    ? t('rate.provenance.typed')
    : rate.provenance === 'fetched'
      ? t('rate.provenance.fetched')
      : t('rate.provenance.none');

  const hasReference = result != null && result.value != null;
  const canUseReference = hasReference && stale;

  const parts = [];
  parts.push('<div class="rate-box" data-rate-box>');

  if (stale) {
    parts.push('<div class="stale-banner" role="alert">');
    parts.push('<span class="pill pill-warn">' + esc(t(value == null ? 'rate.stale.title.none' : 'rate.stale.title')) + '</span>');
    parts.push('<ul class="stale-reasons">');
    for (const reason of reasons) {
      const key = typeof reason === 'string' && reason.startsWith('rate.stale.reason.')
        ? reason
        : null;
      const text = key ? t(key) : String(reason);
      if (text && text !== reason) parts.push('<li>' + esc(text) + '</li>');
    }
    parts.push('</ul>');
    if (canUseReference) {
      parts.push('<button type="button" class="btn btn-primary" data-action="use-reference">'
        + esc(t('rate.stale.useReference')) + '</button>');
    }
    parts.push('</div>');
  }

  parts.push('<div class="rate-field">');
  parts.push('<label class="field-label" for="rate-input">' + esc(t('rate.yourRate')) + '</label>');
  parts.push('<input id="rate-input" class="rate-input" type="number" inputmode="decimal" step="any" min="0"'
    + ' value="' + (value == null ? '' : String(value)) + '"'
    + ' placeholder="' + esc(t('rate.yourRate')) + '" autocomplete="off">');
  parts.push('<span class="rate-meta" id="rate-provenance">' + esc(provenanceLabel) + ' · ' + esc(ageLabel) + '</span>');
  parts.push('</div>');

  parts.push('<div class="rate-actions">');
  parts.push('<button type="button" class="btn btn-ghost" data-action="refresh-rate"' + (market.loading ? ' disabled' : '') + '>'
    + esc(t('rate.refresh')) + '</button>');
  if (market.loading) parts.push('<span class="pill">' + esc(t('rate.loading')) + '</span>');
  parts.push('</div>');

  // Market reference block: separate, labelled, attributed; never a figure input.
  parts.push('<div class="rate-ref" data-rate-ref>');
  parts.push('<h3 class="card-title">' + esc(t('rate.reference')) + '</h3>');
  if (market.loading && !result) {
    parts.push('<p class="hint">' + esc(t('rate.loading')) + '</p>');
  } else if (!result || result.status === 'unavailable' || (result.value == null && result.status !== 'disagree')) {
    parts.push('<p class="hint">' + esc(t('rate.unavailable')) + '</p>');
  } else {
    const candidates = Array.isArray(result.candidates) ? result.candidates : [];
    const chosen = candidates.find((c) => c.sourceId === (rate.provenance === 'fetched' && rate.sourceId ? rate.sourceId : null))
      || candidates[0]
      || null;

    if (result.status !== 'disagree' && chosen) {
      parts.push('<p class="rate-meta">' + esc(t('rate.value', {
        value: formatRate(chosen.value, lang, state.plainDecimal, fmt),
      })) + '</p>');
      parts.push('<p class="rate-meta">' + esc(fmt.formatDateTime(chosen.updatedAt, lang) || t('rate.updated')) + '</p>');
      parts.push('<p class="rate-meta">' + attrMarkup(chosen.attribution) + '</p>');
      if (chosen.delayMinutes != null && Number.isFinite(Number(chosen.delayMinutes))) {
        parts.push('<p class="rate-meta">' + esc(t('rate.delayMinutes', {
          minutes: String(Number(chosen.delayMinutes)),
        })) + '</p>');
      }
      if (chosen.staleFlag === true) {
        parts.push('<p class="pill pill-warn">' + esc(t('rate.sourceStaleFlag')) + '</p>');
      }
    }

    const cc = result.crossCheck || { status: 'none', spreadPct: null };
    const ccKey = cc.status === 'agree'
      ? 'rate.crosscheck.agree'
      : cc.status === 'disagree'
        ? 'rate.crosscheck.disagree'
        : cc.status === 'single'
          ? 'rate.crosscheck.single'
          : null;
    if (ccKey) parts.push('<p class="rate-meta">' + esc(t(ccKey)) + '</p>');

    if (cc.status === 'disagree') {
      parts.push('<p class="hint">' + esc(t('rate.fallback.note')) + '</p>');
      parts.push('<div class="card-grid">');
      for (const cand of candidates) {
        parts.push('<div class="card">');
        parts.push('<p class="card-title">' + esc(cand.label || cand.sourceId || '') + '</p>');
        parts.push('<p class="card-value">' + esc(formatRate(cand.value, lang, state.plainDecimal, fmt)) + '</p>');
        parts.push('<p class="card-note">' + esc(fmt.formatDateTime(cand.updatedAt, lang) || t('rate.updated')) + '</p>');
        parts.push('<p class="rate-meta">' + attrMarkup(cand.attribution) + '</p>');
        if (cand.delayMinutes != null && Number.isFinite(Number(cand.delayMinutes))) {
          parts.push('<p class="rate-meta">' + esc(t('rate.delayMinutes', {
            minutes: String(Number(cand.delayMinutes)),
          })) + '</p>');
        }
        if (cand.staleFlag === true) {
          parts.push('<p class="pill pill-warn">' + esc(t('rate.sourceStaleFlag')) + '</p>');
        }
        parts.push('<button type="button" class="btn btn-primary"'
          + ' data-action="use-this-rate" data-rate="' + String(cand.value) + '"'
          + ' data-source="' + esc(String(cand.sourceId || '')) + '">'
          + esc(t('rate.useThis')) + '</button>');
        parts.push('</div>');
      }
      parts.push('</div>');
    }
  }
  parts.push('</div>');

  parts.push('</div>');
  return parts.join('');
}

/**
 * bind(root, ctx) — attach listeners to the rate box. No typing: no action is
 * called from an `input` event, and typing never writes state.
 */
export function bind(root, ctx) {
  if (!root) return;
  const { actions } = ctx;

  root.addEventListener('change', (event) => {
    const target = event && event.target;
    if (!target || target.id !== 'rate-input') return;
    const raw = typeof target.value === 'string' ? target.value : String(target.value == null ? '' : target.value);
    const normalized = raw.trim().replace(',', '.');
    if (normalized === '') {
      try { actions.setRate(null, 'none'); } catch { /* ignore */ }
      return;
    }
    const n = Number(normalized);
    if (!Number.isFinite(n) || n <= 0) return;
    try { actions.setRate(n, 'typed'); } catch { /* ignore */ }
  });

  root.addEventListener('click', (event) => {
    const target = event && event.target;
    if (!target || typeof target.closest !== 'function') return;
    const btn = target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    if (action === 'use-reference') {
      try { actions.useReferenceRate(); } catch { /* footer shows errors */ }
      return;
    }
    if (action === 'refresh-rate') {
      try { actions.refreshMarket(true); } catch { /* ignore */ }
      return;
    }
    if (action === 'use-this-rate') {
      const value = Number(btn.getAttribute('data-rate'));
      const sourceId = btn.getAttribute('data-source');
      if (Number.isFinite(value) && value > 0) {
        try { actions.setRate(value, 'fetched', sourceId); } catch { /* ignore */ }
      }
    }
  });
}