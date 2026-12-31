#!/usr/bin/env node
/* tools/release-check.mjs — public-release hygiene scanner.
 * Walks git-tracked files and reports findings that must not ship publicly.
 * Exit 1 when any finding, 0 when clean. --json for machine-readable output.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.cwd();
const jsonMode = process.argv.includes('--json');

function trackedFiles() {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'buffer' });
  return out.toString('utf8').split('\0').filter(Boolean);
}

function isBinary(buf) {
  if (!buf || buf.length === 0) return false;
  // check first 8KB
  const n = Math.min(buf.length, 8192);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  try { buf.toString('utf8'); } catch { return true; }
  // heuristic: replacement chars
  const text = buf.toString('utf8', 0, n);
  if (text.includes('\uFFFD')) return true;
  return false;
}

const WIN_PATH = /[A-Za-z]:\\(?:Users|AI|home|Documents|Desktop|Projects|work)/gi;
const UNIX_HOME = /\/(?:Users|home)\/[A-Za-z0-9._-]+/g;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

// Collect workbook author names from any xlsx on disk (tracked or not) for searching.
function authorNames() {
  const names = new Set();
  try {
    const src = readFileSync(join(ROOT, 'vendor', 'xlsx.full.min.js'), 'utf8');
    const load = new Function('var module=undefined,exports=undefined,globalThis=globalThis;' + src + ';return XLSX;');
    const XLSX = load();
    const candidates = [
      'fixtures/gumus-satis.xlsx',
      'fixtures/private/gumus-satis.xlsx',
      'fixtures/sample-ledger.xlsx',
    ];
    for (const rel of candidates) {
      const full = join(ROOT, rel);
      if (!existsSync(full)) continue;
      try {
        const wb = XLSX.read(readFileSync(full), { type: 'buffer', cellDates: false });
        const props = wb.Props || wb.props || {};
        for (const key of ['Author', 'Creator', 'LastAuthor']) {
          const v = props[key];
          if (typeof v === 'string' && v.trim()) names.add(v.trim());
        }
      } catch {}
    }
  } catch {}
  return [...names];
}

const authors = authorNames();

const findings = [];
for (const file of trackedFiles()) {
  const full = join(ROOT, file);
  if (!existsSync(full)) continue;
  if (file === '.git' || file.startsWith('.git/')) continue;
  const buf = readFileSync(full);
  if (isBinary(buf)) continue;

  // tracked workbook under fixtures/
  if (/^fixtures\/.*\.(xlsx|xls|csv)$/i.test(file)) {
    findings.push({ file, type: 'tracked-workbook', match: file });
  }

  const text = buf.toString('utf8');
  const lines = text.split(/\r?\n/);

  const checks = [
    { type: 'windows-path', re: WIN_PATH },
    { type: 'unix-home-path', re: UNIX_HOME },
    { type: 'ipv4', re: IPV4 },
    { type: 'email', re: EMAIL },
  ];
  for (const { type, re } of checks) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (type === 'ipv4' && (/^127\./.test(m[0]) || m[0] === '0.0.0.0')) {
        if (m.index === re.lastIndex) re.lastIndex++;
        continue;
      }
      findings.push({ file, type, match: m[0] });
      if (m.index === re.lastIndex) re.lastIndex++;
    }
  }
  for (const name of authors) {
    if (name && text.includes(name)) {
      findings.push({ file, type: 'workbook-author', match: name });
    }
  }
}

// de-dup exact duplicates
const seen = new Set();
const unique = findings.filter((f) => {
  const k = f.file + '|' + f.type + '|' + f.match;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});

if (jsonMode) {
  console.log(JSON.stringify(unique, null, 2));
} else {
  if (unique.length === 0) {
    console.log('release-check: clean (0 findings)');
  } else {
    console.log('release-check: ' + unique.length + ' finding(s)');
    for (const f of unique) console.log('  ' + f.file + ' [' + f.type + '] ' + f.match);
  }
}
process.exit(unique.length > 0 ? 1 : 0);
