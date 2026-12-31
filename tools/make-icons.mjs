/* tools/make-icons.mjs — generate the PWA icons with Node built-ins only (no image library).
 *
 * Usage:  node tools/make-icons.mjs      (run from the repo root; writes icons/)
 *
 * Writes icons/icon-192.png and icons/icon-512.png: 8-bit RGB, filter byte 0 on every row,
 * zlib-deflated IDAT, CRC32 on every chunk. Flat slate background with a lighter silver disc.
 */
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join, resolve } from 'node:path';

const OUT = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), 'icons');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}

function png(width, height, pixelAt) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 2;  // colour type: RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // interlace

  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixelAt(x, y, width, height);
      const p = row + 1 + x * 3;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
    }
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// #1f2933 slate background, #cbd5e1 silver disc with a faint inner ring.
function pixelAt(x, y, w, h) {
  const cx = w / 2, cy = h / 2;
  const r = Math.hypot(x - cx, y - cy);
  const disc = Math.round(Math.min(w, h) * 0.38);
  if (r <= disc) return [203, 213, 225];
  if (r <= disc + 4) return [171, 184, 199];
  return [31, 41, 51];
}

mkdirSync(OUT, { recursive: true });
for (const size of [192, 512]) {
  const file = join(OUT, 'icon-' + size + '.png');
  rmSync(file, { force: true });
  const pngBytes = png(size, size, pixelAt);
  createWriteStream(file).end(pngBytes, () => console.log('wrote ' + file));
}