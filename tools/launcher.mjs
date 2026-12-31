/**
 * tools/launcher.mjs — helper for start-silver.cmd.
 *
 * Finds and stops any previous Gold-Silver Ledger server and any previous launcher
 * window, then starts a fresh server and prints the new server PID.
 *
 * Usage: node tools/launcher.mjs start <port>
 * Exit codes: 0 started, 3 port busy by another program, 1 error.
 */
import { execFileSync, spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = process.env.SILVER_APP_DIR || path.resolve(HERE, '..');
const EXTRA_PORTS = (process.env.SILVER_EXTRA_PORTS !== undefined
  ? process.env.SILVER_EXTRA_PORTS
  : '8080,8081')
  .split(',')
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isFinite(n) && n > 0);

export function parseListeners(netstatText, port) {
  const out = new Set();
  const text = String(netstatText || '');
  for (const line of text.split(/\r?\n/)) {
    if (!/LISTENING/i.test(line)) continue;
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5) continue;
    const local = parts[1];
    const pid = Number(parts[parts.length - 1]);
    if (!Number.isFinite(pid) || pid <= 0) continue;
    if (local.endsWith(':' + port)) out.add(pid);
  }
  return [...out];
}

export function isSilverIdentity(json) {
  return !!json && typeof json === 'object' && json.app === 'silver-ledger';
}

function run(cmd, args) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
}

function listenerPids(port) {
  return parseListeners(run('netstat', ['-ano']), port);
}

function commandLineOf(pid) {
  const ps = "(Get-CimInstance Win32_Process -Filter 'ProcessId=" + Number(pid) + "').CommandLine";
  return String(run('powershell', ['-NoProfile', '-Command', ps]) || '').trim();
}

function allProcesses() {
  const ps = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress';
  const raw = run('powershell', ['-NoProfile', '-Command', ps]);
  try {
    const j = JSON.parse(raw || '[]');
    return Array.isArray(j) ? j : [j];
  } catch {
    return [];
  }
}

async function fetchIdentity(port) {
  try {
    const res = await fetch('http://127.0.0.1:' + port + '/__silver', { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    const j = await res.json();
    return isSilverIdentity(j) ? j : null;
  } catch {
    return null;
  }
}

function killPid(pid, tree) {
  const args = ['/PID', String(pid), '/F'];
  if (tree) args.push('/T');
  run('taskkill', args);
}

function ancestorPids() {
  const procs = allProcesses();
  const byId = new Map(procs.map((p) => [Number(p.ProcessId), p]));
  const out = new Set();
  let cur = process.pid;
  for (let i = 0; i < 20 && cur; i++) {
    out.add(cur);
    const p = byId.get(cur);
    if (!p) break;
    cur = Number(p.ParentProcessId);
  }
  return { out, procs };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function findOldServers(ports) {
  const found = new Map();
  for (const port of ports) {
    const id = await fetchIdentity(port);
    if (id) {
      const pid = Number(id.pid) || (listenerPids(port)[0] || 0);
      if (pid > 0) found.set(pid, { pid, port });
      continue;
    }
    for (const pid of listenerPids(port)) {
      const cl = commandLineOf(pid);
      if (/server\.mjs/i.test(cl)) found.set(pid, { pid, port });
    }
  }
  return [...found.values()];
}

async function start(port) {
  const ports = [...new Set([port, ...EXTRA_PORTS])];

  const olds = await findOldServers(ports);
  for (const s of olds) {
    console.log('Stopping old Gold-Silver Ledger server (PID ' + s.pid + ', port ' + s.port + ')');
    killPid(s.pid, true);
  }

  const { out: keep, procs } = ancestorPids();
  for (const p of procs) {
    if (String(p.Name).toLowerCase() !== 'cmd.exe') continue;
    const pid = Number(p.ProcessId);
    if (keep.has(pid)) continue;
    if (/start-silver\.cmd/i.test(String(p.CommandLine || ''))) {
      console.log('Stopping old launcher window (PID ' + pid + ')');
      killPid(pid, false);
    }
  }

  let busy = listenerPids(port);
  for (let i = 0; i < 25 && busy.length > 0; i++) {
    await sleep(200);
    busy = listenerPids(port);
  }
  if (busy.length > 0) {
    console.log('Port ' + port + ' is already in use by another program (PID ' + busy[0] + ').');
    return 3;
  }

  const child = spawn(process.execPath, ['server.mjs', String(port)], {
    cwd: APP_DIR,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();

  let id = null;
  for (let i = 0; i < 75; i++) {
    await sleep(200);
    id = await fetchIdentity(port);
    if (id) break;
  }
  if (!id) {
    console.log('The Gold-Silver Ledger server did not answer on port ' + port + '.');
    return 1;
  }
  const pid = Number(id.pid) || listenerPids(port)[0] || child.pid;
  console.log('Gold-Silver Ledger server PID: ' + pid);
  console.log('Gold-Silver Ledger is running: http://localhost:' + port + '/');
  return 0;
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const cmd = process.argv[2] || 'start';
  const port = Number(process.argv[3] || 8080);
  if (cmd !== 'start' || !Number.isFinite(port) || port <= 0) {
    console.log('usage: node tools/launcher.mjs start <port>');
    process.exit(1);
  }
  start(port).then(
    (code) => process.exit(code),
    (err) => {
      console.log('launcher error: ' + (err && err.message ? err.message : String(err)));
      process.exit(1);
    },
  );
}
