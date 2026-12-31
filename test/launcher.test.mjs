import { readFileSync } from 'node:fs';

const results = [];
const failures = [];

function group(name, fn) {
  try {
    fn();
    results.push({ group: name, passed: 1, failed: 0 });
  } catch (err) {
    failures.push({ group: name, message: err && err.message ? err.message : String(err) });
    results.push({ group: name, passed: 0, failed: 1 });
  }
}

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

function readRel(p) {
  return readFileSync(new URL(p, import.meta.url), 'utf8');
}

const cmd = readRel('../start-silver.cmd');
const server = readRel('../server.mjs');

group('start-silver.cmd has no LISTENING match', () => {
  check(!cmd.includes('LISTENING'), 'LISTENING present');
  check(cmd.includes('findstr /c:":%PORT% "'), 'locale-independent port match missing');
});

group('start-silver.cmd has no parse-time %errorlevel% test', () => {
  check(!cmd.includes('if %errorlevel%=='), 'parse-time %errorlevel% test present');
  check(cmd.includes('if not errorlevel 1 set "NODE_EXE=node"'), 'runtime NODE_EXE test missing');
});

group('start-silver.cmd raw bytes use CRLF', () => {
  const buf = readFileSync(new URL('../start-silver.cmd', import.meta.url));
  check(buf.subarray(0, 11).equals(Buffer.from('@echo off\r\n')), 'file must start with @echo off\r\n');
  let lf = 0;
  let cr = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0a) {
      lf++;
      check(i > 0 && buf[i - 1] === 0x0d, 'bare LF at index ' + i + ' is not preceded by CR');
    } else if (buf[i] === 0x0d) {
      cr++;
    }
  }
  check(lf === cr, '0x0A count ' + lf + ' must equal 0x0D count ' + cr);
});

group('start-silver.cmd echo lines contain no parentheses', () => {
  const raw = readRel('../start-silver.cmd');
  for (const line of raw.split('\n')) {
    const t = line.trim();
    if (t.startsWith('echo')) {
      check(!t.includes('('), 'unescaped ( in echo line: ' + t);
      check(!t.includes(')'), 'unescaped ) in echo line: ' + t);
    }
  }
});

group('.gitattributes enforces CRLF for cmd files', () => {
  const ga = readRel('../.gitattributes');
  check(ga.includes('*.cmd text eol=crlf'), '.gitattributes must contain "*.cmd text eol=crlf"');
});

group('server.mjs uses fileURLToPath for ROOT', () => {
  check(server.includes('fileURLToPath'), 'fileURLToPath import missing');
  check(!server.includes('.pathname.replace('), 'pathname.replace still present');
});

group('server.mjs keeps identity, bind address and default port', () => {
  check(server.includes('__silver'), '__silver route missing');
  check(server.includes("app: 'silver-ledger', version: '3'"), 'identity version 3 missing');
  check(server.includes('pid: process.pid'), 'identity pid missing');
  check(server.includes('listen(PORT, \'127.0.0.1\''), 'listen address must be 127.0.0.1');
  check(server.includes('process.argv[2] || 8080'), 'default port 8080 missing');
});

group('start-silver.cmd delegates restart to the launcher helper', () => {
  check(cmd.includes('tools\\launcher.mjs'), 'launcher helper call missing');
  check(cmd.includes('start %PORT%'), 'helper start call missing');
  check(cmd.includes(':portbusy'), 'port busy branch missing');
  check(!cmd.includes(':outdatedversion'), 'old outdated-version branch should be gone');
  check(!cmd.includes('already running'), 'old reuse branch should be gone');
});

export { results, failures };
