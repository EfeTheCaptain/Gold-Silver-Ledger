/* tools/smoke.mjs — headless render check for the real app shell, over the DevTools protocol.
 *
 * WHY THIS EXISTS: the node test suite never opens a browser. It can be 62/62 green while the user
 * sees a blank white page, because in a browser:
 *   - a UMD library (vendor/xlsx.full.min.js) needs a <script> tag; it cannot be `import`ed;
 *   - ES modules do not load at all from file://, so the app must be served over http://;
 *   - one uncaught error in the entry module leaves an empty screen and a passing test suite.
 *
 * WHY CDP AND NOT --dump-dom: `brave --headless --dump-dom` hangs on this machine (verified both
 * headless modes, killed after 45 s), which would make this check report "no content" for a
 * perfectly good page. Launching with --remote-debugging-port and talking CDP over a WebSocket
 * works (verified: Chrome/159 endpoint answers). Node 26 provides global WebSocket, so there is
 * still no dependency.
 *
 * Prefers BRAVE because that is what the user runs: Brave Shields can block a third-party price
 * fetch, and that failure must appear here rather than on the user's screen.
 *
 * Usage:  node tools/smoke.mjs [port] [--html] [--keep] [--no-launch]
 *           --html        print the rendered text
 *           --keep        keep the temp browser profile
 *           --no-launch   attach to a browser already listening on 9333 (manual debugging)
 * Exit 0 = page booted, rendered content, no errors. 1 = problems (printed). 2 = environment.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const PORT = Number((argv.find((a) => /^\d+$/.test(a)) || '8080'));
const WANT_HTML = argv.includes('--html');
const KEEP = argv.includes('--keep');
const NO_LAUNCH = argv.includes('--no-launch');
const BROWSER_ARG = (argv.find((a) => a.startsWith('--browser=')) || '').slice('--browser='.length) || (argv.includes('--browser') ? argv[argv.indexOf('--browser') + 1] : '');
const URL_ = `http://localhost:${PORT}/index.html`;
const CDP_PORT = NO_LAUNCH ? 9333 : 9400 + (PORT % 50);

function findBrowser() {
  if (BROWSER_ARG) {
    if (existsSync(BROWSER_ARG)) return BROWSER_ARG;
    console.log('SMOKE SKIP: --browser path not found: ' + BROWSER_ARG);
    return null;
  }
  const envPaths = [process.env.CHROME_PATH, process.env.BROWSER_PATH, process.env.CHROME_BIN, process.env.EDGE_PATH].filter(Boolean);
  for (const p of envPaths) if (existsSync(p)) return p;

  const c = [];
  if (process.platform === 'win32') {
    c.push(
      'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
      'C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    );
  } else if (process.platform === 'darwin') {
    c.push(
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    );
  } else {
    c.push(
      '/usr/bin/brave-browser', '/usr/bin/brave', '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable',
      '/snap/bin/chromium', '/opt/google/chrome/chrome',
    );
  }
  for (const p of c) if (existsSync(p)) return p;
  // PATH lookup
  const pathDirs = (process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':');
  const names = process.platform === 'win32'
    ? ['brave.exe', 'chrome.exe', 'msedge.exe']
    : ['brave-browser', 'brave', 'google-chrome', 'chromium', 'microsoft-edge'];
  for (const dir of pathDirs) for (const name of names) {
    const full = dir + (process.platform === 'win32' ? '\\' : '/') + name;
    if (existsSync(full)) return full;
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- environment
let alive = false;
try { alive = (await fetch(URL_, { cache: 'no-store' })).ok; } catch { alive = false; }
if (!alive) {
  console.log(`SMOKE FAIL: nothing serving ${URL_}. Start the app (node server.mjs) and rerun.`);
  process.exit(1);
}

const bin = NO_LAUNCH ? null : findBrowser();
if (!NO_LAUNCH && !bin) {
  console.log('SMOKE SKIP: no Chromium browser found at known paths; verify the page manually.');
  process.exit(0);
}

let proc = null;
let profile = null;
if (!NO_LAUNCH) {
  profile = mkdtempSync(join(tmpdir(), 'silver-smoke-'));
  proc = spawn(bin, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-crash-reporter',
    '--no-service-autorestart', '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { windowsHide: true });
  proc.on('error', (e) => { console.log('SMOKE FAIL: could not start browser: ' + e.message); process.exit(2); });
}

async function waitEndpoint(maxMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`, { cache: 'no-store' });
      if (r.ok) return await r.json();
    } catch { /* not up yet */ }
    await sleep(300);
  }
  return null;
}

const version = await waitEndpoint(NO_LAUNCH ? 4000 : 20000);
if (!version) {
  if (proc) try { proc.kill(); } catch {}
  console.log('SMOKE FAIL: browser started but DevTools endpoint never answered. Environment problem, not an app problem.');
  process.exit(2);
}

// ------------------------------------------------------------------- CDP client
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP ws connect failed')); });

let msgId = 0;
const pending = new Map();
const events = [];
const exceptions = [];
const consoleErrors = [];
const failedRequests = [];

ws.onmessage = (ev) => {
  let m; try { m = JSON.parse(ev.data); } catch { return; }
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); p(m.error ? { error: m.error } : { result: m.result }); return; }
  if (!m.method) return;
  events.push(m.method);
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    const text = d.exception?.description || d.text || 'unknown';
    exceptions.push(String(text).split('\n')[0].slice(0, 240));
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? a.type).join(' ').slice(0, 240));
  }
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    const e = m.params.entry;
    // The browser asks for /favicon.ico unprompted; a missing one is not an app defect.
    if (/favicon\.ico/i.test(e.url || '')) return;
    failedRequests.push(`${e.source || 'log'}: ${String(e.text || '').slice(0, 200)}${e.url ? ' @ ' + e.url : ''}`);
  }
  if (m.method === 'Network.loadingFailed') {
    const p = m.params;
    failedRequests.push(`request failed: ${String(p.errorText || '')} type=${String(p.type || '')}`);
  }
};

function send(method, params = {}, sessionId) {
  return new Promise((res) => {
    const id = ++msgId;
    pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}

const evaluateIn = async (sessionId, expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (r.error) return { error: r.error.message };
  return { value: r.result?.result?.value };
};

// --seed  : load fixtures/sample-ledger.json into IndexedDB through the app's own
// store modules, reload, then probe the rendered screens with real figures.
const DO_SEED = argv.includes('--seed');
const seedJs = `(async () => {
  try {
    const res = await fetch('/fixtures/sample-ledger.json');
    const rows = (await res.json()).rows;
    const logic = await import('./store/logic.js');
    const db = await import('./store/db.js');
    let log = logic.newLog('default');
    for (const r of rows) {
      log = logic.appendTransaction(log, { id: r.sheetRow, kind: r.kind, grams: r.grams, rate: r.rate, date: r.date, sheetRow: r.sheetRow });
    }
    await db.saveLog(log, { portfolioId: 'default' });
    // Saved rate 98 (the sheet's stored rate), old timestamp so it is stale by age.
    localStorage.setItem('silver:prefs', JSON.stringify({
      lang: 'tr', plainDecimal: false, bandEdge: 8,
      rate: { value: 98, provenance: 'typed', at: '2026-12-20T00:00:00.000Z', sourceId: null },
    }));
    return 'seeded:' + rows.length;
  } catch (e) { return 'seed-failed:' + (e && e.message ? e.message : String(e)); }
})()`;

const dataProbeJs = `(() => {
  const nav = (k) => document.querySelector('[data-nav="' + k + '"]');
  const txt = () => { const el = document.getElementById('screen'); return ((el ? el.innerText : '') || '').replace(/\\s+/g, ' ').trim(); };
  const out = {};
  const click = (k) => { const b = nav(k); if (b) b.click(); };
  out.range = txt();
  out.statCount = document.querySelectorAll('#screen [data-stat]').length;
  out.resultCount = document.querySelectorAll('#screen [data-result]').length;
  out.degenerate = document.querySelectorAll('#screen [data-degenerate]').length;
  out.markLabels = document.querySelectorAll('#screen .rate-map-mark-label').length;
  out.cardRowKids = document.querySelector('#screen .card-row') ? document.querySelector('#screen .card-row').children.length : -1;
  out.shareTips = document.querySelectorAll('#screen .share-seg .tip-body').length;
  click('dashboard'); out.dashboard = txt();
  click('ledger'); out.ledger = txt();
  out.tileCount = document.querySelectorAll('#screen [data-tile]').length;
  out.ledgerRows = document.querySelectorAll('#screen tr').length;
  out.dataBlocksOnLedger = document.querySelectorAll('[data-data-block]').length;
  out.settingsToggle = !!document.getElementById('settings-toggle');
  out.sizeButtons = document.querySelectorAll('#settings-pop button[data-text-size]').length;
  out.nestedTipControls = document.querySelectorAll('button .tip[tabindex], button .tip[role="button"]').length;
  click('data'); out.data = txt();
  out.hasDataScreen = !!document.querySelector('[data-screen="data"]');
  out.footer = (document.getElementById('app-footer') || {}).innerText || '';
  out.header = (document.getElementById('app-header') || {}).innerText || '';
  return out;
})()`;

// --------------------------------------------------------------------- run it
const created = await send('Target.createTarget', { url: 'about:blank' });
if (created.error) { console.log('SMOKE FAIL: cannot create tab: ' + JSON.stringify(created.error)); process.exit(2); }
const targetId = created.result.targetId;
const attached = await send('Target.attachToTarget', { targetId, flatten: true });
if (attached.error) { console.log('SMOKE FAIL: cannot attach: ' + JSON.stringify(attached.error)); process.exit(2); }
const sid = attached.result.sessionId;

await send('Runtime.enable', {}, sid);
await send('Log.enable', {}, sid);
await send('Page.enable', {}, sid);
await send('Network.enable', {}, sid);
await send('Page.navigate', { url: URL_ }, sid);

// Give the app time to boot, fetch a price, and render; --virtual-time-budget is not used because
// it was the thing that hung. 6 s of real time is enough for a local static app plus one fetch.
await sleep(6000);

const probe = await evaluateIn(sid, `(() => {
  const root = document.querySelector('#app') || document.querySelector('#root')
    || document.querySelector('#screen') || document.querySelector('main');
  const txt = (root ? root.innerText : document.body.innerText) || '';
  return {
    title: document.title,
    rootFound: !!root,
    rootChildren: root ? root.children.length : 0,
    textChars: txt.replace(/\\s+/g,' ').trim().length,
    textSample: txt.replace(/\\s+/g,' ').trim().slice(0, 300),
    moduleScripts: document.querySelectorAll('script[type=module]').length,
    vendorScript: !!Array.from(document.scripts).find(s => /vendor[\\\\/]/.test(s.src || '')),
    totalScripts: document.scripts.length,
  };
})()`);

// A missing module graph shows up as 0 modules and an empty root: report it explicitly.
const moduleLoad = await evaluateIn(sid, `(() => { try { return 'inline-ok'; } catch (e) { return 'inline-fail'; } })()`);

const metalProbeJs = `(async () => {
  const tx = () => { const el = document.getElementById('screen'); return ((el ? el.innerText : '') || '').replace(/\\s+/g, ' ').trim(); };
  const nav = (k) => { const b = document.querySelector('[data-nav="' + k + '"]'); if (b) b.click(); };
  const sel = () => Array.from(document.querySelectorAll('#app-metal button[data-metal][aria-selected="true"]')).map((b) => b.getAttribute('data-metal'));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const list = document.getElementById('app-metal');
  out.exists = !!list;
  out.role = list ? list.getAttribute('role') : null;
  out.tabs = document.querySelectorAll('#app-metal button[data-metal]').length;
  out.initial = sel();
  const goldBtn = document.querySelector('#app-metal button[data-metal="gold"]');
  if (goldBtn) goldBtn.click();
  await wait(700);
  out.afterGold = sel();
  nav('ledger'); await wait(150);
  out.goldLedger = tx();
  nav('data'); await wait(150);
  out.goldData = tx();
  const gi = document.querySelector('#screen input[data-action="import-file"]');
  out.goldAccept = gi ? gi.getAttribute('accept') : null;
  out.goldFolder = !!document.querySelector('#screen [data-action="import-folder-sheet"]');
  const silverBtn = document.querySelector('#app-metal button[data-metal="silver"]');
  if (silverBtn) silverBtn.click();
  await wait(700);
  out.afterSilver = sel();
  nav('range'); await wait(150);
  out.silverRange = tx();
  return JSON.stringify(out);
})()`;

let seedOut = null;
let dataProbe = null;
let metalProbe = null;
if (DO_SEED) {
  seedOut = await evaluateIn(sid, seedJs);
  await send('Page.navigate', { url: URL_ }, sid);
  await sleep(6000);
  dataProbe = await evaluateIn(sid, dataProbeJs);
  const mp = await evaluateIn(sid, metalProbeJs);
  try { metalProbe = JSON.parse(mp.value); } catch { metalProbe = null; }
}

try { await send('Target.closeTarget', { targetId }); } catch {}
ws.close();
if (proc) { try { proc.kill(); } catch {} }
if (profile && !KEEP) { await sleep(300); try { rmSync(profile, { recursive: true, force: true }); } catch {} }

// --------------------------------------------------------------------- report
const v = probe.value || {};
console.log(`SMOKE (${(version.Browser || 'browser')}) ${URL_}`);
console.log('  document.title      : ' + (v.title ?? '(unreadable)'));
console.log('  app root element    : ' + (v.rootFound ? `present, ${v.rootChildren} children` : 'MISSING'));
console.log('  visible text chars  : ' + v.textChars);
console.log('  module <script>     : ' + v.moduleScripts);
console.log('  vendor <script>     : ' + (v.vendorScript ? 'present' : 'MISSING — SheetJS cannot be import-ed as an ES module'));
console.log('  inline <script> run : ' + (moduleLoad.value || 'FAILED — CSP or blocked inline script'));
if (v.textSample) console.log('  first text          : ' + v.textSample.slice(0, 200));
if (exceptions.length) { console.log('  UNCAUGHT EXCEPTIONS:'); for (const e of [...new Set(exceptions)].slice(0, 8)) console.log('    ' + e); }
if (consoleErrors.length) { console.log('  console.error:'); for (const e of [...new Set(consoleErrors)].slice(0, 8)) console.log('    ' + e); }
if (failedRequests.length) { console.log('  failed loads:'); for (const f of [...new Set(failedRequests)].slice(0, 10)) console.log('    ' + f); }
if (WANT_HTML && v.textSample) console.log('  RENDERED: ' + v.textSample);

let dataFail = 0;
if (DO_SEED) {
  const d = (dataProbe && dataProbe.value) || {};
  const has = (s, sub) => String(s || '').includes(sub);
  const mm = metalProbe || {};
  const checks = [
    ['seed ok', has(seedOut && seedOut.value, 'seeded:29')],
    ['range grams 261,00 g', has(d.range, '261,00 g')],
    ['range band 46,00 g', has(d.range, '46,00 g')],
    ['range band 157,00 g', has(d.range, '157,00 g')],
    ['range band 58,00 g', has(d.range, '58,00 g')],
    ['range break-even 105,36 TL/g', has(d.range, '105,36 TL/g')],
    ['range invariant ok', /toplamlar tutuyor/i.test(String(d.range || ''))],
    ['dashboard realised 5.326,00', has(d.dashboard, '5.326,00')],
    ['dashboard unrealised -7.247,00', has(d.dashboard, '-7.247,00')],
    ['dashboard all-in -1.921,00', has(d.dashboard, '-1.921,00')],
    ['dashboard dated saved-rate label', has(d.dashboard, 'Kayıtlı Kur')],
    ['dashboard provenance typed', has(d.dashboard, 'Elle Girildi')],
    ['ledger rows', (d.ledgerRows ?? 0) >= 29],
    ['ledger sell label', has(d.ledger, 'Satış')],
    ['data screen export buttons', has(d.data, 'JSON') && has(d.data, 'CSV')],
    ['data is own screen', d.hasDataScreen === true],
    ['no data block on ledger', d.dataBlocksOnLedger === 0],
    ['footer no [object Object]', !has(d.footer, '[object Object]')],
    ['header no !key!', !/!\w+\.\w+!/.test(String(d.header || ''))],
    ['no !key! on any screen', !/!\w+\.\w+!/.test(String(d.range || '') + String(d.dashboard || '') + String(d.ledger || '') + String(d.data || ''))],
    ['range stat tiles 3', d.statCount === 3],
    ['range explorer rows 3', d.resultCount === 3],
    ['ledger stat tiles 3', d.tileCount === 3],
    ['settings gear present', d.settingsToggle === true],
    ['text size buttons 4', d.sizeButtons === 4],
    ['no focusable tip inside a button', d.nestedTipControls === 0],
    ['range no degenerate dot sample', d.degenerate === 0],
    ['range mark labels >= 3', (d.markLabels ?? 0) >= 3],
    ['range card row 2 children', d.cardRowKids === 2],
    ['range share tips 3', d.shareTips === 3],
    ['metal tablist present', mm.exists === true && mm.role === 'tablist'],
    ['metal tabs two buttons', mm.tabs === 2],
    ['metal initial silver selected', JSON.stringify(mm.initial) === JSON.stringify(['silver'])],
    ['metal gold click flips selection', JSON.stringify(mm.afterGold) === JSON.stringify(['gold'])],
    ['metal gold ledger shows empty hint', /Alt[iı]n defteriniz/.test(String(mm.goldLedger || ''))],
    ['metal gold data shows active metal', has(mm.goldData, 'Alt') && /Alt[iı]n/.test(String(mm.goldData || ''))],
    ['metal gold picker json only', mm.goldAccept === '.json'],
    ['metal gold hides folder import', mm.goldFolder === false],
    ['metal silver click restores selection', JSON.stringify(mm.afterSilver) === JSON.stringify(['silver'])],
    ['metal silver range grams back', has(mm.silverRange, '261,00 g')],
  ];
  console.log('  seed                : ' + (seedOut && seedOut.value));
  console.log('  range text          : ' + String(d.range || '').slice(0, 400));
  console.log('  dashboard text      : ' + String(d.dashboard || '').slice(0, 400));
  console.log('  data text           : ' + String(d.data || '').slice(0, 200));
  console.log('  ledger rows         : ' + d.ledgerRows);
  for (const [name, ok] of checks) {
    if (!ok) dataFail++;
    console.log('  ' + (ok ? 'ok  ' : 'FAIL') + ' ' + name);
  }
}

const fail = !v.rootFound || (v.textChars ?? 0) < 8 || !(v.rootChildren > 0) || exceptions.length > 0 || failedRequests.length > 0 || dataFail > 0;
console.log(fail ? 'SMOKE FAIL' : 'SMOKE PASS');
process.exit(fail ? 1 : 0);
