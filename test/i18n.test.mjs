import { LANGS, DICT, t, createI18n, keysOf } from '../js/ui/i18n.js';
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

function check(cond, msg) { if (!cond) throw new Error(msg); }

const CONTRACT_KEYS = [
  // Shell/nav
  'app.title', 'nav.range', 'nav.dashboard', 'nav.ledger', 'nav.data',
  'common.cancel', 'common.save', 'common.delete', 'common.edit', 'common.add',
  'common.close', 'common.none',
  // Rate box
  'rate.title', 'rate.yourRate', 'rate.reference', 'rate.provenance.typed',
  'rate.provenance.fetched', 'rate.provenance.none', 'rate.age', 'rate.ageUnknown',
  'rate.stale.title', 'rate.stale.title.none', 'rate.stale.reason.none', 'rate.stale.reason.age',
  'rate.stale.reason.ageUnknown', 'rate.stale.reason.drift',
  'rate.stale.useReference', 'rate.refresh', 'rate.loading', 'rate.unavailable',
  'rate.source', 'rate.updated', 'rate.value', 'rate.sourceStaleFlag', 'rate.delayMinutes',
  'rate.crosscheck.agree', 'rate.crosscheck.disagree', 'rate.crosscheck.single',
  'rate.fallback.note', 'rate.useThis',
  // Dashboard
  'dash.title', 'dash.realised', 'dash.unrealised', 'dash.allIn', 'dash.atRate',
  'dash.savedRate', 'dash.definition.realised', 'dash.definition.unrealised',
  'dash.definition.allIn', 'dash.needRate', 'dash.heldGrams',
  'dash.totalsTitle', 'dash.totalsBought', 'dash.totalsSold', 'dash.totalsHeld',
  'dash.totalsCost', 'dash.totalsRevenue', 'dash.totalsHeldCost',
  'dash.avgBuyAll', 'dash.avgBuyAllNote', 'dash.lotsTitle', 'dash.lotsCount',
  'dash.lotsNote', 'dash.lots.band', 'dash.lots.bought', 'dash.lots.consumed',
  'dash.lots.held', 'dash.lots.heldCost',
  // Range
  'range.title', 'range.chartTitle', 'range.bandEdge', 'range.low', 'range.mid', 'range.high',
  'range.grams', 'range.avgRate', 'range.heldAvg', 'range.heldAvgNote',
  'range.breakEven', 'range.breakEvenNote', 'range.heldTotal', 'range.invariantOk',
  'range.invariantFail', 'range.sliderTitle', 'range.sliderCaption',
  'range.shareTitle', 'range.gapTitle', 'range.mark.active', 'range.exploreAt',
  'range.exploreUnrealised', 'range.exploreUnrealisedDef', 'range.bandEdgeTip',
  'range.bandTip', 'range.gapChip', 'range.gapTip', 'range.markActiveTip',
  'range.markRefTip', 'range.empty',
  // Ledger
  'ledger.title', 'ledger.empty', 'ledger.emptyHint', 'ledger.col.date', 'ledger.col.kind',
  'ledger.col.grams', 'ledger.col.rate', 'ledger.col.tl', 'ledger.kind.buy',
  'ledger.kind.sell', 'ledger.moveUp', 'ledger.moveDown', 'ledger.addTitle',
  'ledger.editTitle', 'ledger.field.date', 'ledger.field.dateHint', 'ledger.reorderNote',
  'ledger.summary.buy', 'ledger.summary.sell', 'ledger.summary.held', 'ledger.tlNote',
  // Data
  'data.title', 'data.hint', 'data.import', 'data.fromFolder', 'data.folderNone', 'data.folderRestart', 'data.exportXlsx', 'data.exportCsv', 'data.exportJson',
  'data.importConfirm', 'data.importApply', 'data.importNothing', 'data.imported',
  'data.saved', 'data.saving', 'data.storageError', 'data.about', 'data.aboutText',
  'data.licenseNote',
  // State / footer
  'state.status.imported', 'state.editRow.idRequired', 'state.deleteRow.idRequired',
  'state.reorder.allRowsRequired', 'footer.langLabel', 'footer.plainDecimal',
  'footer.plainDecimalHint',
  // V1 new keys (SPEC §12.10)
  'settings.open', 'settings.textSize', 'settings.size.small', 'settings.size.medium', 'settings.size.large', 'settings.size.xl', 'settings.textSizeTip',
  'explore.preview', 'explore.rowRate', 'explore.rowHeld', 'explore.rowAllIn',
  'ledger.tile.buy', 'ledger.tile.sell', 'ledger.tile.held', 'range.marketMissing',
  'tip.stat.held', 'tip.stat.avg', 'tip.stat.breakEven',
  'tip.explore.slider', 'tip.explore.rate', 'tip.explore.held', 'tip.explore.allIn',
  'tip.map.lane', 'tip.settings.size',
  // V8 (round 4) new keys: the four rate-map mark labels
  'mark.short.ref', 'mark.short.active', 'mark.short.heldAvg', 'mark.short.breakEven',
  // Round 5 tabs lane: metal tabs + data/ledger hints
  'metal.label', 'metal.silver', 'metal.gold', 'metal.switchTip', 'data.activeMetal', 'gold.emptyHint',
  // Round 6: settings source/API controls
  'settings.marketSource', 'settings.source.auto', 'settings.apiOptional', 'settings.sourceNote'
];

group('LANGS', () => {
  check(Array.isArray(LANGS) && LANGS.length === 2 && LANGS[0] === 'tr' && LANGS[1] === 'en', 'LANGS must be [tr, en]');
  check(DICT && typeof DICT === 'object', 'DICT must be an object');
});

group('dict key sets identical', () => {
  const trKeys = Object.keys(DICT.tr);
  const enKeys = Object.keys(DICT.en);
  check(trKeys.length === enKeys.length, `key count differs: tr=${trKeys.length} en=${enKeys.length}`);
  check(JSON.stringify(trKeys.slice().sort()) === JSON.stringify(enKeys.slice().sort()), 'key sets differ');
  for (const k of trKeys) {
    check(typeof DICT.tr[k] === 'string' && DICT.tr[k].length > 0, `tr empty value: ${k}`);
    check(typeof DICT.en[k] === 'string' && DICT.en[k].length > 0, `en empty value: ${k}`);
  }
});

group('contract keys present in both', () => {
  check(CONTRACT_KEYS.length === Object.keys(DICT.tr).length, 'contract key list length mismatch');
  check(CONTRACT_KEYS.length === Object.keys(DICT.en).length, 'contract key list length mismatch en');
  for (const k of CONTRACT_KEYS) {
    check(Object.prototype.hasOwnProperty.call(DICT.tr, k), `missing in tr: ${k}`);
    check(Object.prototype.hasOwnProperty.call(DICT.en, k), `missing in en: ${k}`);
  }
});

group('t interpolation', () => {
  const out = t('rate.age', 'tr', { age: '3 gün' });
  check(out === '3 gün', `rate.age tr interpolation: ${out}`);
  check(!out.includes('{') && !out.includes('}'), 'braces left after interpolation');
  check(t('rate.age', 'en', { age: '3 days' }) === '3 days', 'rate.age en interpolation');
});

group('missing key', () => {
  check(t('missing.key') === '!missing.key!', `t default: ${t('missing.key')}`);
  check(t('missing.key', 'en') === '!missing.key!', `t en: ${t('missing.key', 'en')}`);
});

group('keysOf', () => {
  check(keysOf('tr').length === Object.keys(DICT.tr).length, 'keysOf tr length');
  check(JSON.stringify(keysOf('tr')) === JSON.stringify(Object.keys(DICT.tr)), 'keysOf tr mismatch');
  check(JSON.stringify(keysOf('en')) === JSON.stringify(Object.keys(DICT.en)), 'keysOf en mismatch');
});

group('createI18n setLang', () => {
  const i18n = createI18n('tr');
  check(i18n.lang() === 'tr', 'initial lang');
  check(i18n.t('app.title') === DICT.tr['app.title'], 'i18n t default lang');
  const calls = [];
  const off = i18n.onChange(function (lang) { calls.push(lang); });
  i18n.setLang('en');
  check(i18n.lang() === 'en', 'lang after setLang');
  check(i18n.t('app.title') === DICT.en['app.title'], 't after setLang uses en');
  check(calls.length === 1, 'onChange fired once');
  check(t('app.title') === DICT.tr['app.title'], 't default still tr');
  i18n.setLang('en');
  check(calls.length === 1, 'setLang same lang is a no-op');
  i18n.setLang('tr');
  check(calls.length === 2, 'onChange fired for tr too');
  off();
});

group('exact TR/EN values from SPEC §11.6', () => {
  const eq = (k, lang, want) => {
    const got = t(k, lang);
    check(got === want, `${k} ${lang} = ${JSON.stringify(got)}`);
  };
  eq('rate.yourRate', 'tr', 'Kendi Kurun'); eq('rate.yourRate', 'en', 'Your Own Rate');
  eq('rate.reference', 'tr', 'Piyasa Referansı'); eq('rate.reference', 'en', 'Market Reference');
  eq('rate.provenance.typed', 'tr', 'Elle Girildi'); eq('rate.provenance.typed', 'en', 'Typed By You');
  eq('rate.provenance.fetched', 'tr', 'Piyasadan Alındı'); eq('rate.provenance.fetched', 'en', 'Fetched From Market');
  eq('rate.stale.title', 'tr', 'Eskimiş Kur'); eq('rate.stale.title', 'en', 'Stale Rate');
  eq('rate.stale.title.none', 'tr', 'Kur Girilmedi'); eq('rate.stale.title.none', 'en', 'No Rate Yet');
  eq('rate.stale.useReference', 'tr', 'Piyasa Referansını Kullan'); eq('rate.stale.useReference', 'en', 'Use the Market Reference');
  eq('rate.useThis', 'tr', 'Bunu Kullan'); eq('rate.useThis', 'en', 'Use This');
  eq('rate.crosscheck.agree', 'tr', 'İki Kaynak Uyuşuyor'); eq('rate.crosscheck.agree', 'en', 'Two Sources Agree');
  eq('rate.crosscheck.disagree', 'tr', 'Kaynaklar Uyuşmuyor'); eq('rate.crosscheck.disagree', 'en', 'Sources Disagree');
  eq('rate.crosscheck.single', 'tr', 'Tek Kaynak'); eq('rate.crosscheck.single', 'en', 'Single Source');
  eq('dash.unrealised', 'tr', 'Bekleyen Gramın Aktif Kurdaki Değeri');
  eq('dash.unrealised', 'en', 'Held Grams Valued at the Active Rate');
  eq('dash.allIn', 'tr', 'Toplam'); eq('dash.allIn', 'en', 'All-In');
  eq('dash.atRate', 'tr', 'Aktif Kur: {rate}'); eq('dash.atRate', 'en', 'At the Active Rate: {rate}');
  eq('dash.savedRate', 'tr', 'Kayıtlı Kur: {rate} ({when})');
  eq('dash.savedRate', 'en', 'At Your Saved Rate: {rate} ({when})');
  eq('dash.definition.unrealised', 'tr', 'Mevcut Gram × Aktif Kur − Yapılan Maliyet');
  eq('dash.definition.unrealised', 'en', 'Held Grams × Active Rate − Held Cost');
  eq('dash.definition.allIn', 'tr', 'Gerçekleşen + Bekleyen Değer');
  eq('dash.definition.allIn', 'en', 'Realised + Held Value');
  eq('range.bandEdge', 'tr', 'Bant Sınırı (±TL/g)'); eq('range.bandEdge', 'en', 'Band Edge (±TL/g)');
  eq('range.avgRate', 'tr', 'Ortalama Kur'); eq('range.avgRate', 'en', 'Average Rate');
  eq('range.heldAvg', 'tr', 'Bekleyen Ortalama Kur'); eq('range.heldAvg', 'en', 'Held Average Rate');
  eq('range.breakEven', 'tr', 'Başabaş Kur'); eq('range.breakEven', 'en', 'Break-Even Rate');
  eq('range.heldTotal', 'tr', 'Bekleyen Toplam'); eq('range.heldTotal', 'en', 'Held Total');
  eq('range.invariantOk', 'tr', 'Toplamlar Tutuyor'); eq('range.invariantOk', 'en', 'Totals Match');
  eq('range.invariantFail', 'tr', 'Toplamlar Tutmuyor'); eq('range.invariantFail', 'en', 'Totals Do Not Match');
  eq('ledger.moveUp', 'tr', 'Yukarı Taşı'); eq('ledger.moveUp', 'en', 'Move Up');
  eq('ledger.moveDown', 'tr', 'Aşağı Taşı'); eq('ledger.moveDown', 'en', 'Move Down');
  eq('ledger.addTitle', 'tr', 'Kayıt Ekle'); eq('ledger.addTitle', 'en', 'Add Entry');
  eq('ledger.editTitle', 'tr', 'Kaydı Düzenle'); eq('ledger.editTitle', 'en', 'Edit Entry');
  eq('ledger.field.date', 'tr', 'Tarih (Opsiyonel)'); eq('ledger.field.date', 'en', 'Date (Optional)');
  eq('data.import', 'tr', 'XLSX İçe Aktar'); eq('data.import', 'en', 'Import XLSX');
  eq('data.fromFolder', 'tr', 'Klasördeki XLSX Dosyasını Yükle');
  eq('data.fromFolder', 'en', 'Load the XLSX from This Folder');
  eq('data.exportXlsx', 'en', 'Download XLSX');
  eq('data.importConfirm', 'tr', 'İçe Aktarmayı Onayla'); eq('data.importConfirm', 'en', 'Confirm Import');
  eq('data.importNothing', 'tr', 'Değişiklik Yok'); eq('data.importNothing', 'en', 'No Changes');
  eq('footer.plainDecimal', 'tr', 'Düz Ondalık'); eq('footer.plainDecimal', 'en', 'Plain Decimal');
});

group('new keys templates and captions', () => {
  const eq = (k, lang, want) => check(t(k, lang) === want, `${k} ${lang} = ${JSON.stringify(t(k, lang))}`);
  eq('range.chartTitle', 'tr', 'Kur Haritası'); eq('range.chartTitle', 'en', 'Rate Map');
  eq('range.shareTitle', 'tr', 'Gram Dağılımı'); eq('range.shareTitle', 'en', 'Gram Distribution');
  eq('range.gapTitle', 'tr', 'Piyasa Referansına Uzaklık'); eq('range.gapTitle', 'en', 'Distance to Market Reference');
  eq('range.mark.active', 'tr', 'Aktif Kur'); eq('range.mark.active', 'en', 'Active Rate');
  eq('range.exploreAt', 'tr', 'Kur: {rate}'); eq('range.exploreAt', 'en', 'Rate: {rate}');
  eq('range.exploreUnrealised', 'tr', 'Bekleyen Değer'); eq('range.exploreUnrealised', 'en', 'Held Value');
  eq('range.exploreUnrealisedDef', 'tr', 'Elimizdeki gramı bu kurla çarpar, yapılan maliyeti çıkarırız.');
  eq('range.exploreUnrealisedDef', 'en', 'We multiply your held grams by this rate, then subtract the held cost.');
  eq('dash.totalsTitle', 'tr', 'Toplamlar'); eq('dash.totalsTitle', 'en', 'Totals');
  eq('dash.totalsBought', 'tr', 'Toplam Alım'); eq('dash.totalsBought', 'en', 'Total Bought');
  eq('dash.totalsSold', 'tr', 'Toplam Satış'); eq('dash.totalsSold', 'en', 'Total Sold');
  eq('dash.totalsHeld', 'tr', 'Bekleyen Gram'); eq('dash.totalsHeld', 'en', 'Held Grams');
  eq('dash.totalsCost', 'tr', 'Maliyet: {tl}'); eq('dash.totalsCost', 'en', 'Cost: {tl}');
  eq('dash.totalsRevenue', 'tr', 'Hasılat: {tl}'); eq('dash.totalsRevenue', 'en', 'Revenue: {tl}');
  eq('dash.totalsHeldCost', 'tr', 'Yapılan Maliyet: {tl}'); eq('dash.totalsHeldCost', 'en', 'Held Cost: {tl}');
  eq('dash.avgBuyAll', 'tr', 'Genel Alım Ortalaması'); eq('dash.avgBuyAll', 'en', 'Overall Average Buy');
  eq('dash.lotsTitle', 'tr', 'Lot Kaydı'); eq('dash.lotsTitle', 'en', 'Lot Register');
  eq('dash.lots.band', 'tr', 'Bant'); eq('dash.lots.band', 'en', 'Band');
  eq('dash.lots.bought', 'tr', 'Alınan'); eq('dash.lots.bought', 'en', 'Bought');
  eq('dash.lots.consumed', 'tr', 'Tüketilen'); eq('dash.lots.consumed', 'en', 'Consumed');
  eq('dash.lots.held', 'tr', 'Kalan'); eq('dash.lots.held', 'en', 'Held');
  eq('dash.lots.heldCost', 'tr', 'Kalan Maliyet'); eq('dash.lots.heldCost', 'en', 'Held Cost');
  eq('ledger.summary.buy', 'tr', 'Alım ({count}): {grams} · Maliyet {tl}');
  eq('ledger.summary.buy', 'en', 'Buys ({count}): {grams} · Cost {tl}');
  eq('ledger.summary.sell', 'tr', 'Satış ({count}): {grams} · Hasılat {tl}');
  eq('ledger.summary.sell', 'en', 'Sells ({count}): {grams} · Revenue {tl}');
  eq('ledger.summary.held', 'tr', 'Bekleyen: {grams} · Maliyet {cost}');
  eq('ledger.summary.held', 'en', 'Held: {grams} · Cost {cost}');
  eq('range.bandEdgeTip', 'tr', 'Bekleyen gramlar alım kuruna göre bölünür: bekleyen ortalama kurun ±{edge} TL/g içi Orta, altı Düşük, üstü Yüksek bant.');
  eq('range.bandEdgeTip', 'en', 'Held grams are split by purchase rate: within ±{edge} TL/g of the held average rate is Mid, below it Low, and above it High.');
  eq('range.bandTip', 'tr', 'Bu banttaki gramların ortalama alım kuru {avg}; bekleyen miktar {grams} (toplam bekleyenin {share} kadarı).');
  eq('range.bandTip', 'en', 'Held grams in this band have an average purchase rate of {avg} and total {grams} ({share} of all held grams).');
  eq('range.gapChip', 'tr', '{band}: {pct}'); eq('range.gapChip', 'en', '{band}: {pct}');
  eq('range.gapTip', 'tr', 'Bu bandın ortalama alım kuru {avg}, piyasa referansı {ref}; fark {pct}. Piyasa referansı hiçbir kâr hesabına girmez.');
  eq('range.gapTip', 'en', "This band's average purchase rate is {avg}, the market reference is {ref}; the difference is {pct}. The market reference never feeds any profit figure.");
  eq('range.markActiveTip', 'tr', 'Senin girdiğin veya piyasadan aldığın kur; kâr rakamları bu kur ile hesaplanır.');
  eq('range.markActiveTip', 'en', 'The rate you typed or took from the market; profit figures are computed with this rate.');
  eq('range.markRefTip', 'tr', 'Bilgi amaçlı piyasa referansı: {value}. Kaynak: {source}. Güncelleme: {updated}. Hiçbir kâr hesabına girmez.');
  eq('range.markRefTip', 'en', 'Informational market reference: {value}. Source: {source}. Updated: {updated}. Never feeds any profit figure.');
  eq('range.sliderTitle', 'tr', 'Kur Keşfi'); eq('range.sliderTitle', 'en', 'Rate Explorer');
  eq('range.sliderCaption', 'tr', 'Sürüklediğin kura göre bekleyen değer ve toplam sonuç hesaplanır; bu çubuk aktif kuru değiştirmez.');
  eq('range.sliderCaption', 'en', 'Drag the slider to compute held value and all-in result at that rate; this slider does not change the active rate.');
  eq('dash.avgBuyAllNote', 'tr', 'Tüm alımların ağırlıklı ortalamasıdır; bekleyen ortalama ile farklıdır.');
  eq('dash.avgBuyAllNote', 'en', 'Weighted average of all purchases; differs from the held average.');
  eq('dash.lotsCount', 'tr', '{total} lotun {held} tanesinde hâlâ gram var.');
  eq('dash.lotsCount', 'en', '{held} of {total} lots still hold grams.');
  eq('dash.lotsNote', 'tr', 'Lotlar en ucuzdan pahalıya sıralıdır; yeni bir satış önce en ucuz lotlardan düşer (LOFO).');
  eq('dash.lotsNote', 'en', 'Lots are ordered cheapest first; a new sale consumes the cheapest lots first (LOFO).');
  eq('ledger.tlNote', 'tr', 'TL sütunu satır tutarıdır: alımda ödenen (eksi), satışta elde edilen (artı).');
  eq('ledger.tlNote', 'en', 'The TL column is the row amount: paid out on a buy (minus), received on a sale (plus).');
  eq('data.hint', 'tr', 'İçe aktarma, dışa aktarma ve uygulama bilgileri bu ekrandadır.');
  eq('data.hint', 'en', 'Import, export and app information live on this screen.');
  eq('footer.plainDecimalHint', 'tr', 'Sayıları 1.234,56 yerine 1234.56 biçiminde yazar.');
  eq('footer.plainDecimalHint', 'en', 'Writes numbers as 1234.56 instead of 1,234.56.');
});

group('sentence-case keys unchanged from pre-U1', () => {
  const unchanged = [
    ['rate.stale.reason.none', 'tr', 'Henüz kur girilmedi'], ['rate.stale.reason.none', 'en', 'No rate entered yet'],
    ['rate.stale.reason.age', 'tr', '24 saatten eski'], ['rate.stale.reason.age', 'en', 'Older than 24 hours'],
    ['rate.stale.reason.ageUnknown', 'tr', 'Girilme zamanı bilinmiyor'], ['rate.stale.reason.ageUnknown', 'en', 'Entry time unknown'],
    ['rate.stale.reason.drift', 'tr', "Piyasa referansından %10'dan fazla uzak"], ['rate.stale.reason.drift', 'en', 'More than 10% away from the market reference'],
    ['rate.unavailable', 'tr', 'Piyasa referansı şu an alınamıyor'], ['rate.unavailable', 'en', 'Market reference unavailable right now'],
    ['rate.fallback.note', 'tr', 'Yedek kaynak kullanıldı'], ['rate.fallback.note', 'en', 'Fallback source used'],
    ['dash.needRate', 'tr', 'Bir kur gir veya piyasa referansını kullan'], ['dash.needRate', 'en', 'Enter a rate or use the market reference'],
    ['dash.definition.realised', 'tr', 'Satışlardan netleşen TL'], ['dash.definition.realised', 'en', 'TL from completed sales'],
    ['range.heldAvgNote', 'tr', 'Bekleyen gramların ortalama maliyeti; kâr eşiği değil'],
    ['range.heldAvgNote', 'en', 'Average cost of held grams; not a profit threshold'],
    ['range.breakEvenNote', 'tr', 'Bağlam bilgisi; hedef değil'], ['range.breakEvenNote', 'en', 'Context only; not a target'],
    ['range.empty', 'tr', 'Henüz kayıt yok'], ['range.empty', 'en', 'No entries yet'],
    ['ledger.empty', 'tr', 'Henüz kayıt yok'], ['ledger.empty', 'en', 'No entries yet'],
    ['ledger.emptyHint', 'tr', 'Bu klasörde bir XLSX varsa açılışta kendiliğinden yüklenir; yoksa VERİ ekranından seç.'],
    ['ledger.emptyHint', 'en', 'If a spreadsheet is in this folder it loads on start by itself; otherwise pick it on the Data screen.'],
    ['ledger.reorderNote', 'tr', 'Sıralama yalnızca görünümü değiştirir; hiçbir rakamı etkilemez'],
    ['ledger.reorderNote', 'en', 'Reordering changes only the display order; no figure changes'],
    ['ledger.field.dateHint', 'tr', 'İsteğe bağlı; hiçbir hesabı etkilemez'],
    ['ledger.field.dateHint', 'en', 'Optional; never changes any figure'],
    ['data.aboutText', 'tr', 'Tek portföy, bu cihazda saklanır. Piyasa referansı yalnızca bilgi amaçlıdır ve hiçbir kâr rakamına girmez.'],
    ['data.aboutText', 'en', 'Single portfolio, stored on this device. The market reference is information only and never feeds any profit figure.'],
    ['data.folderNone', 'tr', 'Uygulama klasöründe XLSX bulunamadı'],
    ['data.folderNone', 'en', 'No XLSX file found in the app folder'],
    ['data.folderRestart', 'tr', 'Klasör sunucusu eski sürüm olabilir; sunucu penceresini kapatıp uygulamayı yeniden başlat.'],
    ['data.folderRestart', 'en', 'The folder server may be out of date; close its window and start the app again.'],
    ['range.heldAvgNote'], ['range.breakEvenNote'], ['dash.needRate'], ['rate.stale.reason.age'],
    ['data.aboutText'], ['ledger.reorderNote']
  ];
  for (const row of unchanged) {
    if (typeof row[2] === 'string') check(t(row[0], row[1]) === row[2], `${row[0]} ${row[1]} = ${JSON.stringify(t(row[0], row[1]))}`);
  }
});

group('new-key value shape and safety', () => {
  const newKeys = new Set([
    'range.chartTitle', 'range.shareTitle', 'range.gapTitle', 'range.mark.active', 'range.exploreAt',
    'range.exploreUnrealised', 'range.exploreUnrealisedDef', 'dash.totalsTitle', 'dash.totalsBought',
    'dash.totalsSold', 'dash.totalsHeld', 'dash.totalsCost', 'dash.totalsRevenue', 'dash.totalsHeldCost',
    'dash.avgBuyAll', 'dash.lotsTitle', 'dash.lots.band', 'dash.lots.bought', 'dash.lots.consumed',
    'dash.lots.held', 'dash.lots.heldCost', 'ledger.summary.buy', 'ledger.summary.sell', 'ledger.summary.held',
    'range.bandEdgeTip', 'range.bandTip', 'range.gapChip', 'range.gapTip', 'range.markActiveTip',
    'range.markRefTip', 'range.sliderTitle', 'range.sliderCaption', 'dash.avgBuyAllNote', 'dash.lotsCount',
    'dash.lotsNote', 'ledger.tlNote', 'data.hint', 'footer.plainDecimalHint',
    'settings.open', 'settings.textSize', 'settings.size.small', 'settings.size.medium', 'settings.size.large', 'settings.size.xl', 'settings.textSizeTip',
    'explore.preview', 'explore.rowRate', 'explore.rowHeld', 'explore.rowAllIn',
    'ledger.tile.buy', 'ledger.tile.sell', 'ledger.tile.held', 'range.marketMissing',
    'tip.stat.held', 'tip.stat.avg', 'tip.stat.breakEven',
    'tip.explore.slider', 'tip.explore.rate', 'tip.explore.held', 'tip.explore.allIn',
    'tip.map.lane', 'tip.settings.size',
    'metal.label', 'metal.silver', 'metal.gold', 'metal.switchTip', 'data.activeMetal', 'gold.emptyHint',
    'settings.marketSource', 'settings.source.auto', 'settings.apiOptional', 'settings.sourceNote'
  ]);
  for (const k of newKeys) {
    check(Object.prototype.hasOwnProperty.call(DICT.tr, k), `new key missing in tr: ${k}`);
    check(Object.prototype.hasOwnProperty.call(DICT.en, k), `new key missing in en: ${k}`);
    check(DICT.tr[k].includes('{') ? DICT.tr[k].match(/\{(\w+)\}/g).sort().join(',') === DICT.en[k].match(/\{(\w+)\}/g).sort().join(',') : true, `placeholder mismatch: ${k}`);
  }
  check(!newKeys.has('data.fromFolder'), 'data.fromFolder is not new');
});

group('V1 §12.10 new keys exact TR/EN strings', () => {
  const exact = [
    ['settings.open', 'Ayarlar', 'Settings'],
    ['settings.textSize', 'Yazı Boyutu', 'Text Size'],
    ['settings.size.small', 'Küçük', 'Small'],
    ['settings.size.medium', 'Orta', 'Medium'],
    ['settings.size.large', 'Büyük', 'Large'],
    ['settings.size.xl', 'XL', 'XL'],
    ['settings.textSizeTip', 'Yazı boyutunu yalnızca bu cihazda değiştirir; verileriniz etkilenmez.', 'Changes text size on this device only. Your data is not affected.'],
    ['explore.preview', 'Yalnızca önizleme, hiçbir şeyi değiştirmez.', 'Preview only, changes nothing.'],
    ['explore.rowRate', 'Kur', 'Rate'],
    ['explore.rowHeld', 'Bekleyen Değer', 'Held Value'],
    ['explore.rowAllIn', 'Genel Sonuç', 'All-In'],
    ['ledger.tile.buy', 'Alımlar', 'Buys'],
    ['ledger.tile.sell', 'Satışlar', 'Sells'],
    ['ledger.tile.held', 'Elimizdeki Gram', 'Held Grams'],
    ['range.marketMissing', 'Piyasa referansı yok.', 'No market reference.'],
    ['tip.stat.held', 'Alımların satışlardan sonra kalan toplam gramı.', 'Total grams still held: bought grams minus sold grams.'],
    ['tip.stat.avg', 'Elimizdeki gramların ağırlıklı ortalama alım kuru. Hedef değildir.', 'Average purchase rate of the grams you hold. Not a target.'],
    ['tip.stat.breakEven', 'Genel sonucun sıfır olduğu kur. Hedef değildir.', 'The rate at which your all-in result is zero. Not a target.'],
    ['tip.explore.slider', 'Kuru 0,25 TL/g adımlarla kaydırın. Sonuçlar yalnızca bu önizlemeyi gösterir.', 'Drag in 0.25 TL/g steps. Results only preview this rate.'],
    ['tip.explore.rate', 'Önizleme için seçtiğiniz kur. Aktif kurunuzu değiştirmez.', 'The rate picked for this preview. It does not change your active rate.'],
    ['tip.explore.held', 'Elimizdeki gramı bu kurla çarpar, yapılan maliyeti çıkarırız.', 'We multiply your held grams by this rate, then subtract the held cost.'],
    ['tip.explore.allIn', 'Bu kurda gerçekleşen kâr veya zarar ile bekleyen değerin toplamı.', 'Realised profit or loss plus held value, at this rate.'],
    ['tip.map.lane', 'Bu bantta elimizdeki lotların en düşük kuru {min}, en yüksek kuru {max} ve ortalama kuru {avg}.', 'Lots in this band: lowest rate {min}, highest rate {max}, average rate {avg}.'],
    ['mark.short.ref', 'Piyasa', 'Market'],
    ['mark.short.active', 'Kur', 'Rate'],
    ['mark.short.heldAvg', 'Ort.', 'Avg.'],
    ['mark.short.breakEven', 'Başabaş', 'Break-even'],
    ['tip.settings.size', 'Yazı boyutunu seçin.', 'Choose a text size.']
  ];
  for (const [k, tr, en] of exact) {
    check(t(k, 'tr') === tr, `t(${k},'tr') = ${JSON.stringify(t(k, 'tr'))}, expected ${JSON.stringify(tr)}`);
    check(t(k, 'en') === en, `t(${k},'en') = ${JSON.stringify(t(k, 'en'))}, expected ${JSON.stringify(en)}`);
  }
  check(t('explore.preview', 'en') === 'Preview only, changes nothing.', 't explore.preview en');
  check(t('explore.preview', 'tr') === 'Yalnızca önizleme, hiçbir şeyi değiştirmez.', 't explore.preview tr');
});

group('i18n.js source checks', () => {
  const src = readFileSync(new URL('../js/ui/i18n.js', import.meta.url), 'utf8');
  check((src.match(/data\.fromFolder/g) || []).length === 2, 'data.fromFolder must appear exactly twice');
  check(!src.includes('Kayıtlı kur'), 'i18n.js must not contain the old lowercase Kayıtlı kur');
  check(src.includes('Kayıtlı Kur: {rate}'), 'i18n.js must contain Kayıtlı Kur');
  check(!src.includes("'Elle girildi'"), 'i18n.js must not contain the old lowercase Elle girildi');
  check(src.includes("'Elle Girildi'"), 'i18n.js must contain Elle Girildi');
});

group('smoke.mjs label changes', () => {
  const src = readFileSync(new URL('../tools/smoke.mjs', import.meta.url), 'utf8');
  check(src.includes("'Kayıtlı Kur'"), 'smoke.mjs must contain Kayıtlı Kur');
  check(src.includes("'Elle Girildi'"), 'smoke.mjs must contain Elle Girildi');
  check(!src.includes("'Kayıtlı kur'"), 'smoke.mjs must not contain Kayıtlı kur');
  check(!src.includes("'Elle girildi'"), 'smoke.mjs must not contain Elle girildi');
});
export { results, failures };

