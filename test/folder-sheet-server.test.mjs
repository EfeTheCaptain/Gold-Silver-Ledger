import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { pickSheetFile } from '../server.mjs';

const results = [];
const failures = [];

function group(name, fn) {
  try {
    const out = fn();
    if (out && typeof out.then === 'function') {
      return Promise.resolve(out).then(
        () => results.push({ group: name, passed: 1, failed: 0 }),
        (err) => {
          failures.push({ group: name, message: err && err.message ? err.message : String(err) });
          results.push({ group: name, passed: 0, failed: 1 });
        },
      );
    }
    results.push({ group: name, passed: 1, failed: 0 });
  } catch (err) {
    failures.push({ group: name, message: err && err.message ? err.message : String(err) });
    results.push({ group: name, passed: 0, failed: 1 });
  }
  return Promise.resolve();
}

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

function waitFor(child, url) {
  const deadline = Date.now() + 10000;
  return new Promise((resolve, reject) => {
    const poll = async () => {
      try {
        const response = await fetch(url);
        if (response.ok) return resolve(response);
      } catch {}
      if (Date.now() >= deadline) return reject(new Error('server did not start: ' + url));
      setTimeout(poll, 100);
    };
    poll();
  });
}

group('pickSheetFile', () => {
  check(pickSheetFile(['Gümüş Satış.xlsx']) === 'Gümüş Satış.xlsx', 'single match failed');
  check(
    pickSheetFile(['silver-ledger-2026-12-26.xlsx', '~$Gümüş Satış.xlsx', 'notes.txt', 'Gümüş Satış.xlsx']) === 'Gümüş Satış.xlsx',
    'named match wins over own export',
  );
  check(pickSheetFile(['notes.txt', '~$x.xlsx', '.hidden.xlsx', 'silver-ledger-export.xlsx']) === null, 'no candidates expected');
  check(pickSheetFile(['b.xlsx', 'a.csv']) === 'a.csv', 'alphabetical first without name match');
  check(pickSheetFile(['zz.xlsx', 'Gümüş Satış.xlsx']) === 'Gümüş Satış.xlsx', 'name match wins over alphabetical');
  check(pickSheetFile([]) === null, 'empty input');
});

await group('sheet endpoints live', async () => {
  const content = Buffer.from('PK-dummy-sheet');
  const base = join(tmpdir(), 'silver-sheet-test-' + process.pid + '-' + Date.now());
  const port = 18000 + (process.pid % 1000);
  mkdirSync(base, { recursive: true });
  copyFileSync(new URL('../server.mjs', import.meta.url), join(base, 'server.mjs'));
  writeFileSync(join(base, 'Gümüş Satış.xlsx'), content);
  writeFileSync(join(base, '~$Gümüş Satış.xlsx'), content);
  let child;
  try {
    child = spawn(process.execPath, ['server.mjs', String(port)], { cwd: base, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    await waitFor(child, 'http://127.0.0.1:' + port + '/__silver');
    const identity = await fetch('http://127.0.0.1:' + port + '/__silver');
    check((await identity.json()).app === 'silver-ledger', 'identity');
    const sheet = await fetch('http://127.0.0.1:' + port + '/__sheet');
    const sheetBody = await sheet.json();
    check(sheet.status === 200 && sheetBody.name === 'Gümüş Satış.xlsx' && sheetBody.size === content.byteLength, 'sheet metadata');
    const file = await fetch('http://127.0.0.1:' + port + '/__sheet/file');
    const bytes = Buffer.from(await file.arrayBuffer());
    check(file.status === 200 && bytes.length === content.length && bytes.toString() === 'PK-dummy-sheet', 'sheet file');
    check(file.headers.get('content-type').includes('spreadsheetml'), 'sheet content type');
    const sheetAgain = await fetch('http://127.0.0.1:' + port + '/__sheet');
    check(sheet.headers.get('cache-control') === 'no-store' && sheetAgain.headers.get('cache-control') === 'no-store', 'cache control');
  } finally {
    if (child && !child.killed) {
      child.kill();
      await new Promise((resolve) => child.once('exit', resolve));
    }
    rmSync(base, { recursive: true, force: true });
  }

  const empty = join(tmpdir(), 'silver-sheet-test-empty-' + process.pid + '-' + Date.now());
  mkdirSync(empty, { recursive: true });
  copyFileSync(new URL('../server.mjs', import.meta.url), join(empty, 'server.mjs'));
  writeFileSync(join(empty, 'notes.txt'), 'notes');
  writeFileSync(join(empty, 'silver-ledger-export.xlsx'), content);
  let emptyChild;
  try {
    emptyChild = spawn(process.execPath, [join(empty, 'server.mjs'), String(port + 1)], { cwd: empty, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    await waitFor(emptyChild, 'http://127.0.0.1:' + (port + 1) + '/__silver');
    const sheet = await fetch('http://127.0.0.1:' + (port + 1) + '/__sheet');
    check((await sheet.json()).name === null, 'empty sheet metadata');
    check((await fetch('http://127.0.0.1:' + (port + 1) + '/__sheet/file')).status === 404, 'empty sheet file');
  } finally {
    if (emptyChild && !emptyChild.killed) {
      emptyChild.kill();
      await new Promise((resolve) => emptyChild.once('exit', resolve));
    }
    rmSync(empty, { recursive: true, force: true });
  }
});

export { results, failures };
