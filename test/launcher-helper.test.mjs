import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseListeners, isSilverIdentity } from '../tools/launcher.mjs';

const results = [];
const failures = [];

async function group(name, fn) {
  try {
    await fn();
    results.push({ group: name, passed: 1, failed: 0 });
  } catch (err) {
    failures.push({ group: name, message: err && err.message ? err.message : String(err) });
    results.push({ group: name, passed: 0, failed: 1 });
  }
}

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const HELPER = path.join(ROOT, 'tools', 'launcher.mjs');
const SERVER = path.join(ROOT, 'server.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function runHelper(port, appDir) {
  return spawnSync(process.execPath, [HELPER, 'start', String(port)], {
    env: { ...process.env, SILVER_APP_DIR: appDir, SILVER_EXTRA_PORTS: '' },
    encoding: 'utf8',
    timeout: 60000,
    windowsHide: true,
  });
}

await group('launcher helper pure helpers', () => {
  const text = '  TCP    127.0.0.1:8080    0.0.0.0:0    LISTENING    12345\r\n'
    + '  TCP    127.0.0.1:9999    0.0.0.0:0    LISTENING    777\r\n'
    + '  TCP    127.0.0.1:8080    127.0.0.1:5000    ESTABLISHED    888\r\n';
  check(JSON.stringify(parseListeners(text, 8080)) === '[12345]', 'parseListeners mismatch');
  check(isSilverIdentity({ app: 'silver-ledger' }) === true, 'silver identity should pass');
  check(isSilverIdentity({ app: 'other' }) === false, 'other identity should fail');
});

await group('launcher helper starts, reports PID, and replaces an old server', async () => {
  const appDir = mkdtempSync(path.join(tmpdir(), 'silver-launch-'));
  copyFileSync(SERVER, path.join(appDir, 'server.mjs'));
  const port = 18600 + (process.pid % 400);
  let pid1 = 0;
  let pid2 = 0;
  try {
    const r1 = runHelper(port, appDir);
    check(r1.status === 0, 'first start exit=' + r1.status + ' out=' + String(r1.stdout || '').slice(0, 300));
    const m1 = /Gold-Silver Ledger server PID: (\d+)/.exec(String(r1.stdout || ''));
    check(!!m1, 'PID line missing: ' + String(r1.stdout || '').slice(0, 300));
    pid1 = Number(m1[1]);
    check(pid1 > 0, 'pid1 invalid');
    const id = await (await fetch('http://127.0.0.1:' + port + '/__silver')).json();
    check(id.app === 'silver-ledger' && id.version === '3' && Number(id.pid) === pid1, 'identity pid mismatch: ' + JSON.stringify(id));

    const r2 = runHelper(port, appDir);
    check(r2.status === 0, 'second start exit=' + r2.status + ' out=' + String(r2.stdout || '').slice(0, 300));
    check(String(r2.stdout || '').includes('Stopping old Gold-Silver Ledger server (PID ' + pid1),
      'did not report stopping old PID: ' + String(r2.stdout || '').slice(0, 300));
    const m2 = /Gold-Silver Ledger server PID: (\d+)/.exec(String(r2.stdout || ''));
    check(!!m2, 'second PID line missing');
    pid2 = Number(m2[1]);
    check(pid2 !== pid1, 'PID should change');
    let alive = true;
    try { process.kill(pid1, 0); } catch { alive = false; }
    check(!alive, 'old server still alive');
    const id2 = await (await fetch('http://127.0.0.1:' + port + '/__silver')).json();
    check(Number(id2.pid) === pid2, 'new identity pid mismatch');
  } finally {
    for (const p of [pid1, pid2]) {
      if (p > 0) {
        try { spawnSync('taskkill', ['/PID', String(p), '/F'], { windowsHide: true }); } catch { /* ignore */ }
      }
    }
    await sleep(300);
    try { rmSync(appDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

await group('launcher helper leaves an unrelated program on the port alone', async () => {
  const appDir = mkdtempSync(path.join(tmpdir(), 'silver-launch-'));
  copyFileSync(SERVER, path.join(appDir, 'server.mjs'));
  const port = 19000 + (process.pid % 400);
  const http = await import('node:http');
  const blocker = http.createServer((req, res) => res.end('other'));
  await new Promise((r) => blocker.listen(port, '127.0.0.1', r));
  try {
    const r = runHelper(port, appDir);
    check(r.status === 3, 'expected exit 3, got ' + r.status + ' out=' + String(r.stdout || '').slice(0, 200));
    check(/in use by another program/.test(String(r.stdout || '')), 'busy message missing');
    const probe = await fetch('http://127.0.0.1:' + port + '/').then((x) => x.text()).catch(() => 'DEAD');
    check(probe === 'other', 'unrelated program was killed');
  } finally {
    await new Promise((r) => blocker.close(r));
    try { rmSync(appDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

export { results, failures };
