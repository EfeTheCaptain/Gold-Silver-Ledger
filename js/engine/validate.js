/**
 * js/engine/validate.js — entry rules for the silver ledger.
 *
 * Rules:
 *   - refuse oversell (sell grams > grams currently held)
 *   - refuse zero/negative rate
 *   - flag out-of-band rates (far outside the ledger's own rate range) as WARNING, not block
 *   - the `date` field never blocks or alters validation
 *
 * Pure: imports only js/engine/lofo.js, no browser globals.
 */

import { allocate } from './lofo.js';

function asLedger(input) {
  if (input == null) return null;
  if (Array.isArray(input)) return allocate(input);
  if (input && typeof input === 'object') {
    if (input.heldByBuy instanceof Map || Array.isArray(input.lots)) return input;
    if (Array.isArray(input.rows)) return allocate(input.rows);
  }
  return null;
}

function contextRows(context) {
  if (context == null) return [];
  if (Array.isArray(context)) return context;
  if (context && typeof context === 'object') {
    if (Array.isArray(context.rows)) return context.rows;
    if (context.ledger) return contextRows(context.ledger);
    if (context.heldByBuy instanceof Map && Array.isArray(context.rows)) return context.rows;
  }
  return [];
}

function contextLedger(context) {
  if (context == null) return null;
  if (Array.isArray(context)) return allocate(context);
  if (context && typeof context === 'object') {
    if (context.heldByBuy instanceof Map || Array.isArray(context.lots)) return context;
    if (Array.isArray(context.rows)) return allocate(context.rows);
    if (context.ledger) return contextLedger(context.ledger);
  }
  return null;
}

function rateRange(rows) {
  const rates = rows.map((r) => (r ? Number(r.rate) : NaN)).filter((n) => Number.isFinite(n));
  if (rates.length === 0) return null;
  return { min: Math.min(...rates), max: Math.max(...rates) };
}

export function validateEntry(entry, context, _options) {
  const errors = [];
  const warnings = [];
  const e = entry && typeof entry === 'object' ? entry : {};

  const kind = e.kind;
  if (kind !== 'buy' && kind !== 'sell') {
    errors.push('invalid kind: must be "buy" or "sell"');
  }

  const grams = Number(e.grams);
  if (!Number.isFinite(grams)) {
    errors.push('grams must be a finite number');
  } else if (grams < 0) {
    errors.push('grams must not be negative');
  }

  const rate = Number(e.rate);
  if (!Number.isFinite(rate)) {
    errors.push('rate must be a finite number');
  } else if (rate <= 0) {
    errors.push('rate must be greater than zero');
  }

  const rows = contextRows(context);
  const ledger = contextLedger(context);

  // Oversell check.
  if (kind === 'sell' && Number.isFinite(grams) && grams >= 0) {
    let held = ledger ? Number(ledger.gramsHeld) : NaN;
    if (!Number.isFinite(held)) {
      // Fall back: compute held from rows.
      try { held = allocate(rows).gramsHeld; } catch (err) { held = NaN; }
    }
    if (Number.isFinite(held) && grams > held + 1e-9) {
      errors.push(`oversell: selling ${grams} g exceeds held ${held} g`);
    }
  }

  // Out-of-band rate warning (not a block).
  const range = rateRange(rows);
  if (range && Number.isFinite(rate) && rate > 0) {
    const span = range.max - range.min;
    const half = span > 0 ? span * 0.5 : Math.max(range.min * 0.2, 1);
    const lower = range.min - half;
    const upper = range.max + half;
    if (rate < lower || rate > upper) {
      warnings.push(`rate ${rate} is outside the ledger's own rate range [${range.min}, ${range.max}]`);
    }
  }

  // date is intentionally ignored.

  const ok = errors.length === 0;
  return {
    ok,
    valid: ok,
    allowed: ok,
    blocked: !ok,
    errors,
    warnings,
    blocks: errors.slice(),
    blockingErrors: errors.slice(),
    reasons: errors.slice(),
    reason: errors.length ? errors.join('; ') : null,
  };
}

export { validateEntry as validate };
export { validateEntry as validateRow };
export { validateEntry as checkEntry };
export { validateEntry as validateLedgerEntry };
export { validateEntry as entryRules };
export default validateEntry;
