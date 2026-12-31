import { render } from '../js/ui/ledger.js';
import * as fmt from '../js/ui/format.js';
import { t as translate } from '../js/ui/i18n.js';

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

function check(cond, msg) { if (!cond) throw new Error(msg); }

const rows = [
  { id: 1, kind: 'buy', grams: 10, rate: 100, date: '2025-01-02' },
  { id: 2, kind: 'sell', grams: 4, rate: 120, date: '2025-01-03' },
];

function ctxFor(state) {
  return {
    state,
    lang: 'en',
    t: (k, vars) => translate(k, 'en', vars),
    fmt,
    drafts: { ledger: { add: { date: '', kind: 'buy', grams: '', rate: '' }, editingId: null, edit: null } },
  };
}

group('ledger TL cell classes and signs', () => {
  const html = render(ctxFor({ rows, plainDecimal: false }));
  check(html.includes('<td class="cell-num value-neg">-1,000.00 TL</td>'), 'buy TL cell is value-neg with signed text');
  check(html.includes('<td class="cell-num value-pos">+480.00 TL</td>'), 'sell TL cell is value-pos with signed text');
  check(!/class="cell-num"\s+value-/.test(html), 'no value class emitted outside the class attribute');
  check((html.match(/class="cell-num value-neg"/g) || []).length === 1, 'one buy TL cell');
  check((html.match(/class="cell-num value-pos"/g) || []).length === 1, 'one sell TL cell');
});

group('ledger summary signs from figures totals', () => {
  const figures = {
    totals: { gramsBought: 10, gramsSold: 4, gramsHeld: 6, totalCost: 1000, totalRevenue: 480 },
    heldCost: 600,
  };
  const html = render(ctxFor({ rows, figures, plainDecimal: false }));
  check((html.match(/class="stat-tile ledger-summary-item /g) || []).length === 3, 'three summary chips');
  check(html.includes('Cost -1,000.00 TL'), 'buy cost chip is negative');
  check(html.includes('Revenue +480.00 TL'), 'sell revenue chip is positive');
  check(html.includes('Cost -600.00 TL'), 'held cost chip is negative');
  check(!html.includes('+1,000.00 TL'), 'buy cost never shown with plus');
  check(!html.includes('+600.00 TL'), 'held cost never shown with plus');
});

group('ledger summary fallback without figures', () => {
  const html = render(ctxFor({ rows, plainDecimal: false }));
  check(html.includes('Cost -1,000.00 TL'), 'fallback buy cost is negative');
  check(html.includes('Revenue +480.00 TL'), 'fallback sell revenue is positive');
  check(!html.includes('+1,000.00 TL'), 'fallback buy cost never shown with plus');
});

group('ledger empty state', () => {
  const html = render(ctxFor({ rows: [], plainDecimal: false }));
  check(html.includes('data-screen="ledger"'), 'ledger screen root');
  check(html.includes('No entries yet'), 'empty message');
  check(!html.includes('data-row='), 'no data rows');
  check(!html.includes('class="ledger-summary"'), 'no summary strip when empty');
});

group('ledger summary tiles', () => {
  const figures = {
    totals: { gramsBought: 500, gramsSold: 250, gramsHeld: 250, totalCost: 50000, totalRevenue: 25000 },
    heldCost: 30000,
  };
  const html = render(ctxFor({ rows, figures, plainDecimal: false }));
  const tiles = html.match(/data-tile="(buy|sell|held)"/g) || [];
  check(tiles.join(',') === 'data-tile="buy",data-tile="sell",data-tile="held"', 'three tiles in order');
  const buyAt = html.indexOf('data-tile="buy"');
  const sellAt = html.indexOf('data-tile="sell"');
  const heldAt = html.indexOf('data-tile="held"');
  check(/value-neg/.test(html.slice(buyAt, sellAt)), 'buy TL has value-neg');
  check(/value-pos/.test(html.slice(sellAt, heldAt)), 'sell TL has value-pos');
  check(!/class="ledger-summary-item"/.test(html), 'no outer ledger-summary-item wrapper div');
  check((html.match(/class="stat-tile ledger-summary-item /g) || []).length === 3, 'three tile wrappers');
  check(html.includes('500.00 g'), 'buy grams');
  check(html.includes('-50,000.00 TL'), 'buy TL');
  check(html.includes('250.00 g'), 'sell grams');
  check(html.includes('+25,000.00 TL'), 'sell TL');
  check(html.includes('250.00 g'), 'held grams');
  check(html.includes('-30,000.00 TL'), 'held cost');
  const heldSlice = html.slice(heldAt, heldAt + 500);
  check(!/value-(pos|neg)/.test(heldSlice), 'held tile has no sign colour class');
  check((html.match(/class="tip-body"/g) || []).length >= 3, 'each tile has a tip body');
});
export { results, failures };
