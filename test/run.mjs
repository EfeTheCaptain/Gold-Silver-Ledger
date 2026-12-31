import { readdirSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const TEST_DIR = path.join(ROOT, 'test');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else if (name.endsWith('.test.mjs')) out.push(full);
  }
  return out.sort();
}

const files = walk(TEST_DIR);

let totalPassed = 0;
let totalFailed = 0;
const allFailures = [];

for (const file of files) {
  const rel = path.relative(ROOT, file);
  let mod;
  try {
    mod = await import(pathToFileURL(file).href);
  } catch (err) {
    totalFailed += 1;
    const msg = err && err.message ? err.message : String(err);
    console.log(`FAIL [import ${rel}] ${msg}`);
    allFailures.push({ group: `import ${rel}`, message: msg });
    continue;
  }

  let results = mod.results;
  let failures = mod.failures;

  // Support default-exported runner function.
  if ((!Array.isArray(results) || !Array.isArray(failures)) && typeof mod.default === 'function') {
    try {
      const r = await mod.default();
      if (r && Array.isArray(r.results)) results = r.results;
      if (r && Array.isArray(r.failures)) failures = r.failures;
      if (r && typeof r.passed === 'number') totalPassed += r.passed;
      if (r && typeof r.failed === 'number') totalFailed += r.failed;
    } catch (err) {
      totalFailed += 1;
      const msg = err && err.message ? err.message : String(err);
      console.log(`FAIL [run ${rel}] ${msg}`);
      allFailures.push({ group: `run ${rel}`, message: msg });
      continue;
    }
  }

  if (!Array.isArray(results)) results = [];
  if (!Array.isArray(failures)) failures = [];

  // Print one line per assertion group.
  for (const g of results) {
    const name = g && g.group != null ? g.group : (g && g.name != null ? g.name : 'group');
    const passed = g && typeof g.passed === 'number' ? g.passed : (g && g.ok ? 1 : 0);
    const failed = g && typeof g.failed === 'number' ? g.failed : (g && g.ok === false ? 1 : 0);
    const groupFailed = failed > 0 || (Array.isArray(failures) && failures.some((f) => f && f.group === name));
    if (groupFailed) {
      totalFailed += 1;
      const f = failures.find((x) => x && x.group === name);
      const msg = f ? f.message : 'failed';
      console.log(`FAIL [${name}] ${msg}`);
    } else {
      totalPassed += 1;
      console.log(`PASS [${name}]`);
    }
  }

  // Any failures not tied to a printed group.
  for (const f of failures) {
    const name = f && f.group != null ? f.group : 'group';
    if (!results.some((g) => g && (g.group === name || g.name === name))) {
      totalFailed += 1;
      const msg = f && f.message ? f.message : String(f);
      console.log(`FAIL [${name}] ${msg}`);
      allFailures.push(f);
    }
  }
}

console.log(`PASS ${totalPassed} / FAIL ${totalFailed}`);
if (totalFailed > 0) process.exit(1);
