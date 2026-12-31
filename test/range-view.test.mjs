import { render } from '../js/ui/range-view.js';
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

const t = (k, vars) => translate(k, 'tr', vars);
const figures = {
  totals: { gramsHeld: 500 }, heldAvgRate: 110.25, breakEvenRate: 99.5,
  unrealisedAt: (r) => 500 * r - 60000, allInAt: (r) => 5000 + (500 * r - 60000),
};
const buckets = {
  low: { grams: 200, avgRate: 95.125, minRate: 85, maxRate: 102.5 },
  mid: { grams: 200, avgRate: 112.5, minRate: 102.5, maxRate: 122.5 },
  high: { grams: 100, avgRate: 132.5, minRate: 125, maxRate: 140 },
  sumEqualsHeld: true,
};
const baseState = (over) => ({ figures, buckets, bandEdge: 8,
  rate: { value: 98, provenance: 'typed' }, market: null, plainDecimal: false, ...over });
const ctx = (state) => ({ state, lang: 'tr', t, fmt, drafts: { range: { sliderRate: null } } });
const html = render(ctx(baseState()));

group('range view stat strip', () => {
  check(html.includes('data-stat-strip'), 'stat strip missing');
  check(html.includes('data-stat="held"'), 'held stat missing');
  check(html.includes('data-stat="avg"'), 'avg stat missing');
  check(html.includes('data-stat="breakEven"'), 'breakEven stat missing');
  check(html.includes('500,00 g'), 'held total grams missing');
});

group('range view explorer rows', () => {
  check(html.includes('data-result="rate"'), 'rate row missing');
  check(html.includes('data-result="held"'), 'held row missing');
  check(html.includes('data-result="allIn"'), 'allIn row missing');
  check(html.includes('Yalnızca önizleme, hiçbir şeyi değiştirmez.'), 'explore preview text missing');
  check(!html.includes('TL/g TL/g'), 'explorer rate row shows the unit once');
  const start = html.indexOf('class="explore"');
  const end = html.indexOf('class="card-row"');
  check(start >= 0 && end > start, 'explore slice bounds');
  const slice = html.slice(start, end);
  check(!slice.includes('Bağlam bilgisi; hedef değil'), 'breakEvenNote leaked into explorer');
});

group('range view markers', () => {
  const marketState = baseState({ market: { result: { value: 70.53, candidates: [{ value: 70.53, sourceId: 'x', attribution: 'src', updatedAt: '2026-12-20T00:00:00.000Z' }] } } });
  const htmlMarket = render(ctx(marketState));
  for (const key of ['ref', 'active', 'heldAvg', 'breakEven']) {
    const n = htmlMarket.split('data-marker="' + key + '"').length - 1;
    check(n === 1, key + ' marker count ' + n);
  }
  check(html.includes('Piyasa referansı yok.'), 'market missing note missing');
  check(!html.includes('data-marker="ref"'), 'ref marker should be absent without market');
});

group('range view tips have bodies', () => {
  const triggerRe = /<span class="tip( tip--end)?"[^>]*>/g;
  const triggers = [];
  let m;
  while ((m = triggerRe.exec(html)) !== null) triggers.push(m.index);
  const re = /<span class="tip-body"[^>]*>([^<]*)<\/span>/g;
  let bodyCount = 0;
  while ((m = re.exec(html)) !== null) {
    check(m[1].length > 0, 'empty tip body');
    bodyCount++;
  }
  check(bodyCount === triggers.length + 3, 'tip triggers ' + triggers.length + ' vs tip bodies ' + bodyCount);
});

group('range view keeps band-edge', () => {
  check(html.includes('id="band-edge"'), 'band-edge id missing');
  check(html.includes('data-action="band-edge"'), 'band-edge action missing');
});

group('range view round 4', () => {
  const degenState = baseState({ buckets: { ...buckets, high: { grams: 100, avgRate: 132.5, minRate: 132.5, maxRate: 132.5 } } });
  const htmlDeg = render(ctx(degenState));
  check(htmlDeg.includes('data-degenerate="true"'), 'degenerate flag missing');
  let m;
  const segRe = /<div class="rate-map-seg[^>]*>/g;
  let nSeg = 0;
  while ((m = segRe.exec(htmlDeg)) !== null) {
    check(!/width:0/.test(m[0]), 'degenerate seg must not contain width:0');
    nSeg++;
  }
  check(nSeg > 0, 'no rate-map-seg found');

  const ndState = baseState({ buckets: { ...buckets, low: { ...buckets.low, minRate: 107.63475, maxRate: 109.808 } } });
  const htmlNd = render(ctx(ndState));
  const wOf = (s) => { const mm = s.match(/width:\s*(\d+(?:\.\d+)?)/); return mm ? parseFloat(mm[1]) : 0; };
  const ndSegs = htmlNd.match(/<div class="rate-map-seg[^>]*>/g) || [];
  check(ndSegs.some((s) => wOf(s) > 0), 'rate-map-seg has no width > 0');
  check(htmlNd.includes('rate-map-avg'), 'rate-map-avg missing');
  const tipIdx = htmlNd.indexOf('tip-lane-low');
  check(tipIdx >= 0, 'tip-lane-low missing');
  const tipSeg = tipIdx >= 0 ? htmlNd.slice(tipIdx, tipIdx + 400) : '';
  check(tipSeg.includes('107,63'), 'tip body missing formatted min 107,63');
  check(tipSeg.includes('109,81'), 'tip body missing formatted max 109,81');

  check(!html.includes('rate-map-legend'), 'rate-map-legend leaked');
  check(!html.includes('data-rate-map-legend'), 'data-rate-map-legend leaked');
  check(!html.includes('share-legend'), 'share-legend leaked');
  check(!html.includes('data-share-legend'), 'data-share-legend leaked');

  const marketState = baseState({ market: { result: { value: 70.53, candidates: [{ value: 70.53, sourceId: 'x', attribution: 'src', updatedAt: '2026-12-20T00:00:00.000Z' }] } } });
  const htmlMarket = render(ctx(marketState));
  const nMarkBlocks = htmlMarket.split('data-marker="').length - 1;
  check(nMarkBlocks === 4, 'expected 4 rate-map-mark blocks, got ' + nMarkBlocks);
  for (const w of ['Piyasa', 'Kur', 'Ort.', 'Başabaş']) check(htmlMarket.includes(w), 'label word missing: ' + w);
  for (const blk of htmlMarket.split('data-marker="').slice(1)) check(blk.includes('rate-map-mark-label'), 'rate-map-mark-label missing');
  const tops = [...htmlMarket.matchAll(/top:\s*([^;"}]+)/g)].map((x) => x[1]);
  check(new Set(tops).size === tops.length, 'top values must be distinct');
  check(html.split('data-marker="').length - 1 === 3, 'expected 3 mark blocks without market');
  check(!html.includes('data-marker="ref"'), 'ref marker without market');

  const segMatches = [...html.matchAll(/<div class="share-seg[^>]*>([\s\S]*?)<\/div>/g)];
  check(segMatches.length > 0, 'no share-seg found');
  for (const sm of segMatches) {
    check(sm[1].includes('<span class="tip-body'), 'share-seg missing tip-body span');
    const tb = sm[1].match(/<span class="tip-body"[^>]*>([^<]+)<\/span>/);
    check(tb && tb[1].length > 0, 'empty share-seg tip body');
  }
  const sabIdx = html.indexOf('data-share-bar');
  check(sabIdx >= 0, 'data-share-bar missing');
  if (sabIdx >= 0) {
    const sabBlock = html.slice(sabIdx, sabIdx + 2000);
    check(!sabBlock.includes('<li>'), 'share bar contains <li>');
  }

  const crIdx = html.indexOf('class="card-row"');
  check(crIdx >= 0, 'card-row missing');
  if (crIdx >= 0) {
    const crBlock = html.slice(crIdx);
    check(crBlock.split('share-bar-wrap').length - 1 === 1, 'share-bar-wrap count must be 1');
    check(crBlock.split('gap-card').length - 1 === 1, 'gap-card count must be 1');
    check(!crBlock.includes('rate-map-legend'), 'rate-map-legend in card-row');
  }

  const emptyHighState = baseState({ buckets: { ...buckets, high: { grams: 0, avgRate: 0, minRate: null, maxRate: null } } });
  const htmlEmptyHigh = render(ctx(emptyHighState));
  check(!/rate-map-seg[^>]*data-band="high"/.test(htmlEmptyHigh), 'empty band must not render a segment or dot');
  check((htmlEmptyHigh.match(/<div class="rate-map-seg/g) || []).length === 2, 'empty band reduces segment count to 2');
  check((htmlEmptyHigh.match(/data-degenerate/g) || []).length === 0, 'empty band must not draw a degenerate dot');

  const ordered = [...htmlMarket.matchAll(/data-marker="([a-zA-Z]+)"[^>]*style="left:([\d.]+)%;top:([\d.]+)rem"/g)]
    .map((x) => ({ key: x[1], left: parseFloat(x[2]), top: parseFloat(x[3]) }));
  check(ordered.length === 4, 'ordered marks expected 4');
  check(ordered.every((o, i) => i === 0 || o.top > ordered[i - 1].top), 'mark tops must increase');
  check(ordered.every((o, i) => i === 0 || o.left >= ordered[i - 1].left), 'marks must be sorted by ascending position');

  const tieState = baseState({
    rate: { value: 70.53, provenance: 'typed' },
    market: { result: { value: 70.53, candidates: [{ value: 70.53, sourceId: 'x', attribution: 'src', updatedAt: '2026-12-20T00:00:00.000Z' }] } },
  });
  const htmlTie = render(ctx(tieState));
  check(htmlTie.indexOf('data-marker="ref"') < htmlTie.indexOf('data-marker="active"'), 'tie order must be ref before active');

  const endState = baseState({ rate: { value: 138, provenance: 'typed' } });
  const htmlEnd = render(ctx(endState));
  check(htmlEnd.includes('rate-map-mark--end'), 'rate 138 must set rate-map-mark--end');
});

export { results, failures };
