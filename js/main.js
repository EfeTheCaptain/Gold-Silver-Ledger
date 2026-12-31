/* main.js — Gold-Silver Ledger bootstrap & wiring.
 *
 * Owns the five containers: #app-title, #app-nav, #rate-box, #screen,
 * #app-footer. #rate-box and #screen are re-rendered on state change via the
 * screen modules' render/bind; title/nav/footer are rebuilt on every change.
 * Typing never touches state (it writes to `drafts` only), so typing never
 * triggers a re-render and focus is preserved. While an input inside
 * #screen or #rate-box is focused/typing, those two containers are not
 * re-rendered (to keep the caret/focus), matching the seam contract.
 */

import { createAppState } from './state/app-state.js';
import { autoImportFolderSheet } from './import/folder-sheet.js';
import * as rate from './ui/rate.js';
import * as rangeView from './ui/range-view.js';
import * as dashboard from './ui/dashboard.js';
import * as ledger from './ui/ledger.js';
import * as dataView from './ui/data-view.js';
import * as fmt from './ui/format.js';
import { createI18n } from './ui/i18n.js';
import { TEXT_SIZES, readTextSize, writeTextSize, applyTextSize } from './ui/settings.js';

const SCREENS = { range: rangeView, dashboard: dashboard, ledger: ledger, data: dataView };

const app = createAppState();
const i18n = createI18n(app.getState().lang || 'tr');

const drafts = {
  range: { sliderRate: null },
  ledger: {
    add: { date: '', kind: 'buy', grams: '', rate: '' },
    editingId: null,
    edit: null,
  },
};

function t(key, vars) {
  return i18n.t(key, vars);
}

function i18nApi() {
  return {
    lang: () => i18n.lang(),
    setLang: (l) => {
      i18n.setLang(l);
      // Must persist: the app-state owns lang pref.
      try { app.setLang(l); } catch { /* ignore */ }
    },
    t: (key, vars) => i18n.t(key, vars),
  };
}

function buildCtx(snapshot) {
  return {
    state: snapshot,
    lang: snapshot.lang,
    t,
    fmt,
    actions: app,
    drafts,
    i18n: i18nApi(),
    renderScreen: () => { renderApp(); },
  };
}

function isEditingContainer() {
  const active = document.activeElement;
  if (!active || !active.tagName) return false;
  const tag = active.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return false;
  const screenRoot = document.getElementById('screen');
  const rateRoot = document.getElementById('rate-box');
  return !!(
    (screenRoot && screenRoot.contains(active)) ||
    (rateRoot && rateRoot.contains(active))
  );
}

function translatedStatus(value) {
  if (typeof value !== 'string' || !/^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9]+)+$/.test(value)) return value;
  let out;
  try { out = t(value); } catch { return value; }
  if (typeof out !== 'string' || /^!.+!$/.test(out)) return value;
  return out;
}

function loadingPlaceholder() {
  return '<p class="empty" aria-live="polite">…</p>';
}

function renderApp() {
  const snapshot = app.getState();
  const lang = snapshot.lang;
  if (i18n.lang() !== lang) i18n.setLang(lang);

  const ctx = buildCtx(snapshot);

  // #app-title
  const title = document.getElementById('app-title');
  if (title) title.textContent = t('app.title');

  // #app-metal (build once if missing; sync in place)
  const metalList = ensureMetalTabs();
  if (metalList) syncMetalTabs(metalList);

  // #app-nav
  buildSettings();
  updateSettingsText();
  renderNav(snapshot);

  // #rate-box (skip while typing inside it)
  let rateRoot = document.getElementById('rate-box');
  if (rateRoot && !isEditingContainer()) {
    // Replace with an empty fresh clone so old listeners die with the old node.
    const freshRate = rateRoot.cloneNode(false);
    rateRoot.replaceWith(freshRate);
    rateRoot = freshRate;
    try {
      rateRoot.innerHTML = rate.render(ctx);
      rate.bind(rateRoot, ctx);
    } catch {
      rateRoot.innerHTML = loadingPlaceholder();
    }
  }

  // #screen (skip while typing inside it)
  let screenRoot = document.getElementById('screen');
  if (screenRoot && !isEditingContainer()) {
    // Replace with an empty fresh clone so old listeners die with the old node.
    const freshScreen = screenRoot.cloneNode(false);
    screenRoot.replaceWith(freshScreen);
    screenRoot = freshScreen;
    if (!snapshot.ready) {
      screenRoot.innerHTML = loadingPlaceholder();
    } else {
      try {
        const mod = SCREENS[snapshot.screen] || rangeView;
        screenRoot.innerHTML = mod.render(ctx);
        mod.bind(screenRoot, ctx);
      } catch {
        screenRoot.innerHTML = loadingPlaceholder();
      }
    }
  }

  // #app-footer
  renderFooter(snapshot);
}

// --- settings popover (Text Size) ---------------------------------------------

let settingsOpen = false;

function closeSettings() {
  const pop = document.getElementById('settings-pop');
  const btn = document.getElementById('settings-toggle');
  const hadFocus = !!(pop && document.activeElement && pop.contains(document.activeElement));
  settingsOpen = false;
  if (pop) pop.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
  if (hadFocus && btn && typeof btn.focus === 'function') btn.focus();
}

function setSettingsOpen(open) {
  settingsOpen = !!open;
  const pop = document.getElementById('settings-pop');
  const btn = document.getElementById('settings-toggle');
  if (pop) pop.hidden = !settingsOpen;
  if (btn) btn.setAttribute('aria-expanded', String(settingsOpen));
}

function currentTextSize() {
  return readTextSize(storageOrNull());
}

function buildSettings() {
  const header = document.getElementById('app-header');
  if (!header || document.getElementById('settings-toggle')) return;
  const wrap = document.createElement('div');
  wrap.className = 'settings-wrap';

  const btn = document.createElement('button');
  btn.id = 'settings-toggle';
  btn.type = 'button';
  btn.dataset.action = 'settings-toggle';
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'settings-pop');
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"'
    + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<circle cx="12" cy="12" r="3"></circle>'
    + '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06'
    + 'a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09'
    + 'a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06'
    + 'a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09'
    + 'a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06'
    + 'a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09'
    + 'a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06'
    + 'a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09'
    + 'a1.65 1.65 0 0 0-1.51 1z"></path></svg>';
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setSettingsOpen(!settingsOpen);
  });

  const pop = document.createElement('div');
  pop.id = 'settings-pop';
  pop.setAttribute('role', 'dialog');
  pop.hidden = true;

  const title = document.createElement('p');
  title.className = 'settings-title';
  title.id = 'settings-pop-title';
  pop.setAttribute('aria-labelledby', 'settings-pop-title');
  pop.appendChild(title);

  const sizes = document.createElement('div');
  sizes.className = 'settings-sizes';
  for (const size of TEXT_SIZES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.textSize = size;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      const ok = writeTextSize(storageOrNull(), size);
      applyTextSize(document, ok ? size : 'medium');
      updateSettingsText();
    });
    sizes.appendChild(b);
  }
  pop.appendChild(sizes);

  const note = document.createElement('p');
  note.className = 'settings-note';
  pop.appendChild(note);

  // Per-metal market reference source and optional custom API URL.
  const sources = document.createElement('div');
  sources.className = 'settings-sources';
  for (const metal of ['silver', 'gold']) {
    const block = document.createElement('div');
    block.className = 'settings-source';
    block.dataset.sourceMetal = metal;

    const head = document.createElement('p');
    head.className = 'settings-source-title';
    head.dataset.sourceTitle = metal;
    block.appendChild(head);

    const sel = document.createElement('select');
    sel.className = 'settings-source-select';
    sel.dataset.sourceSelect = metal;
    sel.setAttribute('aria-label', t('metal.' + metal) + ' ' + t('settings.marketSource'));
    for (const id of ['', 'currency-api-tr', 'jsdelivr', 'turkpidya', 'composite', 'custom']) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = id === '' ? t('settings.source.auto') : id;
      sel.appendChild(opt);
    }
    sel.addEventListener('change', () => {
      try { app.setMetalSource(metal, sel.value); } catch { /* ignore */ }
      try { app.refreshMarket(true); } catch { /* ignore */ }
    });
    block.appendChild(sel);

    const input = document.createElement('input');
    input.type = 'url';
    input.className = 'settings-source-api';
    input.dataset.sourceApi = metal;
    input.placeholder = t('settings.apiOptional');
    input.setAttribute('aria-label', t('metal.' + metal) + ' ' + t('settings.apiOptional'));
    input.addEventListener('change', () => {
      const v = String(input.value || '').trim();
      if (v !== '' && !/^https?:\/\//i.test(v)) {
        input.setAttribute('aria-invalid', 'true');
        return;
      }
      input.removeAttribute('aria-invalid');
      try { app.setMetalApi(metal, v); } catch { /* ignore */ }
      try { app.refreshMarket(true); } catch { /* ignore */ }
    });
    block.appendChild(input);

    const hint = document.createElement('p');
    hint.className = 'settings-source-note';
    hint.dataset.sourceNote = metal;
    hint.textContent = t('settings.sourceNote');
    block.appendChild(hint);

    sources.appendChild(block);
  }
  pop.appendChild(sources);

  btn.setAttribute('aria-describedby', 'tip-settings-gear');
  const gearTip = document.createElement('span');
  gearTip.className = 'tip tip--end';
  gearTip.innerHTML = '<span class="tip-icon" aria-hidden="true">i</span>'
    + '<span class="tip-body" role="tooltip" id="tip-settings-gear"></span>';
  btn.appendChild(gearTip);

  wrap.appendChild(btn);
  wrap.appendChild(pop);
  header.appendChild(wrap);

  document.addEventListener('keydown', (ev) => {
    if (ev && ev.key === 'Escape' && settingsOpen) closeSettings();
  });
  document.addEventListener('click', (ev) => {
    if (!settingsOpen) return;
    const t = ev && ev.target;
    if (t && typeof t.closest === 'function' && t.closest('.settings-wrap')) return;
    closeSettings();
  });
}

// Local visible text inside a button: the button's own label text node, kept separate from the
// .tip span child so rebuilds do not wipe the tip icon.
function setButtonLabel(btn, text) {
  let node = null;
  for (const child of Array.from(btn.childNodes)) {
    if (child.nodeType === 3) { node = child; break; }
  }
  if (node) node.textContent = text;
  else btn.insertBefore(document.createTextNode(text), btn.firstChild);
}

function updateSettingsText() {
  const btn = document.getElementById('settings-toggle');
  const pop = document.getElementById('settings-pop');
  if (!btn || !pop) return;
  btn.setAttribute('aria-label', t('settings.open'));
  btn.setAttribute('title', t('settings.open'));
  const gearBody = pop.ownerDocument.getElementById('tip-settings-gear');
  if (gearBody) gearBody.textContent = t('settings.textSizeTip');

  const title = pop.querySelector('.settings-title');
  if (title) title.textContent = t('settings.textSize');
  const note = pop.querySelector('.settings-note');
  if (note) note.textContent = t('settings.textSizeTip');

  const current = currentTextSize();
  for (const b of Array.from(pop.querySelectorAll('button[data-text-size]'))) {
    const size = b.dataset.textSize;
    const label = t('settings.size.' + size);
    setButtonLabel(b, label + ' ');
    let tipSpan = b.querySelector('.tip');
    if (!tipSpan) {
      tipSpan = document.createElement('span');
      tipSpan.className = 'tip tip--end';
      tipSpan.innerHTML = '<span class="tip-icon" aria-hidden="true">i</span>'
        + '<span class="tip-body" role="tooltip" id="tip-settings-size-' + size + '"></span>';
      b.appendChild(tipSpan);
    }
    b.setAttribute('aria-describedby', 'tip-settings-size-' + size);
    const body = tipSpan.querySelector('.tip-body');
    if (body) body.textContent = t('tip.settings.size');
    b.setAttribute('aria-pressed', String(size === current));
  }

  // Source / API rows: labels and current values from state.
  let snapSources = null;
  try {
    const s = app.getState();
    snapSources = s && s.sources ? s.sources : null;
  } catch { /* ignore */ }
  for (const metal of ['silver', 'gold']) {
    const title = pop.querySelector('[data-source-title="' + metal + '"]');
    if (title) title.textContent = t('metal.' + metal) + ' · ' + t('settings.marketSource');
    const sel = pop.querySelector('[data-source-select="' + metal + '"]');
    if (sel) {
      const cur = snapSources && snapSources[metal] ? snapSources[metal].source : '';
      if (document.activeElement !== sel) sel.value = cur || '';
    }
    const input = pop.querySelector('[data-source-api="' + metal + '"]');
    if (input) {
      const curApi = snapSources && snapSources[metal] ? snapSources[metal].api : '';
      if (document.activeElement !== input) input.value = curApi || '';
      input.placeholder = t('settings.apiOptional');
    }
    const note = pop.querySelector('[data-source-note="' + metal + '"]');
    if (note) note.textContent = t('settings.sourceNote');
  }
}

function renderNav(snapshot) {
  const nav = document.getElementById('app-nav');
  if (!nav) return;
  nav.innerHTML = '';

  const items = [
    { key: 'range', labelKey: 'nav.range' },
    { key: 'dashboard', labelKey: 'nav.dashboard' },
    { key: 'ledger', labelKey: 'nav.ledger' },
    { key: 'data', labelKey: 'nav.data' },
  ];

  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.nav = item.key;
    const isActive = item.key === snapshot.screen;
    btn.className = 'nav-btn' + (isActive ? ' active' : '');
    btn.textContent = t(item.labelKey);
    btn.setAttribute('aria-pressed', String(isActive));
    btn.addEventListener('click', () => {
      try { app.setScreen(item.key); } catch { /* ignore */ }
    });
    nav.appendChild(btn);
  }
}

// --- header metal tabs (round 5) ---------------------------------------------

function currentMetal() {
  try {
    const s = app.getState();
    return (s && s.metal === 'gold') ? 'gold' : 'silver';
  } catch { return 'silver'; }
}

function metalTabListHtml() {
  return '<div id="app-metal" role="tablist" aria-label="' + t('metal.label') + '">'
    + '<button type="button" role="tab" class="metal-tab" data-metal="silver" aria-selected="false" tabindex="-1" title="' + t('metal.switchTip') + '">' + t('metal.silver') + '</button>'
    + '<button type="button" role="tab" class="metal-tab" data-metal="gold" aria-selected="false" tabindex="-1" title="' + t('metal.switchTip') + '">' + t('metal.gold') + '</button>'
    + '</div>';
}

function ensureMetalTabs() {
  const header = document.getElementById('app-header');
  if (!header) return null;
  let list = document.getElementById('app-metal');
  if (list) return list;
  const wrap = document.createElement('div');
  wrap.innerHTML = metalTabListHtml();
  const first = wrap.firstElementChild;
  if (!first) return null;
  const title = document.getElementById('app-title');
  if (title) header.insertBefore(first, title.nextSibling);
  const tabList = document.getElementById('app-metal');
  if (!tabList) return null;
  tabList.addEventListener('keydown', (ev) => { handleMetalTabKeydown(ev, tabList); });
  for (const btn of Array.from(tabList.querySelectorAll('button[data-metal]'))) {
    btn.addEventListener('click', () => {
      try {
        if (btn.getAttribute('data-metal') !== currentMetal()) {
          const target = btn.getAttribute('data-metal');
          void (async () => {
            try {
              if (typeof app.setMetal === 'function') await app.setMetal(target);
            } catch { /* ignore */ }
            try {
              if (typeof app.refreshMarket === 'function') await app.refreshMarket();
            } catch { /* ignore */ }
          })();
        }
      } catch { /* ignore */ }
    });
  }
  return tabList;
}

function syncMetalTabs(list, metalOverride) {
  if (!list) return;
  let m;
  if (metalOverride === 'silver' || metalOverride === 'gold') m = metalOverride;
  else m = currentMetal();
  list.setAttribute('aria-label', t('metal.label'));
  const btns = Array.from(list.querySelectorAll('button[data-metal]'));
  for (const btn of btns) {
    const bm = btn.getAttribute('data-metal');
    const isActive = (bm === m);
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
    btn.setAttribute('tabindex', isActive ? '0' : '-1');
    setButtonLabel(btn, t('metal.' + bm));
  }
}

function activateMetalTab(btn) {
  if (!btn) return;
  const m = btn.getAttribute('data-metal');
  if (m !== 'silver' && m !== 'gold') return;
  const switching = (async () => {
    try {
      if (typeof app.setMetal === 'function') await app.setMetal(m);
    } catch { /* ignore */ }
    try {
      if (typeof app.refreshMarket === 'function') await app.refreshMarket();
    } catch { /* ignore */ }
  })();
  void switching;
  const list = document.getElementById('app-metal');
  if (list) syncMetalTabs(list, m);
}

function handleMetalTabKeydown(ev, list) {
  if (!ev || typeof ev.key !== 'string') return;
  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight' && ev.key !== 'Home' && ev.key !== 'End') return;
  const tabs = Array.from(list.querySelectorAll('button[data-metal]'));
  if (tabs.length === 0) return;
  if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
    let idx = -1;
    for (let i = 0; i < tabs.length; i++) {
      if (tabs[i] === document.activeElement) { idx = i; break; }
    }
    if (idx === -1) {
      for (let i = 0; i < tabs.length; i++) {
        if (tabs[i].getAttribute('aria-selected') === 'true') { idx = i; break; }
      }
    }
    if (idx === -1) idx = 0;
    const next = (ev.key === 'ArrowLeft') ? (idx + tabs.length - 1) % tabs.length : (idx + 1) % tabs.length;
    const other = tabs[next];
    other.focus();
    activateMetalTab(other);
  } else if (ev.key === 'Home') {
    tabs[0].focus();
    activateMetalTab(tabs[0]);
  } else if (ev.key === 'End') {
    const last = tabs[tabs.length - 1];
    last.focus();
    activateMetalTab(last);
  }
}

function renderFooter(snapshot) {
  const footer = document.getElementById('app-footer');
  if (!footer) return;
  footer.innerHTML = '';

  // status/error line, aria-live polite
  const status = document.createElement('p');
  status.className = 'status-line' + (snapshot.error ? ' status-error' : '');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.textContent = translatedStatus(snapshot.error || snapshot.status || '');
  footer.appendChild(status);

  const row = document.createElement('div');
  row.className = 'footer-row';

  // language buttons TR / EN
  const lang = document.createElement('div');
  lang.className = 'footer-lang';
  for (const code of ['tr', 'en']) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn' + (snapshot.lang === code ? ' btn-primary' : ' btn-ghost');
    btn.textContent = code.toUpperCase();
    btn.setAttribute('aria-pressed', String(snapshot.lang === code));
    btn.setAttribute('aria-label', t('footer.langLabel') + ': ' + code.toUpperCase());
    btn.addEventListener('click', () => {
      i18n.setLang(code);
      try { app.setLang(code); } catch { /* ignore */ }
    });
    lang.appendChild(btn);
  }
  row.appendChild(lang);

  // plain-decimal checkbox
  const toggle = document.createElement('label');
  toggle.className = 'footer-toggle';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = !!snapshot.plainDecimal;
  cb.setAttribute('title', t('footer.plainDecimalHint'));
  cb.setAttribute('aria-label', t('footer.plainDecimalHint'));
  cb.addEventListener('change', () => {
    try { app.setPlainDecimal(cb.checked); } catch { /* ignore */ }
  });
  const label = document.createElement('span');
  label.className = 'footer-toggle-text';
  label.textContent = t('footer.plainDecimal');
  toggle.appendChild(cb);
  toggle.appendChild(label);
  row.appendChild(toggle);

  // last-saved line
  const saved = document.createElement('p');
  saved.className = 'footer-saved';
  if (snapshot.lastSaved) {
    saved.textContent = t('data.saved', {
      when: fmt.formatDateTime(snapshot.lastSaved, snapshot.lang),
    });
  } else {
    saved.textContent = t('data.saving');
  }
  row.appendChild(saved);

  footer.appendChild(row);
}

function registerServiceWorker() {
  try {
    if (!('serviceWorker' in navigator)) return;
    const sw = navigator.serviceWorker;
    const hadController = !!sw.controller;
    let reloaded = false;
    sw.addEventListener('controllerchange', () => {
      if (!hadController || reloaded) return;
      try {
        if (window.sessionStorage && sessionStorage.getItem('silver.swReloaded')) return;
        if (window.sessionStorage) sessionStorage.setItem('silver.swReloaded', '1');
      } catch {
        /* storage blocked: fall through, reloaded guard still stops a loop */
      }
      reloaded = true;
      location.reload();
    });
    const p = sw.register('/sw.js');
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    /* offline, file://, unsupported — ignore */
  }
}

function storageOrNull() {
  try { return window.localStorage; } catch { return null; }
}
try { applyTextSize(document, readTextSize(storageOrNull())); } catch { /* ignore */ }

// Subscribe BEFORE init so the loading -> ready transition re-renders the
// active view and the nav.
app.subscribe(() => renderApp());

try {
  await app.init();
} catch {
  /* state may fail to initialise; still render the shell */
}

// Fresh log: load the workbook that sits in the app folder, once.
try {
  const st = (typeof app.getState === 'function') ? app.getState() : null;
  const res = await autoImportFolderSheet({ log: st && st.log, app, metal: st && st.metal });
  if (res === 'imported' || res === 'failed') renderApp();
} catch {
  /* folder sheet is optional */
}

try {
  const p = app.refreshMarket();
  if (p && typeof p.catch === 'function') p.catch(() => {});
} catch {
  /* offline or unsupported — never block the shell */
}

// FIX 5 — after focus leaves #rate-box/#screen, re-render after ~300 ms.
// The delay is deliberate: re-rendering on every focusout (0 ms) can re-render
// between mousedown and mouseup and swallow a button click inside the container.
let focusoutTimer = null;

function scheduleContainerRerender() {
  if (focusoutTimer != null) clearTimeout(focusoutTimer);
  focusoutTimer = setTimeout(() => {
    focusoutTimer = null;
    if (isEditingContainer()) return;
    try {
      const snapshot = app.getState();
      if (!snapshot || !snapshot.ready) return;
      renderApp();
    } catch { /* never crash */ }
  }, 300);
}

document.addEventListener('focusout', (event) => {
  const target = event && event.target;
  if (!target || typeof target.closest !== 'function') return;
  if (target.closest('#rate-box') || target.closest('#screen')) scheduleContainerRerender();
});

registerServiceWorker();

renderApp();
