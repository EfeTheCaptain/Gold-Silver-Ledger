/**
 * js/import/xlsx-reader.js — map columns A–H of Sheet1 into ledger rows.
 *
 * Input: the SheetJS (vendor/xlsx.full.min.js, UMD) workbook object, or the raw
 * file/buffer read by `readXlsx`. Dates are optional and carried, never synthesised:
 * callers may pass `options.dates` (sheetRow -> ISO date); anything else stays undefined.
 *
 * Pure: no DOM, no fetch, no indexedDB. SheetJS must arrive as the `xlsx` argument
 * or as globalThis.XLSX — never imported statically (it is a UMD bundle).
 */

export const DEFAULT_DATES = Object.freeze({});

export function toNumberOrNull(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '') return null;
    const n = toNumberFromString(s);
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function toNumberFromString(s) {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  if (t === '') return null;
  const hasDot = t.includes('.');
  const hasComma = t.includes(',');
  if (hasDot && hasComma) {
    const lastComma = t.lastIndexOf(',');
    const lastDot = t.lastIndexOf('.');
    const decimalSep = lastComma > lastDot ? ',' : '.';
    const thousands = decimalSep === ',' ? '.' : ',';
    const cleaned = t.replaceAll(thousands, '').replace(decimalSep, '.');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  if (hasComma && /^\d{1,3}(,\d{3}){2,}$/.test(t)) {
    const n = Number(t.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function normalizeText(v) {
  return v === null || v === undefined ? '' : String(v);
}

function resolveXlsx(x) {
  if (x && typeof x === 'object' && x.utils && typeof x.read === 'function') return x;
  if (typeof globalThis !== 'undefined' && globalThis.XLSX && globalThis.XLSX.utils) {
    return globalThis.XLSX;
  }
  return null;
}

/**
 * Split the (XLSX, options) / (options) / (wb, XLSX, options) shapes into a real
 * SheetJS object and an options object. Never throws on a mis-ordered argument.
 */
function splitArgs(xlsx, options) {
  let XLSX = xlsx;
  let opts = options;
  const isXLSX = (v) => !!(v && typeof v === 'object' && v.utils && v.read);

  if (xlsx && typeof xlsx === 'object' && xlsx.Sheets && xlsx.SheetNames && !isXLSX(xlsx)) {
    // (workbook, options) — options may carry the SheetJS object instead.
    XLSX = isXLSX(options) ? options : null;
    opts = isXLSX(options) ? {} : (options || {});
  } else if (isXLSX(xlsx)) {
    opts = options || {};
  } else if (isXLSX(options)) {
    XLSX = options;
    opts = xlsx || {};
  } else if (xlsx && xlsx.XLSX && (xlsx.XLSX.utils || xlsx.XLSX.read)) {
    XLSX = xlsx.XLSX;
    opts = options || {};
  } else if (xlsx && typeof xlsx === 'object' && (xlsx.dates || xlsx.sheet || xlsx.sheetName || xlsx.columnMap || xlsx.portfolioId)) {
    XLSX = resolveXlsx(null);
    opts = xlsx;
  } else {
    XLSX = isXLSX(options) ? options : resolveXlsx(null);
    opts = xlsx || {};
  }

  XLSX = XLSX || resolveXlsx(null);
  return { XLSX, opts: opts || {} };
}

export function sheetNameOf(wb) {
  if (!wb || !wb.Sheets) return null;
  if (wb.Sheets['Sheet1']) return 'Sheet1';
  return wb.SheetNames && wb.SheetNames.length ? wb.SheetNames[0] : null;
}

function letterToNumber(letters) {
  let col = 0;
  for (const ch of letters) col = col * 26 + (ch.charCodeAt(0) - 64);
  return col;
}

function lastRowIndex(ws) {
  let max = 0;
  for (const key of Object.keys(ws || {})) {
    if (key.startsWith('!')) continue;
    const addr = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(key);
    if (!addr) continue;
    const r = Number(addr[2]) - 1;
    if (Number.isFinite(r) && r >= 0) max = Math.max(max, r);
  }
  return max;
}

function lastColIndex(ws) {
  let max = 0;
  for (const key of Object.keys(ws || {})) {
    if (key.startsWith('!')) continue;
    const addr = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(key);
    if (!addr) continue;
    const col = letterToNumber(addr[1]);
    if (col > 0) max = Math.max(max, col - 1);
  }
  return max;
}

/**
 * Build a 0-based range from the sheet's `!ref`, defensively:
 * a missing, malformed or degenerate range falls back to scanning the cells the
 * sheet actually holds, or a single cell. Never builds an Array with a bogus
 * length (decode_range on a bad string used to throw "Invalid array length").
 */
export function resolveRange(XLSX, ws) {
  const ref = ws && ws['!ref'];
  let range = null;
  if (ref && typeof ref === 'string' && !/^\s*$/.test(ref)) {
    try {
      range = XLSX.utils.decode_range(ref);
    } catch (err) {
      range = null;
    }
  }
  if (!range || !range.s || !range.e ||
      !Number.isInteger(range.s.r) || !Number.isInteger(range.s.c) ||
      !Number.isInteger(range.e.r) || !Number.isInteger(range.e.c) ||
      range.s.r < 0 || range.s.c < 0 || range.e.r < 0 || range.e.c < 0 ||
      range.e.r < range.s.r || range.e.c < range.s.c) {
    const safe = { s: { r: 0, c: 0 }, e: { r: Math.max(0, lastRowIndex(ws)), c: Math.max(0, lastColIndex(ws)) } };
    return safe;
  }
  if (range.e.r - range.s.r + 1 > 1e6 || range.e.c - range.s.c + 1 > 1e6) {
    return { s: { r: 0, c: 0 }, e: { r: Math.max(0, lastRowIndex(ws)), c: Math.max(0, lastColIndex(ws)) } };
  }
  return range;
}

function cellAt(ws, XLSX, r, c) {
  const addr = XLSX.utils.encode_cell({ r, c });
  const cell = ws[addr];
  return cell ? cell.v : null;
}

/**
 * Column-major read of the sheet's data rows. Header-aware: when row 1 names the
 * columns (the default A..H layout), it maps by header; otherwise plain A–H.
 * Returns rows in sheet order, skipping blanks, and throws on a row carrying
 * both a buy (col A) and a sell (col D) — never splitting a mixed row.
 */
export function parseWorksheet(ws, xlsx, options = {}) {
  // Tolerant dispatch, contract order (ws, XLSX, opts) first.
  let XLSX = xlsx;
  let opts = options;
  if (xlsx && typeof xlsx === 'object' && xlsx.utils && xlsx.read) {
    opts = options || {};
  } else if (options && options.utils && options.read) {
    XLSX = options;
    opts = xlsx || {};
  } else if (xlsx && typeof xlsx === 'object' && (xlsx.utils || xlsx.XLSX)) {
    XLSX = xlsx.XLSX || xlsx;
    opts = xlsx.options || options || {};
  } else {
    opts = xlsx || options || {};
  }
  if (!XLSX && typeof globalThis !== 'undefined' && globalThis.XLSX) XLSX = globalThis.XLSX;
  if (!XLSX || !XLSX.utils) throw new Error('xlsx-reader: SheetJS XLSX object is required');
  if (!ws) return [];

  const sheetRange = resolveRange(XLSX, ws);
  const dates = { ...DEFAULT_DATES, ...(opts.dates || {}) };
  const startRow = Math.max(0, sheetRange.s.r || 0);

  let columnIndex = {};
  let dataStartRow = startRow;

  const rowTexts = (r) => {
    const cells = [];
    for (let c = 0; c <= sheetRange.e.c; c++) cells.push(normalizeText(cellAt(ws, XLSX, r, c)));
    return cells;
  };

  // A header row is recognised by its words, not its position: a row names columns
  // when at least two non-numeric cells look like this ledger's headings. A row of
  // numbers never does, so a missing or differently placed header stays safe.
  const HEADER_HINTS = [
    /(ali[sş]|buy|purchase)/i,
    /sat[ıi]?[sş]/i,
    /(kalan)/i,
    /ak[ıi]ll[ıi]/i,
    /(^|\s)tl(\s|$)/i,
    /kur/i,
  ];
  const isNumericText = (s) => s !== '' && Number.isFinite(Number(s.trim().replace(',', '.')));
  const headerScore = (cells) => cells.reduce(
    (n, v) => (v !== '' && !isNumericText(v) && HEADER_HINTS.some((re) => re.test(v)) ? n + 1 : n), 0);

  let headerRow = -1;
  if (opts.header !== false) {
    const probeEnd = Math.min(sheetRange.e.r, startRow + 5);
    for (let r = startRow; r <= probeEnd; r++) {
      if (headerScore(rowTexts(r)) >= 2) { headerRow = r; break; }
    }
  }

  if (headerRow >= 0) {
    const headerEntries = [];
    const texts = rowTexts(headerRow);
    for (let c = 0; c < texts.length; c++) if (texts[c] !== '') headerEntries.push([c, texts[c]]);

    const resolve = (candidates, minCol = -1, maxCol = Infinity) => {
      for (const name of candidates) {
        if (opts.columnMap && opts.columnMap[name] != null) {
          const v = toNumberOrNull(opts.columnMap[name]);
          if (v != null) return v;
        }
        const want = String(name).trim().toLowerCase();
        const hit = headerEntries.find(([col, h]) => h.trim().toLowerCase() === want && col >= minCol && col <= maxCol);
        if (hit) return Number(hit[0]);
      }
      return -1;
    };
    // Buys: A grams / B rate. Sells: D grams / E rate (the sheet repeats "Kur" in B
    // and E, so each rate is resolved on its own side of the sell column).
    columnIndex.grams = resolve(['ALIŞ(gr)', 'ALIŞ', 'ALIS', 'Buy(gr)', 'Buy']);
    columnIndex.gramsSell = resolve(['SATIŞ(gr)', 'SATIŞ', 'SATIS', 'Sell(gr)', 'Sell']);
    const sellCol = columnIndex.gramsSell;
    columnIndex.rate = resolve(['Kur'], -1, sellCol > 0 ? sellCol - 1 : Infinity);
    columnIndex.rateSell = resolve(['Kur'], sellCol > 0 ? sellCol + 1 : -1);
    columnIndex.tl = resolve(['TL']);
    columnIndex.storedH = resolve(['Akıllı Gramaj', 'Akilli Gramaj']);
    dataStartRow = headerRow + 1;
  }

  const col = (name, fallback) => {
    const v = columnIndex[name];
    return v != null && v >= 0 ? v : fallback;
  };
  const cGrams = col('grams', 0);
  const cRate = col('rate', 1);
  const cSellGrams = col('gramsSell', 3);
  const cSellRate = col('rateSell', 4);
  const cStored = col('storedH', 7);

  const rows = [];
  for (let r = dataStartRow; r <= sheetRange.e.r; r++) {
    const sheetRow = r + 1;
    const a = toNumberOrNull(cellAt(ws, XLSX, r, cGrams));
    const b = toNumberOrNull(cellAt(ws, XLSX, r, cRate));
    const d = toNumberOrNull(cellAt(ws, XLSX, r, cSellGrams));
    const e = toNumberOrNull(cellAt(ws, XLSX, r, cSellRate));
    const h = toNumberOrNull(cellAt(ws, XLSX, r, cStored));

    const buy = a !== null && a !== 0;
    const sell = d !== null && d !== 0;
    if (!buy && !sell) continue;

    if (buy && sell) {
      throw new Error(`xlsx-reader: row ${sheetRow} carries both a buy (col A) and a sell (col D); not split — split the row yourself`);
    }

    const rate = buy ? b : e;
    const grams = buy ? a : d;
    const row = {
      sheetRow,
      kind: buy ? 'buy' : 'sell',
      grams,
      rate: rate === null ? 0 : rate,
      storedH: buy ? h : null,
      tl: grams * (rate === null ? 0 : rate),
    };
    const date = dates[sheetRow];
    if (date !== undefined && date !== null) row.date = date;
    rows.push(row);
  }
  return rows;
}

export function parseWorkbook(wb, xlsx, options = {}) {
  const { XLSX, opts } = splitArgs(xlsx, options);
  if (!XLSX || !XLSX.utils) throw new Error('xlsx-reader: SheetJS XLSX object is required');
  if (!wb || !wb.Sheets) return [];
  const sheetName = (opts.sheet || opts.sheetName) || sheetNameOf(wb);
  if (!sheetName) return [];
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error(`xlsx-reader: sheet "${sheetName}" not found`);
  return parseWorksheet(ws, XLSX, opts);
}

function isWorksheetShape(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  if (input.Sheets || input.SheetNames) return false;
  if (typeof input['!ref'] === 'string') return true;
  for (const key of Object.keys(input)) {
    if (/^[A-Z]{1,3}\d+$/.test(key)) return true;
  }
  return false;
}

export function readXlsx(input, arg1, arg2) {
  // Resolve (XLSX, opts) from the two trailing arguments regardless of order.
  let XLSX = null;
  let opts = {};

  const isXLSX = (v) => !!(v && typeof v === 'object' && v.utils && typeof v.read === 'function');
  const isOptions = (v) => !!(v && typeof v === 'object' && !isXLSX(v) && !isWorksheetShape(v) && !(v.Sheets || v.SheetNames));

  if (isXLSX(arg1)) { XLSX = arg1; opts = isOptions(arg2) ? arg2 : {}; }
  else if (isXLSX(arg2)) { XLSX = arg2; opts = isOptions(arg1) ? arg1 : {}; }
  else if (arg1 && typeof arg1 === 'object' && (arg1.Sheets || arg1.SheetNames)) {
    // (workbook, options) — workbook passed as arg1; XLSX missing
    XLSX = isXLSX(arg2) ? arg2 : resolveXlsx(null);
    opts = isOptions(arg2) ? {} : (arg2 || {});
  } else if (isOptions(arg1)) {
    opts = arg1;
    if (isOptions(arg2)) opts = { ...opts, ...arg2 };
  }
  if (arg1 && arg1.XLSX && isXLSX(arg1.XLSX)) XLSX = arg1.XLSX;

  XLSX = XLSX || resolveXlsx(null);
  if (!XLSX || typeof XLSX.read !== 'function') {
    throw new Error('xlsx-reader: SheetJS XLSX object is required (pass xlsx or expose global XLSX)');
  }

  // Bare worksheet → parse directly.
  if (isWorksheetShape(input)) {
    return parseWorksheet(input, XLSX, opts);
  }

  // Workbook → pick sheet.
  if (input && (input.Sheets || input.SheetNames)) {
    return parseWorkbook(input, XLSX, opts);
  }

  // Buffer / array / string → read into a workbook.
  let type = 'array';
  if (typeof input === 'string') type = 'string';
  else if (input instanceof ArrayBuffer) type = 'array';
  else if (typeof Uint8Array !== 'undefined' && input instanceof Uint8Array) type = 'array';
  else if (ArrayBuffer.isView(input)) type = 'array';
  else if (input && typeof input === 'object') type = 'buffer';

  const wb = XLSX.read(input, { type, cellDates: false });
  return parseWorkbook(wb, XLSX, opts);
}

export function parseXlsx(...args) {
  return readXlsx(...args);
}

export function importXlsx(...args) {
  return readXlsx(...args);
}

export function readWorkbook(...args) {
  return readXlsx(...args);
}

export function toNumberOrNullCoerce(v) {
  return toNumberOrNull(v);
}

export default readXlsx;