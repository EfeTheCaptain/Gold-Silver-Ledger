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

const sw = readRel('../sw.js');

group('sw.js CACHE_NAME is silver-ledger-v7 (not v6)', () => {
  check(!sw.includes('silver-ledger-v4'), 'CACHE_NAME still references silver-ledger-v4');
  check(!sw.includes('silver-ledger-v5'), 'silver-ledger-v5 still present');
  check(!sw.includes('silver-ledger-v6'), 'silver-ledger-v6 still present');
  check(sw.includes('silver-ledger-v7'), 'silver-ledger-v7 missing');
});

group('sw.js PRECACHE lists the four new UI JS paths', () => {
  for (const p of ['/js/ui/data-view.js', '/js/ui/band-scale.js', '/js/ui/lot-register.js', '/js/ui/settings.js']) {
    check(sw.includes(`'${p}'`), 'PRECACHE missing ' + p);
  }
});

group('sw.js non-navigation handler fetches before caches.match', () => {
  const idx = sw.lastIndexOf('event.respondWith(');
  check(idx !== -1, 'non-navigation respondWith block not found');
  const tail = sw.slice(idx);
  const fetchIdx = tail.indexOf('fetch(');
  const matchIdx = tail.indexOf('caches.match(');
  check(fetchIdx !== -1, 'no fetch( call in non-navigation handler');
  check(matchIdx !== -1, 'no caches.match call in non-navigation handler');
  check(fetchIdx < matchIdx, 'first fetch( must come before first caches.match( inside the non-navigation handler');
});

group('sw.js /__ probe check stays before event.respondWith', () => {
  const probeIdx = sw.indexOf("url.pathname.startsWith('/__')");
  const respondIdx = sw.indexOf('event.respondWith(');
  check(probeIdx !== -1, "url.pathname.startsWith('/__') check missing");
  check(respondIdx !== -1, 'event.respondWith not found');
  check(probeIdx < respondIdx, '/__ probe check must appear before the first event.respondWith');
});

group('sw.js non-navigation handler returns 503 when neither fetch nor cache work', () => {
  check(sw.includes('status: 503'), '503 Response fallback missing');
});

export { results, failures };
