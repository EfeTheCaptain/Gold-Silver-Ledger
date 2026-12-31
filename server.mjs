/* server.mjs — static file server for Gold-Silver Ledger (local-only, dependency-free).
 *
 * The app is ES modules: they will not load over file://, so this replaces tools/serve.mjs
 * for double-click use. Serves the folder this file sits in (repo root) on 127.0.0.1:8080.
 *
 * Usage:  node server.mjs [port]        (default 8080)
 *
 * Exit codes: 0 ok, 1 other error, 3 port already in use.
 */
import { createServer } from 'node:http';
import { readdir, readFile, stat } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2] || 8080);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const IDENTITY = { app: 'silver-ledger', version: '3' };

// --- Sheet file helpers ---

const SHEET_EXTS = ['.xlsx', '.xls', '.csv'];

export function pickSheetFile(names) {
  const candidates = (Array.isArray(names) ? names : [])
    .filter((n) => typeof n === 'string' && n.length > 0)
    .filter((n) => !n.startsWith('~$') && !n.startsWith('.') && n !== 'silver-ledger' && !n.startsWith('silver-ledger'))
    .filter((n) => SHEET_EXTS.some((ext) => n.toLowerCase().endsWith(ext)));
  if (candidates.length === 0) return null;
  const matching = candidates.filter((n) => {
    const low = n.toLowerCase();
    return low.includes('gümüş') || low.includes('gumus') || low.includes('satış') || low.includes('satis');
  });
  const pool = matching.length > 0 ? matching : candidates;
  return [...pool].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[0];
}

export async function findSheetFile(dir = ROOT) {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    const names = entries.filter((e) => e.isFile()).map((e) => e.name);
    return pickSheetFile(names);
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/__silver' && req.method === 'GET') {
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(JSON.stringify({ ...IDENTITY, port: PORT, pid: process.pid }));
      return;
    }
    if (url.pathname === '/__sheet' && req.method === 'GET') {
      const name = await findSheetFile(ROOT);
      let size = null;
      if (name) {
        try {
          size = (await stat(join(ROOT, name))).size;
        } catch {
          size = null;
        }
      }
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(JSON.stringify({ name, size }));
      return;
    }
    if (url.pathname === '/__sheet/file' && req.method === 'GET') {
      const name = await findSheetFile(ROOT);
      if (!name) {
        res.writeHead(404, {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
        });
        return res.end('not found');
      }
      const file = join(ROOT, name);
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(body);
      return;
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const safe = normalize(rel).replace(/^([.][.][/\\])+/, '');
    const file = join(ROOT, safe);
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('forbidden');
    }
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
});

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return import.meta.url === pathToFileURL(process.argv[1]).href;
  }
})();
if (isMain) {
  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.log('port ' + PORT + ' already in use');
      process.exit(3);
    }
    console.log('server error: ' + (err && err.message ? err.message : String(err)));
    process.exit(1);
  });

  server.listen(PORT, '127.0.0.1', () => {
    console.log('Gold-Silver Ledger: serving ' + ROOT + ' on http://localhost:' + PORT);
  });
}