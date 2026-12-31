/**
 * js/ui/data-view.js — Data screen: import / export / about (SPEC §11.3).
 *
 * The module exposes exactly render(ctx) and bind(root, ctx). It re-renders its
 * own container by calling `ctx.renderScreen(root, ctx)` when main.js provides
 * one; otherwise it relies on the state-change re-render done by main.js.
 */

import { fetchFolderSheet } from '../import/folder-sheet.js';

export function render(ctx) {
  const { state, t } = ctx;
  const pending = state.pendingImport || null;

  let html = '<section class="card" data-screen="data">';
  html += '<h2 class="card-title">' + esc(t('data.title')) + '</h2>';
  html += '<p class="hint">' + esc(t('data.hint')) + '</p>';
  const activeMetal = (state.metal === 'gold') ? 'gold' : 'silver';
  html += '<p class="hint" data-active-metal>' + esc(t('data.activeMetal', { metal: t('metal.' + activeMetal) })) + '</p>';

  html += '<div class="form-row">';
  html += '<label class="field">';
  html += '<span class="field-label">' + esc(t('data.import')) + '</span>';
  const accept = activeMetal === 'gold' ? '.json' : '.xlsx,.xls,.csv,.json';
  html += '<input type="file" accept="' + accept + '" data-action="import-file">';
  html += '</label>';
  html += '</div>';

  if (activeMetal !== 'gold' && typeof location !== 'undefined' && /^https?:$/.test(location.protocol)) {
    html += '<div class="form-row">';
    html += '<button type="button" class="btn" data-action="import-folder-sheet">' + esc(t('data.fromFolder')) + '</button>';
    html += '</div>';
  }

  if (pending) {
    const summary = pending.summary || {};
    html += '<div class="prev-box" data-import-confirm role="status" aria-live="polite">';
    html += '<h4 class="card-title">' + esc(t('data.importConfirm')) + '</h4>';
    html += '<p class="card-note">' + esc(t('data.imported', {
      added: String(summary.added || 0),
      changed: String(summary.changed || 0),
      removed: String(summary.removed || 0),
      total: String(summary.total || 0),
    })) + '</p>';
    html += '<div class="form-row">';
    html += '<button type="button" class="btn btn-primary" data-action="confirm-import">'
      + esc(t('data.importApply')) + '</button>';
    html += '<button type="button" class="btn btn-ghost" data-action="cancel-import">'
      + esc(t('common.cancel')) + '</button>';
    html += '</div>';
    html += '</div>';
  }

  html += '<div class="form-row">';
  html += '<button type="button" class="btn" data-action="export-xlsx">' + esc(t('data.exportXlsx')) + '</button>';
  html += '<button type="button" class="btn" data-action="export-csv">' + esc(t('data.exportCsv')) + '</button>';
  html += '<button type="button" class="btn" data-action="export-json">' + esc(t('data.exportJson')) + '</button>';
  html += '</div>';

  html += '<div class="card">';
  html += '<h4 class="card-title">' + esc(t('data.about')) + '</h4>';
  html += '<p class="card-note">' + esc(t('data.aboutText')) + '</p>';
  html += '<p class="card-note">' + esc(t('data.licenseNote')) + '</p>';
  html += '</div>';

  html += '</section>';

  // Status line inside the root (root-scoped updates).
  html += '<p class="status-line" aria-live="polite"></p>';
  return html;
}

export function bind(root, ctx) {
  if (!root) return;
  const { actions, t } = ctx;
  const renderScreen = typeof ctx.renderScreen === 'function' ? ctx.renderScreen : null;

  function rerender() {
    if (!renderScreen) return;
    try { renderScreen(root, ctx); } catch { /* footer shows errors */ }
  }

  // --- file input -------------------------------------------------------
  const fileInput = root.querySelector('[data-action="import-file"]');
  if (fileInput) {
    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try { actions.importFile(file); } catch { /* ignore */ }
      fileInput.value = '';
    });
  }

  // --- clicks -----------------------------------------------------------
  root.addEventListener('click', (event) => {
    const target = event && event.target;
    if (!target || typeof target.closest !== 'function') return;
    const btn = target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');

    if (action === 'import-folder-sheet') {
      (async () => {
        const tr = (typeof t === 'function') ? t : null;
        const noneMsg = tr ? tr('data.folderNone') : 'No XLSX file found in the app folder';
        try {
          const found = await fetchFolderSheet();
          const statusLine = root.querySelector('.status-line');
          if (!found) {
            if (statusLine) statusLine.textContent = noneMsg;
            return;
          }
          if (found.error) {
            const staleMsg = tr ? tr('data.folderRestart') : 'The folder server is out of date; close its window and start the app again.';
            if (statusLine) statusLine.textContent = staleMsg;
            return;
          }
          actions.importFile(found.file);
        } catch {
          const statusLine = root.querySelector('.status-line');
          if (statusLine) statusLine.textContent = noneMsg;
        }
      })();
      return;
    }

    if (action === 'confirm-import') {
      try { actions.confirmImport(); } catch { /* ignore */ }
      return;
    }

    if (action === 'cancel-import') {
      try { actions.cancelImport(); } catch { /* ignore */ }
      return;
    }

    if (action === 'export-xlsx' || action === 'export-csv' || action === 'export-json') {
      if (action === 'export-xlsx') try { actions.exportXlsx(); } catch { /* ignore */ }
      else if (action === 'export-csv') try { actions.exportCsv(); } catch { /* ignore */ }
      else try { actions.exportJson(); } catch { /* ignore */ }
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
