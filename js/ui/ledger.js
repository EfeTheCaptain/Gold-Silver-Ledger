/**
 * js/ui/ledger.js — ledger screen (C6). Typing writes only to ctx.drafts.ledger;
 * no action is called from an `input` event.
 *
 * The module exposes exactly render(ctx) and bind(root, ctx). It re-renders its
 * own container by calling `ctx.renderScreen(root, ctx)` when main.js provides
 * one; otherwise it relies on the state-change re-render done by main.js.
 */

export function render(ctx) {
  const { state, lang, t, fmt, drafts } = ctx;
  const plain = state.plainDecimal === true;
  const opt = { lang, plainDecimal: plain };
  const rows = Array.isArray(state.rows) ? state.rows : [];
  const editingId = drafts && drafts.ledger ? drafts.ledger.editingId : null;
  const editing = drafts && drafts.ledger && drafts.ledger.edit ? drafts.ledger.edit : null;
  const add = drafts && drafts.ledger && drafts.ledger.add ? drafts.ledger.add
    : { date: '', kind: 'buy', grams: '', rate: '' };

  let html = '<section class="card" data-screen="ledger">';
  html += '<h2 class="card-title">' + esc(t('ledger.title')) + '</h2>';

  // Summary strip (SPEC 11.4): figures totals when present, rows-only fallback.
  const figures = state.figures;
  const totals = (figures && figures.totals) || null;
  const buyCount = rows.filter((r) => r && r.kind === 'buy').length;
  const sellCount = rows.filter((r) => r && r.kind === 'sell').length;
  let buyGrams = 0;
  let sellGrams = 0;
  let buyTl = 0;
  let sellTl = 0;
  for (const r of rows) {
    const g = Number(r.grams) || 0;
    const rt = Number(r.rate) || 0;
    if (r.kind === 'buy') {
      buyGrams += g;
      buyTl -= g * rt;
    } else {
      sellGrams += g;
      sellTl += g * rt;
    }
  }
  let heldGrams = buyGrams - sellGrams;
  let heldCost = buyTl;
  if (totals) {
    if (Number.isFinite(Number(totals.gramsBought))) buyGrams = totals.gramsBought;
    if (Number.isFinite(Number(totals.gramsSold))) sellGrams = totals.gramsSold;
    if (Number.isFinite(Number(totals.totalCost))) buyTl = -Number(totals.totalCost);
    if (Number.isFinite(Number(totals.totalRevenue))) sellTl = totals.totalRevenue;
    if (Number.isFinite(Number(totals.gramsHeld))) heldGrams = totals.gramsHeld;
  }
  if (figures && Number.isFinite(Number(figures.heldCost))) heldCost = -Number(figures.heldCost);

  if (rows.length === 0) {
    html += '<p class="empty">' + esc(t('ledger.empty')) + '</p>';
    html += '<p class="card-note">' + esc(t((state.metal === 'gold') ? 'gold.emptyHint' : 'ledger.emptyHint')) + '</p>';
  } else {
    html += '<div class="ledger-summary">';
    html += '<div class="stat-tile ledger-summary-item stat-tile--buy" data-tile="buy">';
    html += '<div class="stat-tile-head"><span class="stat-tile-label">' + esc(t('ledger.tile.buy')) + '</span>'
      + tip('tip-tile-buy', t('ledger.tile.buy'), t('ledger.tlNote')) + '</div>';
    html += '<div class="stat-tile-value">' + esc(fmt.formatGrams(buyGrams, opt)) + '</div>';
    html += '<div class="stat-tile-sub value-neg">' + esc(fmt.formatSignedTL(buyTl, opt)) + '</div>';
    html += '<p class="card-note">' + esc(t('ledger.summary.buy', {
      count: String(buyCount),
      grams: fmt.formatGrams(buyGrams, opt),
      tl: fmt.formatSignedTL(buyTl, opt),
    })) + '</p>';
    html += '</div>';
    html += '<div class="stat-tile ledger-summary-item stat-tile--sell" data-tile="sell">';
    html += '<div class="stat-tile-head"><span class="stat-tile-label">' + esc(t('ledger.tile.sell')) + '</span>'
      + tip('tip-tile-sell', t('ledger.tile.sell'), t('ledger.tlNote')) + '</div>';
    html += '<div class="stat-tile-value">' + esc(fmt.formatGrams(sellGrams, opt)) + '</div>';
    html += '<div class="stat-tile-sub value-pos">' + esc(fmt.formatSignedTL(sellTl, opt)) + '</div>';
    html += '<p class="card-note">' + esc(t('ledger.summary.sell', {
      count: String(sellCount),
      grams: fmt.formatGrams(sellGrams, opt),
      tl: fmt.formatSignedTL(sellTl, opt),
    })) + '</p>';
    html += '</div>';
    html += '<div class="stat-tile ledger-summary-item stat-tile--held" data-tile="held">';
    html += '<div class="stat-tile-head"><span class="stat-tile-label">' + esc(t('ledger.tile.held')) + '</span>'
      + tip('tip-tile-held', t('ledger.tile.held'), t('tip.stat.held')) + '</div>';
    html += '<div class="stat-tile-value">' + esc(fmt.formatGrams(heldGrams, opt)) + '</div>';
    html += '<div class="stat-tile-sub">' + esc(fmt.formatSignedTL(heldCost, opt)) + '</div>';
    html += '<p class="card-note">' + esc(t('ledger.summary.held', {
      grams: fmt.formatGrams(heldGrams, opt),
      cost: fmt.formatSignedTL(heldCost, opt),
    })) + '</p>';
    html += '</div>';
    html += '</div>';
    html += '<div class="table-wrap"><table class="ledger-table">';
    html += '<thead><tr>'
      + '<th scope="col">' + esc(t('ledger.col.date')) + '</th>'
      + '<th scope="col">' + esc(t('ledger.col.kind')) + '</th>'
      + '<th scope="col" class="cell-num">' + esc(t('ledger.col.grams')) + '</th>'
      + '<th scope="col" class="cell-num">' + esc(t('ledger.col.rate')) + '</th>'
      + '<th scope="col" class="cell-num">' + esc(t('ledger.col.tl')) + '</th>'
      + '<th scope="col">' + esc('') + '</th>'
      + '</tr></thead><tbody>';

    for (const row of rows) {
      const tl = row.kind === 'buy'
        ? -Number(row.grams) * Number(row.rate)
        : Number(row.grams) * Number(row.rate);
      const kindLabel = row.kind === 'buy' ? t('ledger.kind.buy') : t('ledger.kind.sell');
      const kindChip = row.kind === 'buy'
        ? '<span class="kind-chip kind-chip--buy"><span aria-hidden="true">▲</span> ' + esc(kindLabel) + '</span>'
        : '<span class="kind-chip kind-chip--sell"><span aria-hidden="true">▼</span> ' + esc(kindLabel) + '</span>';
      const dateLabel = row.date ? esc(String(row.date)) : '—';

      html += '<tr data-row="' + esc(String(row.id)) + '">';
      html += '<td>' + dateLabel + '</td>';
      html += '<td>' + kindChip + '</td>';
      html += '<td class="cell-num">' + esc(fmt.formatGrams(Number(row.grams), opt)) + '</td>';
      html += '<td class="cell-num">' + esc(fmt.formatRate(Number(row.rate), opt)) + '</td>';
      html += '<td class="cell-num' + (tl >= 0 ? ' value-pos' : ' value-neg') + '">' + esc(fmt.formatSignedTL(tl, opt)) + '</td>';
      html += '<td class="row-actions">';
      html += '<button type="button" class="btn btn-sm" data-action="edit-row" data-id="'
        + esc(String(row.id)) + '" aria-label="' + esc(t('common.edit')) + '">' + esc(t('common.edit')) + '</button>';
      html += '<button type="button" class="btn btn-icon btn-sm" data-action="move-up" data-id="'
        + esc(String(row.id)) + '" aria-label="' + esc(t('ledger.moveUp')) + '">↑</button>';
      html += '<button type="button" class="btn btn-icon btn-sm" data-action="move-down" data-id="'
        + esc(String(row.id)) + '" aria-label="' + esc(t('ledger.moveDown')) + '">↓</button>';
      html += '<button type="button" class="btn btn-danger btn-sm" data-action="delete-row" data-id="'
        + esc(String(row.id)) + '" aria-label="' + esc(t('common.delete')) + '">'
        + esc(t('common.delete')) + '</button>';
      html += '</td>';
      html += '</tr>';
    }
    html += '</tbody></table></div>';

    html += '<p class="hint">' + esc(t('ledger.reorderNote')) + '</p>';
    html += '<p class="hint">' + esc(t('ledger.tlNote')) + '</p>';
  }

  // Add form (typing -> drafts only).
  html += '<form class="card" data-add-form novalidate>';
  html += '<h3 class="card-title">' + esc(t('ledger.addTitle')) + '</h3>';
  html += '<div class="form-row">';
  html += '<div class="field">';
  html += '<label class="field-label" for="ledger-kind">' + esc(t('ledger.col.kind')) + '</label>';
  html += '<select id="ledger-kind" class="row-input" data-draft="add.kind">';
  html += '<option value="buy"' + (add.kind === 'buy' ? ' selected' : '') + '>' + esc(t('ledger.kind.buy')) + '</option>';
  html += '<option value="sell"' + (add.kind === 'sell' ? ' selected' : '') + '>' + esc(t('ledger.kind.sell')) + '</option>';
  html += '</select>';
  html += '</div>';
  html += '<div class="field">';
  html += '<label class="field-label" for="ledger-grams">' + esc(t('ledger.col.grams')) + '</label>';
  html += '<input id="ledger-grams" class="row-input" type="number" inputmode="decimal" step="any" min="0"'
    + ' value="' + esc(String(add.grams || '')) + '" data-draft="add.grams">';
  html += '</div>';
  html += '<div class="field">';
  html += '<label class="field-label" for="ledger-rate">' + esc(t('ledger.col.rate')) + '</label>';
  html += '<input id="ledger-rate" class="row-input" type="number" inputmode="decimal" step="any" min="0"'
    + ' value="' + esc(String(add.rate || '')) + '" data-draft="add.rate">';
  html += '</div>';
  html += '<div class="field">';
  html += '<label class="field-label" for="ledger-date">' + esc(t('ledger.field.date')) + '</label>';
  html += '<input id="ledger-date" class="row-input" type="date"'
    + ' value="' + esc(String(add.date || '')) + '" data-draft="add.date">';
  html += '<span class="hint">' + esc(t('ledger.field.dateHint')) + '</span>';
  html += '</div>';
  html += '</div>';
  html += '<div class="form-row">';
  html += '<button type="submit" class="btn btn-primary">' + esc(t('common.add')) + '</button>';
  html += '</div>';
  html += '</form>';

  // Edit form (in place).
  if (editing && editingId != null) {
    html += '<form class="card" data-edit-form novalidate>';
    html += '<h3 class="card-title">' + esc(t('ledger.editTitle')) + '</h3>';
    html += '<div class="form-row">';
    html += '<div class="field">';
    html += '<label class="field-label" for="ledger-edit-kind">' + esc(t('ledger.col.kind')) + '</label>';
    html += '<select id="ledger-edit-kind" class="row-input" data-draft="edit.kind">';
    html += '<option value="buy"' + (editing.kind === 'buy' ? ' selected' : '') + '>' + esc(t('ledger.kind.buy')) + '</option>';
    html += '<option value="sell"' + (editing.kind === 'sell' ? ' selected' : '') + '>' + esc(t('ledger.kind.sell')) + '</option>';
    html += '</select>';
    html += '</div>';
    html += '<div class="field">';
    html += '<label class="field-label" for="ledger-edit-grams">' + esc(t('ledger.col.grams')) + '</label>';
    html += '<input id="ledger-edit-grams" class="row-input" type="number" inputmode="decimal" step="any" min="0"'
      + ' value="' + esc(String(editing.grams ?? '')) + '" data-draft="edit.grams">';
    html += '</div>';
    html += '<div class="field">';
    html += '<label class="field-label" for="ledger-edit-rate">' + esc(t('ledger.col.rate')) + '</label>';
    html += '<input id="ledger-edit-rate" class="row-input" type="number" inputmode="decimal" step="any" min="0"'
      + ' value="' + esc(String(editing.rate ?? '')) + '" data-draft="edit.rate">';
    html += '</div>';
    html += '<div class="field">';
    html += '<label class="field-label" for="ledger-edit-date">' + esc(t('ledger.field.date')) + '</label>';
    html += '<input id="ledger-edit-date" class="row-input" type="date"'
      + ' value="' + esc(String(editing.date ?? '')) + '" data-draft="edit.date">';
    html += '<span class="hint">' + esc(t('ledger.field.dateHint')) + '</span>';
    html += '</div>';
    html += '</div>';
    html += '<div class="form-row">';
    html += '<button type="submit" class="btn btn-primary">' + esc(t('common.save')) + '</button>';
    html += '<button type="button" class="btn btn-ghost" data-action="cancel-edit">'
      + esc(t('common.cancel')) + '</button>';
    html += '</div>';
    html += '</form>';
  }

  // Status line for the ledger (success / error), no error dialog.
  html += '<p class="status-line" aria-live="polite"></p>';

  html += '</section>';
  return html;
}

export function bind(root, ctx) {
  if (!root) return;
  const { actions, drafts, state, t } = ctx;
  const ledgerDrafts = drafts && drafts.ledger ? drafts.ledger : null;
  if (!ledgerDrafts) return;
  const renderScreen = typeof ctx.renderScreen === 'function' ? ctx.renderScreen : null;

  function rerender() {
    if (!renderScreen) return;
    try { renderScreen(root, ctx); } catch { /* footer shows errors */ }
  }

  // --- draft fields: typing writes only to drafts, never renders ------------
  function draftInputHandler(event) {
    const el = event && event.target;
    if (!el || typeof el.getAttribute !== 'function') return;
    const key = el.getAttribute('data-draft');
    if (typeof key !== 'string') return;
    const m = key.match(/^(add|edit)\.([A-Za-z0-9_-]+)$/);
    if (!m) return;
    const prefix = m[1];
    if (!ledgerDrafts[prefix]) {
      ledgerDrafts[prefix] = prefix === 'add'
        ? { date: '', kind: 'buy', grams: '', rate: '' }
        : {};
    }
    ledgerDrafts[prefix][m[2]] = String(el.value);
  }
  root.addEventListener('input', draftInputHandler);
  root.addEventListener('change', draftInputHandler);

  // --- add form ---------------------------------------------------------
  const addForm = root.querySelector('[data-add-form]');
  if (addForm) {
    addForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const add = ledgerDrafts.add || (ledgerDrafts.add = { date: '', kind: 'buy', grams: '', rate: '' });
      const row = {
        kind: add.kind === 'sell' ? 'sell' : 'buy',
        grams: Number(String(add.grams ?? '').replace(',', '.')),
        rate: Number(String(add.rate ?? '').replace(',', '.')),
        date: add.date || undefined,
      };
      let ok = false;
      if (Number.isFinite(row.grams) && Number.isFinite(row.rate)) {
        try { ok = !!actions.addRow(row); } catch { /* state.error shows in footer */ }
      }
      if (ok) {
        add.grams = '';
        add.rate = '';
        add.date = '';
      }
      rerender();
    });
  }

  // --- edit form --------------------------------------------------------
  const editForm = root.querySelector('[data-edit-form]');
  if (editForm) {
    editForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const edit = ledgerDrafts.edit || (ledgerDrafts.edit = {});
      const row = {
        kind: edit.kind === 'sell' ? 'sell' : 'buy',
        grams: Number(String(edit.grams ?? '').replace(',', '.')),
        rate: Number(String(edit.rate ?? '').replace(',', '.')),
        date: edit.date || undefined,
      };
      let ok = false;
      if (Number.isFinite(row.grams) && Number.isFinite(row.rate)) {
        try { ok = !!actions.editRow(ledgerDrafts.editingId, row); } catch { /* ignore */ }
      }
      if (ok) {
        ledgerDrafts.editingId = null;
        ledgerDrafts.edit = null;
      }
      rerender();
    });
  }

  const cancelEdit = root.querySelector('[data-action="cancel-edit"]');
  if (cancelEdit) {
    cancelEdit.addEventListener('click', () => {
      ledgerDrafts.editingId = null;
      ledgerDrafts.edit = null;
      rerender();
    });
  }

  // --- row actions (edit / delete / reorder) -----------------------------
  root.addEventListener('click', (event) => {
    const target = event && event.target;
    if (!target || typeof target.closest !== 'function') return;
    const btn = target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const id = btn.getAttribute('data-id');

    if (action === 'edit-row') {
      const row = (state.rows || []).find((r) => String(r.id) === String(id));
      if (!row) return;
      ledgerDrafts.editingId = String(id);
      ledgerDrafts.edit = {
        kind: row.kind,
        grams: row.grams != null ? String(row.grams) : '',
        rate: row.rate != null ? String(row.rate) : '',
        date: row.date != null ? String(row.date) : '',
      };
      rerender();
      return;
    }

    if (action === 'delete-row') {
      if (id == null) return;
      try { actions.deleteRow(id); } catch { /* ignore */ }
      return;
    }

    if (action === 'move-up' || action === 'move-down') {
      const rows = Array.isArray(state.rows) ? state.rows : [];
      const index = rows.findIndex((r) => String(r.id) === String(id));
      if (index < 0) return;
      const nextIndex = action === 'move-up' ? index - 1 : index + 1;
      if (nextIndex < 0 || nextIndex >= rows.length) return;
      const ordered = rows.map((r) => String(r.id));
      const [moved] = ordered.splice(index, 1);
      ordered.splice(nextIndex, 0, moved);
      try { actions.reorderRows(ordered); } catch { /* ignore */ }
      return;
    }

  });
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function tip(id, label, text) {
  return '<span class="tip" tabindex="0" role="button"'
    + ' aria-label="' + esc(label) + '" aria-describedby="' + id + '">'
    + '<span class="tip-icon" aria-hidden="true">i</span>'
    + '<span class="tip-body" role="tooltip" id="' + id + '">' + esc(text) + '</span>'
    + '</span>';
}