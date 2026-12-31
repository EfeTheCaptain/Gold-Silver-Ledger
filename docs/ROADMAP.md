# ROADMAP — Silver ledger app (Gümüş Defteri)

Plan phase. Acceptance figures come from the synthetic sample `fixtures/sample-ledger.xlsx` and are specified in `SPEC.md` §0–§2.
Golden values (synthetic sample): **261 g** held · avg held rate **125.766284** · held cost **32825 TL** ·
all-in P&L **−1921.00 TL** at rate 98 (and **−9090.67** at today's reference 70.53) · buckets
**46 / 157 / 58 g** · break-even **105.360153 TL/g** · realised **+5,326 TL** ·
unrealised **−7,247.00** at 98 / **−14,416.67** at 70.53 · realised + unrealised = all-in within
2e-5. A changed golden value is a spec change needing the user, never a test update.

## Stage A — engine before UI

| Task | Deliverable | Done when |
|---|---|---|
| A1 | Pure costing function — **LOFO/LCFO (lowest-cost-first-out)**, not textbook HIFO; deterministic tie-break by row order; closed form, order-independent for all user-visible quantities (SPEC §1) | Unit tests reproduce all sheet buy rows' stored column H and ΣH = ΣA − ΣD = 261, plus two order tests: (a) the tie-swap case (rows 50/51) leaves identity mapping, heldCost and realised unchanged; (b) reorder-invariance — the sample fixture reordered four ways (rate asc, rate desc, buys-before-sells, full reverse) yields identical figures and retained `(rate, grams)` multiset. `tools/probe-order.mjs` proved this once; the suite test keeps it true after any refactor |
| A2 | Derived-figures module: totals, avg buy, held cost, held avg rate, cash-basis P&L, realised, unrealised at a rate, all-in P&L at a rate, break-even rate | Every golden value above matches to the cent in one test run, including all-in at 98 = −1,921.00, all-in at 70.53 = −9,090.67, and realised + unrealised = all-in within 2e-5 |
| A3 | Bucket splitter with configurable band edge + invariant `Σ buckets = grams held` | Edge 8 yields 46 / 157 / 58 g and the invariant test fails loudly on any drift |
| A4 | Property tests: no negative lot, no gram invented or lost under random edit sequences | Randomized suite green; ordering changes affect only tied-rate rows, exactly as the rule predicts |

**Checkpoint A:** `reviewer` audits A1–A4 against SPEC §1–§2 before any screen is built.

## Stage B — data in, data out

| Task | Deliverable | Done when |
|---|---|---|
| B1 | XLSX reader mapping columns A–H, tolerant of blank rows and the row-2 quirk; three user-supplied dated rows (SPEC §2: rows 2, 3, 60) become import fixtures | Importing the real file yields 18 buys, 11 sells, 29 transactions, 6080 / 347 g; a row with a date and a row without both import cleanly, and adding a date to any row changes no computed figure |
| B2 | Import preview + confirm (nothing written before the user sees the diff) | Cancelling leaves storage untouched, verified by re-read |
| B3 | On-device store: append-only immutable transaction log (revisions + tombstones), every record keyed `portfolioId="default"`, autosave, last-saved marker, versioned schema | Reload preserves data; an edit appends a revision rather than overwriting; a v1 fixture migrates on schema bump |
| B4 | Export: same-shape XLSX, CSV, full JSON snapshot | Round-trip export → import → export is byte-stable on figures |
| B5 | Entry validation: no oversell, no zero/negative rate, out-of-band rate warning; optional per-row date field (never required, never blocking); order-integrity regression: import preserves the file's row order as display order and each row's identity + optional date, and a positive order-independence test reorders the fixture asserting all figures and the retained multiset are unchanged | Selling more grams than held is refused with a plain message; rows 2/20 keep their bank dates attached to their rows after import, edits, and any reorder; the reorder test reports zero figure drift |
| B6 | Regression (follow-up, folder-first import, SPEC §5.2 amendment): fresh browser profile + `the private workbook` beside `server.mjs` | Fresh profile opens with 29 ledger rows and no click; reload does not duplicate them; once any record exists (incl. tombstoned) the folder sheet is never auto-imported again |

**Checkpoint B:** the imported file reproduces every golden value through the real store, not just
in tests.

## Stage C — the app around the numbers

| Task | Deliverable | Done when |
|---|---|---|
| C1 | Dashboard headline per SPEC §6: all-in at the active rate always with the two named components side by side (realised + unrealised); break-even and held-average live on the range/lot view as context, never as targets | At today's reference the headline reads banked +5,326 / still at risk −14,416.67 / all-in −9,090.67; at saved rate 98 it reads +5,326 / −7,247.00 / −1,921.00 |
| C2 | Range view as the PRIMARY screen: LOW/MID/HIGH buckets, band-edge input (default 8), per-bucket grams + avg rate, held-average captioned "not the profit threshold" | Import shows 46 / 157 / 58 g and the app opens on this screen, not on the ledger |
| C3 | Rate box: manual entry remembered as default; live market reference beside it, labelled + attributed ("Data: MehmetAkgul/currency-api-tr (MIT License)" primary, "Data: Turkpidya" fallback), never feeding profit; age + provenance of the active rate always shown; stale rate visually unmistakable at the stated threshold; stale figures never presented as current | Reference ~70.7 TL/g appears apart from user rate 98; with rate 98 stale the headline is labelled "at your saved rate of 98"; blocking the network changes no ledger figure |
| C4 | Market fetch: raw.githubusercontent currency-api-tr primary (display per-value `updated_at` + `source`, accept `stale`/`is_stale`), jsDelivr alternate, Turkpidya fallback, gold-api + er-api deeper fallbacks; cache, timeout, offline state; cross-check state — "sources agree" within tolerance, both values surfaced beyond it; attributions for every source; primary refused/unreachable = normal fallback event, never an error dialog | With all endpoints blocked, the app works fully and says the reference is unavailable; a simulated >1% source disagreement shows both values with neither auto-picked; the stale badge comes from the payload's flag, the shown age from `updated_at` alone; primary-refusal fallback is exercised in a test |
| C4a | Per-value freshness display: each shown market value carries its own `updated_at` and `source` string (silver may be fresher or staler than FX in the same payload) | A payload whose silver row is staler than its FX row shows two different ages on screen, verbatim from the payload |
| C5 | TR/EN toggle over every string; TR `1.234,56` with plain-decimal option | No untranslated key in either mode; toggle needs no reload |
| C6 | Ledger screen: add / edit / delete / reorder with instant recompute; reorder is presentation-only — figures identical before and after | Reordering two tied-rate rows (or any reorder, incl. full reverse) changes no figure and no retained-lot multiset; the store preserves the user's chosen row sequence, each row's identity, and its optional date |
| C7 | Responsive phone-width layout, manifest + service worker offline app shell | Usable at phone width; cold start offline shows the range view; browser "install" available but optional, never required |
| C8 | Portable packaging + `start-silver.cmd` launcher (SPEC §5.10–11): node.exe-beside-app → PATH resolution, no hardcoded paths, fixed default port with busy-handling (same-app detect → open; else visible warn before alternate port, since port = data origin), opens browser, optional install hint | Folder moved or copied to a new path still launches and still shows the user's saved ledger (same fixed-port origin); double-click works with no installer, no admin rights, no registry writes |

**Checkpoint C:** supervised real-device run, recorded as browser-observed, not unit-observed.

## Stage D — improvements (SPEC §8), each its own task

Every item arrives with a test using the golden file; order is SPEC §8 ranking.

1. Lot register view (SPEC §8.1)
2. Honest named P&L cards (§8.2) + break-even on the range/lot view as labelled context only — never on the dashboard, never a headline or target (§8.3, §6)
3. Rate what-if slider with break-even and current-rate markers (§8.4)
4. Sale-above-cost confirmation per lot vs the LOFO cost of the consumed grams — positive confirmation, never a below-held-average alarm; held average not the basis (§8.5)
5. "Entry price vs today's market" gap view: loss concentration across LOW/MID/HIGH bands (§8.6)
6. Sell-plan helper for a TL target (§8.7) — kept after user's no-loss correction (§8.5)
7. Costing-method toggle: sheet rule / FIFO / weighted average (§8.8)
8. Undo / edit history surfacing the tombstoned log (§8.9)
9. Backup discipline: snapshots, restore, stale-backup reminder (§8.10)
10. Validation hardening / history lint (§8.11)

**Checkpoint D:** third-party diff review plus a plain-English walkthrough of what each screen now
tells the user that the spreadsheet could not.

## Stage G — GUIDANCE: DEFERRED, NOT part of the initial build

Quarantined per SPEC §7. No task below may start while any Stage A–D item is unfinished, and none
is designed in detail until the guidance research note arrives. The only guidance work inside the
initial build is the hooks, and they are already delivered by A1–A3 and B3 (pure engine,
append-only log, portfolio key) — verified at Checkpoint B, not re-implemented here.

| Task | Deliverable | Done when |
|---|---|---|
| G0 | Anchor review: revise SPEC §6–§7 from the guidance research note, then design day-to-day guidance | SPEC §7 rewritten and user-approved before any G-code |
| G1 | Guidance layer consuming the pure engine (suggestions/targets within SPEC §7c non-goals) | Ships as an additive consumer of A1's function with zero changes to engine or store |
| G2 | Forecasting experiments (explicitly "future plan" per the user) | Out-of-sample evaluation documented; nothing ships without it |

## File map

Exactly which coder touches which file. No file appears in two stages. `test/run.mjs` auto-discovers
`test/**/*.test.mjs`, so later stages add test files without ever editing it. Tests run with one
command from the repo root: **`node test/run.mjs`** (Node v26, test harness only — no npm install,
no bundler). ES modules and service workers cannot load from `file://`; the minimal local serving
path is `node server.mjs` (a ~30-line dependency-free static server committed in Stage C) opened at
`http://localhost:8080`.

**Dependency rule (enforce by review):** nothing under `js/engine/**` may import DOM (`window`,
`document`), storage (`indexedDB`, `localStorage`), network (`fetch`), or anything outside
`js/engine/**` — engine modules import only each other and are unit-tested under plain Node.

### Stage A files (engine + tests — one coder, one commit)

| Path | Responsibility |
|---|---|
| `js/engine/lofo.js` | §1 allocation: per-lot remaining grams, row-order tie-break, LOFO consumption of a pending sale |
| `js/engine/figures.js` | all derived figures: totals, avg buy, held cost, held avg rate, cash-basis P&L, realised, unrealised(rate), all-in(rate), break-even |
| `js/engine/buckets.js` | LOW/MID/HIGH splitter with configurable band edge + `Σ buckets = held` invariant |
| `js/engine/validate.js` | entry rules: no oversell, no zero/negative rate, out-of-band warning, never blocks a date field |
| `js/engine/index.js` | re-exports the engine's one public API (the §7a guidance hook) |
| `fixtures/sample-ledger.json` | 29 synthetic rows (tools/make-sample.mjs), rows 2 and 20 carrying synthetic dates |
| `fixtures/sample-expected.json` | every golden value asserted as data: 261, 108.925987, 32825, −1,921.00@98, −9,090.67@70.53, buckets 46/157/58, break-even 105.360153, realised +5,326, unrealised −7,247.00@98 / −14,416.67@70.53 |
| `test/run.mjs` | dependency-free harness: discovers and runs `test/**/*.test.mjs`, fails on first error |
| `test/lofo.test.mjs` | all stored column H reproduction, ΣH invariant, tie-break rows 50/51, row-58 partial lot, non-commutativity case |
| `test/figures.test.mjs` | every entry of `sample-expected.json` + the realised + unrealised = all-in identity (2e-5) |
| `test/buckets.test.mjs` | edge-8 golden buckets, invariant, alternative edges change only membership not Σ |
| `test/validate.test.mjs` | rule set incl. oversell refusal and date-never-blocking |
| `test/property.test.mjs` | A4 randomized: no negative lot, no gram invented/lost under random edit sequences |

**Stage-A-only minimum commit:** the 5 `js/engine/**` modules + `js/engine/index.js`, the 2
`fixtures/golden-*.json` files, and the 6 `test/**` files. Nothing else exists yet.

### Stage B files (import, store, export — second coder)

| Path | Responsibility |
|---|---|
| `fixtures/private/` (untracked) | the real workbook and golden JSONs, kept locally only |
| `js/import/xlsx-reader.js` | maps columns A–H of the vendored SheetJS output into ledger rows; tolerant of blank rows and the row-2 quirk; carries optional dates |
| `js/import/preview.js` | pure diff of store state vs incoming rows (nothing written before confirm) |
| `store/logic.js` | pure replay: append-only log (revisions + tombstones, `portfolioId="default"`) → current ledger; Node-testable |
| `store/db.js` | thin IndexedDB wrapper around `store/logic.js` (autosave, last-saved marker, versioned schema); browser-verified at Checkpoint B, not Node-tested |
| `js/export/exporter.js` | same-shape XLSX, CSV, and full JSON snapshot builders |
| `test/xlsx-reader.test.mjs` | fixture copy → 18 buys, 11 sells, 29 rows, 6080/347 g; dated row 2 + undated row both import; adding a date changes no figure |
| `test/store-logic.test.mjs` | revisions append rather than overwrite, tombstones, v1→v2 migration, no silent re-sort (chronology regression) |
| `test/exporter.test.mjs` | export → import → export byte-stability on figures |

### Stage C files (UI, PWA — third coder)

| Path | Responsibility |
|---|---|
| `index.html` | single page, three screens (range view primary), no framework |
| `css/app.css` | all styling incl. phone-width responsive layout and stale-rate styling |
| `js/state/app-state.js` | in-memory model + subscriptions; recompute-on-change via engine |
| `js/ui/range-view.js` | C2 primary screen: buckets, band-edge input, held-average caption, break-even as context only |
| `js/ui/dashboard.js` | C1 §6 headline: all-in + realised/unrealised side by side, rate-age labels |
| `js/ui/ledger.js` | C6 ledger screen: add/edit/delete/reorder, optional date field |
| `js/ui/rate.js` | C3 rate box: provenance, age, staleness threshold, market reference beside manual rate |
| `js/ui/market.js` | C4/C4a fetch/cache/timeout/offline: raw.githubusercontent currency-api-tr primary (per-value `updated_at` + `source`, accept `stale`/`is_stale`), jsDelivr alternate mirror, Turkpidya fallback, gold-api + er-api deeper; primary refusal = normal fallback, never error dialog; cross-check state; attributions |
| `js/ui/i18n.js` | C5 TR/EN string tables, TR `1.234,56` formatting |
| `js/ui/format.js` | pure number/caption formatters (Node-testable, no DOM) |
| `js/main.js` | bootstrap and wiring; imports engine, state, screens |
| `manifest.webmanifest` | installable PWA manifest |
| `sw.js` | service worker: offline cache of app shell + vendored lib, network-never policy for ledger data |
| `server.mjs` | ~30-line dependency-free static server for local serving (`node server.mjs`); promotes the on-disk `tools/serve.mjs` logic, fixed default port with busy-detect |
| `start-silver.cmd` | double-click launcher (SPEC §5.11): node.exe-beside-app → PATH, never hardcoded dev paths, port-busy handling, opens browser, optional install hint |
| `node-runtime/` (optional folder) | optional bundled `node.exe` beside the app for machines without Node on PATH; launcher works without it |
| `icons/icon-192.png`, `icons/icon-512.png` | manifest icons |
| `test/format.test.mjs` | formatters incl. TR decimal grouping |

**Vendored dependency, already on disk:** `vendor/xlsx.full.min.js` (~952 KB, loaded by
`js/import/xlsx-reader.js` and the service-worker cache). No other dependency is proposed or
permitted.

## Standing gates

- Any change to costing code re-runs A1–A4 and the golden-value comparison.
- No screen renders a figure the engine did not produce.
- Fetched market prices are labelled, attributed, state their own delay, and never feed any profit
  figure (SPEC §4); a stale active rate is never presented as current (SPEC §5.7); source
  disagreement beyond tolerance is surfaced, never silently resolved (SPEC §4).
- Row order is a deterministic tie comparator only — results are order-independent (§1); no screen
  may present row position as meaningful; import must preserve the file's row order as the
  ledger's display order and preserve each row's identity and optional date across edits; a
  positive test reorders the fixture and asserts every figure and the retained-lot multiset are
  unchanged. No sort may destroy the user's intended entry sequence.
- Shipping shape is the portable folder + `start-silver.cmd` (SPEC §5.10–11); no installer, no
  registry/Program Files writes, no admin rights; fixed default port protects the saved ledger's
  origin.
- Nothing in Stages A–C requires network access; C3/C4 degrade to a labelled offline state.
- No mandatory dates, no fee field, no platform import, no multi-portfolio UI anywhere in A–D.

## Stage U — UI round 2 (SPEC §11 amendment, 2026-12-27)

Scope: bands/market-rate map replacing the meaningless per-card fill bars + what-if rate explorer
(SPEC §8.4, placed on Range per §8.3/§6), CSS-only tooltips, real 4th Data screen (fixing the dead
Data tab), Ledger buy/sell colour + non-colour chips and number clarity, Dashboard named totals +
lot register (§8.1, §8.2), Title Case short labels in TR/EN with `dash.definition.unrealised` set to
the user's exact wording, visible footer plain-decimal label, and service-worker network-first
cache fix.

Explicitly **deferred** (SPEC §11.10): §8.5 per-sale margin (order-independence conflict, A-U3),
§8.7 sell-plan helper, §8.8 method toggle, §8.9 history UI, §8.10 backup reminders, §8.11 lint,
slider "apply as active rate" button. Engine rules and all golden values unchanged. No new
dependencies, no build step, no framework, no dates/timelines, no price prediction or advice.

### Execution order (file-disjoint lanes)

- **Wave 1 (all four may run in parallel — zero shared files):** U1, U2, U3, U4.
- **Wave 2 (start only after Wave 1 has landed and gate is green; U5/U6/U7 are mutually disjoint
  and may run in parallel):** U5 (also after U4 for `buckets.minRate/maxRate`), U6 (also after U4
  for `buckets.*.lots`), U7 (after U1 because both touch `tools/smoke.mjs`; U1 lands first).
- Nobody edits `js/engine/lofo.js`, `js/engine/figures.js`, `server.mjs`, `index.html`, or
  `test/run.mjs` in this stage. `test/run.mjs` auto-discovers new `test/**/*.test.mjs` files.
- Each test file follows the existing harness contract: exports `results` and `failures` arrays
  (`{ group, passed, failed }` / `{ group, message }`), no top-level browser globals. Tests that
  import `app-state.js` must call `api._internal.dispose()` at the end so timers do not hang exit.
- Base gate command for every task: **`powershell -NoProfile -File tools/gate.ps1`** (exit code 0).
  Current baseline is `PASS 151 / FAIL 0`; after Stage U it must be strictly higher and `FAIL 0`.
  Coders cannot open browsers: browser geometry/DOM bullets below are checked by the orchestrator's
  headless probe after each wave, not claimed by the coder.

### U1 — i18n casing, exact formula label, all new keys (Wave 1)

**Owns (exclusive):** `js/ui/i18n.js`, `test/i18n.test.mjs`, `tools/smoke.mjs`.

**Deliverable:** apply every value change in the SPEC §11.6 table verbatim; add all §11.6 new keys
in both TR and EN with exact strings/placeholders; extend `CONTRACT_KEYS` in `test/i18n.test.mjs`
with every new key and update its exact-string assertions to the new values; in `tools/smoke.mjs`
change only `'Kayıtlı kur'` → `'Kayıtlı Kur'` and `'Elle girildi'` → `'Elle Girildi'`. Do NOT add
data-screen smoke assertions here (U7 does). Ensure the literal substring `data.fromFolder` still
appears **exactly twice** in `js/ui/i18n.js` and no new value embeds another `key.name` string.

**Done when:**
1. `powershell -NoProfile -File tools/gate.ps1` exits 0 with `FAIL 0` and all pre-existing test files still passing.
2. `test/i18n.test.mjs` passes with `CONTRACT_KEYS` containing every §11.6 new key and `Object.keys(DICT.tr).length` equal to `CONTRACT_KEYS.length`, and TR key set === EN key set.
3. `t('dash.definition.unrealised','tr') === 'Mevcut Gram × Aktif Kur − Yapılan Maliyet'` and `t('dash.definition.unrealised','en') === 'Held Grams × Active Rate − Held Cost'`, and `t('range.bandEdge','tr') === 'Bant Sınırı (±TL/g)'` (asserted in `test/i18n.test.mjs`).
4. Sentence-case keys listed in §11.6 (`range.heldAvgNote`, `range.breakEvenNote`, `dash.needRate`, `rate.stale.reason.age`, `data.aboutText`, `ledger.reorderNote`) are byte-identical to their pre-U1 values (asserted in `test/i18n.test.mjs`).
5. `tools/smoke.mjs` source contains `'Kayıtlı Kur'` and `'Elle Girildi'` and no longer contains the exact quoted literals `'Kayıtlı kur'` or `'Elle girildi'` (assert in `test/i18n.test.mjs` via `readFileSync`; smoke execution itself is verified at Checkpoint U so U7's smoke edits land first).

### U2 — Stylesheet: tokens, tooltip component, rate map, chips, alignment, casing CSS (Wave 1)

**Owns (exclusive):** `css/app.css`.

**Deliverable:** implement the full class vocabulary and CSS variables of SPEC §11.7 (every var in
BOTH `:root` and dark `:root`, including the `--band-*-ink` triple), tooltip component (§11.2:
`.tip`, `.tip:focus` and `.tip:hover` show `.tip-body`, `.tip--end` right-aligns, hidden by
`display:none`, `max-width: min(280px, 70vw)`, `z-index: 40`), rate map classes (`.rate-map`,
`.rate-map-axis`, `.rate-map-lane`, `.rate-map-track`, `.rate-map-seg`, `.rate-map-seg--low|mid|high`,
`.rate-map-avg`, `.rate-map-marks`, `.rate-map-mark` with `data-marker` variants
`ref|active|heldAvg|breakEven`, `.rate-map-legend`), explorer (`.explore`, `.explore-readout`),
share bar (`.share-bar-wrap`, `.share-bar` as flex row with `overflow: hidden` and segments
`.share-seg.share-seg--low|mid|high` — flex/width %, height 14px, no outer overflow), `.gap-chips` /
`.gap-chip`, `.ledger-summary` / `.ledger-summary-item`, `.kind-chip` / `.kind-chip--buy` /
`.kind-chip--sell` (inline-flex pill with 3px 8px padding, 1px border, font-size 0.8rem,
font-weight 700, `text-transform: none`), `.band-chip` + `.band-chip--low|mid|high` using
`--band-*-soft` background and `--band-*-ink` text, `td.cell-num` and `.ledger-table th.cell-num`
(`text-align: right`, normal `--text` colour, `td.cell-num.value-pos` / `.value-neg` colour
overrides), `.lot-consumed td { color: var(--text-faint); }` and `.lot-consumed td.cell-num { color: var(--text-faint); }` (numbers muted uniformly on fully consumed rows), `.lots-table tfoot td { font-weight: 700 }`, `.totals-strip` (grid `repeat(auto-fit, minmax(160px, 1fr))` collapsing to 1 column under 600px), `.footer-toggle-text`.

Also **remove CSS uppercasing** on labels/pills so Turkish casing from `DICT` is rendered verbatim:
`.card-title`, `.field-label`, `.pill`, `.ledger-table thead th` get `text-transform: none` (and
`letter-spacing: 0.02em` or normal). Do NOT touch `.row-actions`, `.row-actions .btn`, or `.btn-icon`
34px/6px rules, `.table-wrap` overflow rules, `body { overflow-x: hidden }`, or existing
`.band-*` rules except `.band-bar`/`.band-bar-fill` which are no longer emitted by U5 (harmless if
left in place — leave old unused `.band-bar` CSS untouched to minimise diff).

**Done when:**
1. `powershell -NoProfile -File tools/gate.ps1` exits 0 (CSS breaks no unit test; syntax unaffected).
2. Every CSS variable in the SPEC §11.7 table (including `--band-*-ink`) appears at least twice in `css/app.css` — once in `:root` and once in dark `:root` (orchestrator grep check).
3. `.card-title`, `.field-label`, `.pill`, and `.ledger-table thead th` no longer have `text-transform: uppercase` (orchestrator grep/computed-style check).
4. Every class name listed under Deliverable has at least one rule block in `css/app.css`, and `.tip-body` base rule has `display: none` while `.tip:hover .tip-body` / `.tip:focus .tip-body` rule sets `display: block` (orchestrator check).
5. Headless probe after wave 2 at 390px: computed `text-transform` of `.card-title` and `.field-label` is `none`, and `.kind-chip--buy` and `.kind-chip--sell` computed backgrounds differ.

### U3 — Service worker network-first cache policy (Wave 1)

**Owns (exclusive):** `sw.js`, `test/sw-policy.test.mjs` (new test file).

**Deliverable:** apply SPEC §11.7 service-worker rules: `CACHE_NAME = 'silver-ledger-v3'`, add
`/js/ui/data-view.js`, `/js/ui/band-scale.js`, `/js/ui/lot-register.js` to `PRECACHE`, keep `/__*`
pass-through, non-GET pass-through, cross-origin pass-through, network-first navigation with
`/index.html` offline fallback, and make all other same-origin GET requests **network-first**
(`fetch` first; on `response.ok` and `response.type === 'basic'` clone into cache; return network
response; on failure/non-ok return `caches.match(req, { ignoreSearch: true })`, else 503 Response).

**Done when:**
1. `powershell -NoProfile -File tools/gate.ps1` exits 0 with the new `test/sw-policy.test.mjs` passing.
2. `test/sw-policy.test.mjs` reads `sw.js` source and asserts: `CACHE_NAME` is not `'silver-ledger-v2'`, `PRECACHE` lists the three new JS paths, and inside the non-navigation `respondWith` handler the first `fetch(` call index is strictly before the first `caches.match` call index (proving network is tried before cache).
3. `test/sw-policy.test.mjs` asserts `url.pathname.startsWith('/__')` still appears before `event.respondWith` in the fetch listener (identity probes never cached).

### U4 — Additive band spans and lots in `computeBuckets` (Wave 1)

**Owns (exclusive):** `js/engine/buckets.js`, `test/buckets.test.mjs`.

**Deliverable:** SPEC §11.8 exact contract. Add `lots` (`{ index, rate, grams }`), `minRate`,
`maxRate` (null on empty) to `low`/`mid`/`high` and their `.buckets` alias objects in
`computeBuckets`, computed inside the existing loop (keep `avg` computation identical). No other
engine file edited.

**Done when:**
1. `powershell -NoProfile -File tools/gate.ps1` exits 0 with `FAIL 0` — all pre-existing golden bucket assertions (46 / 157 / 58, avg rates, `sumEqualsHeld`, edge-16/edge-0 behaviour) pass **unchanged**.
2. New groups in `test/buckets.test.mjs` assert on `fixtures/sample-ledger.json` at edge 8: each band's `lots` grams sum to that band's `grams` to 1e-9; `minRate`/`maxRate` equal independent min/max recomputed over `allocate(rows).heldByBuy` for lots in that band; every `lots[i].grams` is > 0; `Σ low.lots.grams + Σ mid.lots.grams + Σ high.lots.grams = 261`.
3. An empty edge case (e.g. a tiny ledger where one band has 0 grams) yields `minRate === null`, `maxRate === null`, `lots: []` and `avgRate === 0` without throwing (test group).

### U5 — Range screen rate map, explorer, share bar, tooltips (Wave 2; after U1 + U4; parallel with U6/U7)

**Owns (exclusive):** `js/ui/range-view.js`, `js/ui/band-scale.js` (new), `js/ui/format.js`,
`test/band-scale.test.mjs` (new), `test/format.test.mjs`.

**Deliverable:** SPEC §11.1, §11.2, §11.8 exact markup and math. Replaces `.band-bar` per-card fill
bars with `div.rate-map` (3 lanes + positioned `.rate-map-seg` bars + 4 marker types + legend with
ⓘ tooltips), `div.explore` slider + readout (`drafts.range.sliderRate` only, never `actions.setRate`),
one `div.share-bar` with 3 share segments and legend chips, `.gap-chips` (only when market ref
present), band summary totals/invariant pill, and band-edge input (label `range.bandEdge` + ⓘ
`range.bandEdgeTip`). Keep `id="band-edge"` with `data-action="band-edge"` and `ledger.emptyHint` on
the empty path (wiring test). Tooltips follow §11.2 markup with deterministic unique `id`s,
`aria-describedby`, and `tip--end` on right-edge triggers (HIGH legend chip and rightmost gap chip).
Add `formatPercentDigits` to `js/ui/format.js` per §11.8 (pure, no DOM).

**Done when:**
1. `powershell -NoProfile -File tools/gate.ps1` exits 0 with `FAIL 0` (including extended `test/format.test.mjs` and new `test/band-scale.test.mjs`).
2. `test/band-scale.test.mjs` proves on golden `computeBuckets(allocate(rows), 8)` with markers `{ ref: 70.53, active: 98, heldAvg: 125.766284, breakEven: 105.360153 }`: returned `min < 70.53`, `max > max band maxRate`, every marker `pos` strictly between 0 and 1, the `ref` marker `pos` is smaller than every band's `startPos` (reference sits left of all bands), `pos` is monotonically increasing in `value`, and `shares`/band `share` sum to 1 within 1e-9.
3. `test/band-scale.test.mjs` proves degenerate inputs never produce `NaN` or out-of-range `pos`: single point (`min0 === max0`), `ref: null` (ref marker omitted, other markers present), all-zero-grams buckets → returns `null` or all `hasSpan === false` per contract, and `buildRateAxis` returns `null` on `{ buckets: null }`.
4. `test/format.test.mjs` asserts exact strings: `formatPercentDigits(0.2936794, 1, { lang: 'tr' }) === '%29,4'`, `formatPercentDigits(0.2936794, 1, { lang: 'en' }) === '29.4%'`, `formatPercentDigits(0.5359, 1, { lang: 'tr', sign: true }) === '+%53,6'`, `formatPercentDigits(0.5359, 1, { lang: 'en', sign: true }) === '+53.6%'`, and `formatPercentDigits(NaN, 1, {}) === ''`.
5. Headless probe (orchestrator, golden seed, rate 98 + ref 70.53): `[data-rate-map]` present, 3 `.rate-map-lane[data-band]` lanes each with a `.rate-map-seg`, 4 `.rate-map-mark` elements all with computed `left` strictly inside track bounds, `.share-bar` widths sum to ~100% of container width (±2px), dragging slider to `90` changes `.explore-readout` unrealised text to `figures.unrealisedAt(90)` while `state.rate.value` stays `98`, focusing `.tip` shows its `.tip-body` inside the 390px viewport, and `document.documentElement.scrollWidth <= 390`.

### U6 — Dashboard named totals and lot register (Wave 2; after U1 + U4; parallel with U5/U7)

**Owns (exclusive):** `js/ui/dashboard.js`, `js/ui/lot-register.js` (new),
`test/lot-register.test.mjs` (new).

**Deliverable:** SPEC §11.5 markup and §11.8 pure helper. Wrapper `<div data-screen="dashboard">`
with three `.card` sections in order: headline (3 parts with `data-realised` / `data-unrealised` /
`data-all-in`, `dash.definition.unrealised` line, `dash.heldGrams`, basis label and stale pills as
today, graceful `—` for unrealised/all-in when no rate instead of hiding the rest), totals strip
(`[data-totals]`, 4 named cells), and lot register (`[data-lots]`, `dash.lotsCount` caption,
`.lots-table` with `<thead>` 6 columns, 24 `<tbody>` rows on golden sorted cheapest-first with band
chips and muted `lot-consumed` rows, `<tfoot>` totals row, `dash.lotsNote`). Dashboard stays
read-only (`bind` attaches no listeners). Never render break-even or held average on Dashboard.

**Done when:**
1. `powershell -NoProfile -File tools/gate.ps1` exits 0 with `FAIL 0` (including `test/lot-register.test.mjs`).
2. `test/lot-register.test.mjs` on `fixtures/sample-ledger.json` asserts: 24 lot rows returned; `Σ held` = 261 (1e-9); `Σ heldCost` = 328250 (1e-6); `Σ consumed` = `figures.totals.gramsSold` = 347 (1e-6); rates non-decreasing in output order and ties broken by ascending `index`; exactly 14 rows have `held > 0`; per-band sums of `held` grouped by row `band` equal golden buckets 46 / 157 / 58 to 1e-9.
3. `test/lot-register.test.mjs` proves reorder-independence: permuting input `rows` before `allocate` (4 permutations: rate asc, rate desc, reversed, buys-first) yields `buildLotRegister` output deep-equal to the unpermuted call, and `buildLotRegister(null, null)` returns `[]`.
4. `test/lot-register.test.mjs` (or a render smoke group calling `render(ctx)` with a stub `t`/`fmt` returning key/value strings — `dashboard.js` has no DOM imports so `render(ctx)` is callable under plain Node) asserts the rendered string contains `dash.definition.unrealised` via `t` and does NOT contain `range.breakEven` or `range.heldAvg` (break-even/held-avg labels never appear on Dashboard).
5. Headless probe (orchestrator, golden seed): `[data-screen="dashboard"]` contains `[data-realised]`, `[data-unrealised]`, `[data-all-in]`, `[data-totals]` with 4 cells and `[data-lots]` with 24 `<tbody>` rows; `range.breakEven` text absent from dashboard innerText; `tfoot` held grams cell reads `261` (TR default).

### U7 — Real Data screen + Ledger visual clarity + footer label (Wave 2; after U1; parallel with U5/U6)

**Owns (exclusive):** `js/ui/ledger.js`, `js/ui/data-view.js` (new), `js/main.js`,
`js/state/app-state.js`, `test/app-state.test.mjs`, `test/folder-sheet.test.mjs`,
`tools/smoke.mjs`.

**Deliverable:**
- `app-state.js`: `setScreen` accepts `'data'` (line 391 condition adds `&& screen !== 'data'`),
  nothing else changed.
- `main.js`: import `data-view.js` as `dataView`; `SCREENS` adds `data: dataView`; `renderNav`
  `isActive = item.key === snapshot.screen` and click calls `app.setScreen(item.key)` for every
  item; `drafts` drops `showData`; `renderFooter` renders a visible `<span class="footer-toggle-text">`
  with `t('footer.plainDecimal')` instead of the `.visually-hidden` span and sets checkbox `title`
  and `aria-label` to `t('footer.plainDecimalHint')`. Keeps `controllerchange` listener and
  `autoImportFolderSheet` import/call.
- `data-view.js`: SPEC §11.3 markup (`data-screen="data"`, `data.title`, `data.hint`, import file
  input, folder button under http(s), pending import preview box, 3 export buttons, About card,
  `.status-line` inside root) and all moved `bind` handlers (`data-draft` handlers NOT needed here;
  keep row/add/edit handlers OUT of `data-view.js`). Root-scoped `.status-line` updates. Includes
  the literal string `import-folder-sheet` and `data-open` is not needed.
- `ledger.js`: SPEC §11.4 — remove `.data-block` and its handlers + `fetchFolderSheet` import;
  add `.ledger-summary` (3 chips from `state.figures.totals` and row kind counts), kind chips
  `kind-chip--buy`/`--sell` with `▲`/`▼` glyph + label text, `cell-num` on grams/rate/TL cells and
  their headers (`value-pos`/`value-neg` on TL cell), date cell plain (no `row-num`), `ledger.tlNote`
  hint after `ledger.reorderNote`. Keep add/edit/cancel/reorder handlers and 34px/6px button
  markup untouched. Keep `<p class="status-line" aria-live="polite"></p>` for row feedback.
- `test/folder-sheet.test.mjs` line 186/192: read `../js/ui/data-view.js` instead of
  `../js/ui/ledger.js` for the `import-folder-sheet` wiring check (keep all other lines identical,
  including `range.includes('ledger.emptyHint')` and `main.includes('controllerchange')`).
- `test/app-state.test.mjs`: add a group verifying `setScreen('data')` sets `getState().screen ===
  'data'`, invalid screen names still ignored, and `setScreen('ledger')` still works. Dispose
  instances via `_internal.dispose()`.
- `tools/smoke.mjs`: in `dataProbeJs` record `out.hasDataScreen = !!document.querySelector('[data-screen="data"]')`
  right after `click('data')`, and record `out.dataBlocksOnLedger = document.querySelectorAll('[data-data-block]').length`
  right after `click('ledger')` (note `out.ledgerRows` reads `#screen tr` after `click('ledger')` —
  keep that line before or after consistently: capture `dataBlocksOnLedger` right after
  `click('ledger')` and before `click('data')`). Add two checks to `checks`: `['data is own screen',
  d.hasDataScreen === true]` and `['no data block on ledger', d.dataBlocksOnLedger === 0]`. Existing
  `['data screen export buttons', has(d.data, 'JSON') && has(d.data, 'CSV')]` still passes.

**Done when:**
1. `powershell -NoProfile -File tools/gate.ps1` exits 0 with `FAIL 0`, and `powershell -NoProfile -File tools/gate.ps1 -Check` reports `0 failed` syntax checks.
2. `test/app-state.test.mjs` new group and updated `test/folder-sheet.test.mjs` wiring group pass (`data.fromFolder` count check untouched).
3. With server running on port 8080, `node tools/smoke.mjs 8080 --seed` prints `SMOKE PASS` including the two new Data checks (run by orchestrator if coder cannot drive Chrome).
4. `js/ui/ledger.js` contains none of `import-folder-sheet`, `export-xlsx`, `data-data-block`, and `data-view.js` contains all three (orchestrator grep check).
5. Headless probe (orchestrator, golden seed, 390px and desktop, light and dark): clicking `[data-nav="data"]` gives that button `.active` and `aria-pressed="true"` and renders `[data-screen="data"]` containing all three export buttons; clicking `[data-nav="ledger"]` removes all `[data-data-block]` nodes and renders rows where buy rows have `.kind-chip--buy` + `value-neg` TL cell and sell rows have `.kind-chip--sell` + `value-pos` TL cell, computed `text-align` of grams/rate/TL `td` is `right`, every `.row-actions .btn` has `getBoundingClientRect().height === 34` and adjacent buttons' left−right gap is `6` (0 overlap); footer `.footer-toggle` contains a visible (non-`.visually-hidden`, non-zero size) `.footer-toggle-text` span and checkbox `title` is non-empty; `scrollWidth <= innerWidth` on all four screens.

### Checkpoint U (after all Wave 2 tasks land)

Orchestrator runs:
1. `powershell -NoProfile -File tools/gate.ps1` → `FAIL 0`, total PASS > 151.
2. `powershell -NoProfile -File tools/gate.ps1 -Check` → `0 failed`.
3. Fresh server restart via launcher path (or `node server.mjs` on a free port) + `node tools/smoke.mjs <port> --seed` → `SMOKE PASS`.
4. Headless browser probes (U5/U6/U7 bullet lists above) in both TR and EN and both colour schemes,
   plus service-worker freshness proof:
   - Load once online, wait for `navigator.serviceWorker.ready` and controller, reload a second time
     so v3 SW controls the page.
   - With SW active and no hard reload, `Network` log or `performance.getEntriesByType('resource')`
     shows `transferSize > 0` (network bytes, not cache) for `/css/app.css` and `/js/main.js` on a
     plain F5 — under old cache-first those were served from Cache Storage.
   - Switch CDP `Network.emulateNetworkConditions({ offline: true })` and reload → app shell and
     bands still render from the SW cache fallback; switch back online afterwards.
5. Record browser-observed results in `docs/CHANGES.md` (orchestrator) — never claimed from unit
   tests alone.

## Stage V — UI round 3 (SPEC §12, 2026-12-27)

Scope: full-width shell, Option A Range layout (stat strip / split Rate Map + Explorer / card row),
calm fixed-height explorer, wide rate-map lanes with distinct markers, hover info on every element,
ledger stat tiles, gear Settings with Text Size S/M/L/XL (device-only, default Medium), SW v4.
Gate baseline `PASS 178 / FAIL 0`. **New gate groups: N is provisional** (V1 settings tests add 3; V3 and V4 render tests may add
more depending on how `tools/gate.ps1` counts). Target `PASS 178+N / FAIL 0`; each coder states the
exact PASS figure from gate output. Gate file not yet read for its counting rule (see report).

### Execution order (file-disjoint lanes)

- **Wave 1 (parallel, zero shared files):** V1, V2, V6.
- **Wave 2 (after V1 and V2 land; V3/V4/V5 mutually disjoint, parallel):** V3 (needs V1 keys), V4
  (needs V1 keys), V5 (needs V1 `settings.js` and V2 popover classes).
- **Wave 3:** V7 (after V3–V5; smoke and probe).
- Nobody edits `js/engine/**`, `js/ui/band-scale.js`, `js/ui/dashboard.js`, `js/ui/data-view.js`,
  `index.html`, or `server.mjs`. `test/ledger-render.test.mjs` is read-only except in V4 (see V4).
- Every task: `powershell -NoProfile -File tools/gate.ps1` exit 0, `FAIL 0`. Browser geometry is
  proved by the orchestrator at Checkpoint V, never claimed by a coder.

### V1 — i18n keys, text-size module (Wave 1)

**Owns:** `js/ui/i18n.js`, `test/i18n.test.mjs`, `js/ui/settings.js` (new), `test/settings.test.mjs` (new).
**Files:** the four files above, nothing else.
**Seam:** `settings.js` exports exactly `TEXT_SIZES = ['small','medium','large','xl']`,
`readTextSize(storage) → string` (invalid/absent/throws → `'medium'`), `writeTextSize(storage, v)`
(ignores invalid v), `applyTextSize(doc, v)` (sets `doc.documentElement.dataset.textSize`). Key is
`'silver:textSize'`. No DOM globals at module scope.
**Deliverable:** every key in SPEC §12.10 table added in TR and EN with exact strings; the
`range.exploreUnrealisedDef` value rewrite; all new keys appended to `CONTRACT_KEYS`.
**Done when:**
1. `i18n.test.mjs`: TR key set === EN key set, `Object.keys(DICT.tr).length === CONTRACT_KEYS.length`, and `t('explore.preview','en') === 'Preview only, changes nothing.'`.
2. `i18n.test.mjs`: `readFileSync('js/ui/i18n.js')` contains `data.fromFolder` exactly twice; no value contains another `key.name` string.
3. `test/settings.test.mjs` group A: `readTextSize` on `null`, `'huge'`, and a storage whose `getItem` throws → `'medium'`.
4. `test/settings.test.mjs` group B: `writeTextSize` then `readTextSize` round-trips all four values with a stub storage object.
5. `test/settings.test.mjs` group C: `applyTextSize` with a stub `doc` sets `dataset.textSize` to the value, and `'bogus'` sets `'medium'`. Gate `PASS 181 / FAIL 0`.

### V2 — Stylesheet: full width, text scale, tokens, new components (Wave 1)

**Owns:** `css/app.css`.
**Seam:** class names exactly as SPEC §12.2–§12.11 (`.stat-strip`, `.stat-tile`, `.stat-tile--buy|sell|held`,
`.split-row`, `.card-row`, `.explore`, `.explore-note`, `.explore-results`, `.explore-row`,
`.rate-map-lane` (one-row grid `7rem minmax(0,1fr) auto`), `.rate-map-mark[data-marker]` with
glyph/colour per §12.4, `#settings-pop`, `.settings-sizes`, `.tip` set from §11.2).
**Deliverable:** remove the 960px cap at lines 76–83 (§12.1); `html[data-text-size]` scale (§12.2);
convert every px `font-size` to rem; tokens `--silver-grey`, `--mark-held` in both `:root` blocks;
`.explore-results` fixed height and `.explore-row` `min-width: 12ch` value cell with tabular nums.
**Done when:**
1. `tools/gate.ps1` exits 0, `FAIL 0` (CSS breaks no unit test).
2. `grep` of `css/app.css`: `max-width: 960px` absent; no `font-size:\s*\d+px` remains; `--silver-grey` and `--mark-held` each appear twice.
3. `grep`: each class in §12.11 has a rule block; `.tip-body` base is `display: none`; `html[data-text-size="xl"]` rule exists for all four values.
4. `.card-title`, `.field-label`, `.pill`, `.ledger-table thead th` still `text-transform: none` (U2 rule kept).
5. `.explore-results` declares a fixed `height` or `min-height` in rem; `.explore` has no `display:flex` row shared with the readout.

### V3 — Bands screen: stat strip, Rate Map lanes, Explorer, card row (Wave 2; after V1)

**Owns:** `js/ui/range-view.js`.
**Seam:** `render(ctx)` and `bind` unchanged in signature; `#band-edge` (`data-action="band-edge"`) and
`ledger.emptyHint` kept; slider writes only `drafts.range.sliderRate` (never `actions.setRate`).
Uses `buildRateAxis` (unchanged) and `buckets.*` as now.
**Deliverable:** SPEC §12.3 layout order; §12.4 one-row lanes, markers with glyph + colour per row,
legend in card row; §12.5 explorer with three `.explore-row[data-result]` rows and slider full width;
§12.7 `.tip` on every element with popup texts from §12.10; `range.marketMissing` when no reference.
**Done when:**
1. `tools/gate.ps1` exits 0, `FAIL 0`; `test/band-scale.test.mjs` and `test/format.test.mjs` unchanged and passing.
2. Render-string test (added to `test/range-view.test.mjs`, new file if absent): with a golden-like stub, output contains `data-stat="held"`, `data-stat="avg"`, `data-stat="breakEven"`, three `data-result=` rows, and `data-marker="ref|active|heldAvg|breakEven"` (each once when present).
3. Output contains `explore.preview` text and does NOT contain `range.breakEvenNote` inside the explorer block.
4. Every `class="tip` element in output has a following `tip-body` with non-empty text (regex check in the test).
5. Orchestrator probe at Checkpoint V: slider x/width and `.explore-results` box identical across 5 sampled values.

### V4 — Ledger stat tiles with sign colours (Wave 2; after V1)

**Owns:** `js/ui/ledger.js`, `test/ledger-render.test.mjs`.
**Seam:** `render(ctx)`/`bind(root, ctx)` unchanged; add/edit/cancel/reorder handlers and 34px/6px
button markup untouched.
**Deliverable:** §12.6 `div.ledger-summary` with three `div.stat-tile` (`data-tile="buy|sell|held"`),
TL figure class `value-neg` for buys, `value-pos` for sells; held tile gets `stat-tile--held` (silver-grey
gram figure, held cost shown with a `-` sign in plain silver-grey, no `value-neg` class, per SPEC §12.6); `.tip` on each tile with §12.10 texts. Existing `td` markup for TL cells is
preserved exactly (the U2 regression assertion must still pass).
**Done when:**
1. `tools/gate.ps1` exits 0, `FAIL 0`; `test/ledger-render.test.mjs` passes unmodified in its assertions (may only add cases).
2. Render-string test: output has three `data-tile=` attributes in order `buy, sell, held`, and `buy` contains `value-neg`, `sell` contains `value-pos`.
3. Golden figures via `figures.totals` produce strings `6080 g` / `-66227 TL`, `347 g` / `+38728 TL`, `261 g` / `-32825 TL` (TR plain-decimal off).
4. `js/ui/ledger.js` contains none of `import-folder-sheet`, `export-xlsx`, `data-data-block`.
5. Orchestrator probe: three `.stat-tile` in `.ledger-summary`, computed colours differ for buy/sell, held grams colour equals `--silver-grey`.

### V5 — Header gear Settings popover (Wave 2; after V1 and V2)

**Owns:** `js/main.js`.
**Seam:** `settings.js` (V1) functions only. Gear is rendered in the header by the existing title
rebuild; popover toggled by DOM handler in `main.js`; no app-state action, no re-render of `#screen`.
Reads `readTextSize(localStorage)` before first render; writes via `writeTextSize` on size click.
**Deliverable:** §12.2 button `#settings-toggle` (`aria-expanded`, `aria-controls="settings-pop"`),
popover `#settings-pop` with four `button[data-text-size]` and `aria-pressed`; closes on second click,
Escape, outside click; `.tip` on gear and each size button (§12.7). Keeps `controllerchange` listener
and `autoImportFolderSheet` import/call unchanged.
**Done when:**
1. `tools/gate.ps1` exits 0, `FAIL 0`; `test/folder-sheet.test.mjs` wiring checks still pass (`main.includes('controllerchange')`).
2. Source check: `main.js` contains `settings-toggle`, `settings-pop`, `data-text-size`, and imports `./ui/settings.js`.
3. Source check: `main.js` contains no `actions.setRate` call inside the settings handler (settings never touches the ledger or prefs).
4. Orchestrator probe: clicking `#settings-toggle` makes `#settings-pop` visible; clicking `[data-text-size="xl"]` sets `documentElement.dataset.textSize === 'xl'`; reload keeps it; computed body font-size at xl ÷ at medium ≥ 1.2.
5. Orchestrator probe: Escape closes the popover; `scrollWidth <= innerWidth` at 390px with `xl`.

### V6 — Service worker cache v4 (Wave 1)

**Owns:** `sw.js`, `test/sw-policy.test.mjs`.
**Deliverable:** `CACHE_NAME = 'silver-ledger-v4'`; nothing else in `sw.js` changes; the U3 assertions
are updated only where they name the version.
**Done when:**
1. `tools/gate.ps1` exits 0, `FAIL 0`.
2. `test/sw-policy.test.mjs` asserts `CACHE_NAME === 'silver-ledger-v4'` and that `'silver-ledger-v3'` does not appear in `sw.js`.
3. `PRECACHE` still lists `/js/ui/data-view.js`, `/js/ui/band-scale.js`, `/js/ui/lot-register.js`, and now `/js/ui/settings.js` (asserted in the same file).

### V7 — Smoke and extended probe (Wave 3; after V3, V4, V5)

**Owns:** `tools/smoke.mjs`.
**Deliverable:** smoke checks for new markup: `[data-stat]` count 3, `[data-result]` count 3,
`[data-tile]` count 3, `#settings-toggle` present, `data-text-size` buttons count 4. Keeps every existing
check, including the U7 Data checks and `SMOKE PASS` output. The extended browser probe
`probe-u.mjs` is a local untracked probe (path held by the orchestrator, outside the repo)
(outside the repo, not committed) by the orchestrator or a coder with no repo edits.
**Done when:**
1. `tools/gate.ps1` exits 0, `FAIL 0`.
2. `node tools/smoke.mjs 8137 --seed SMOKE` prints `SMOKE PASS` (orchestrator runs it).
3. `probe-u.mjs` covers: `#screen` content width > 1200 at 1440px; slider box x/width constant over 5 values; three explorer rows with formula-free text and `.tip` bodies; three ledger tiles with sign classes; gear popover opens; XL body font-size ≥ 1.2× medium and persists after reload; every `.tip` has non-empty `.tip-body`; focused tooltip inside 390px; 0 page exceptions; SW `silver-ledger-v4` controlling.

### V8 — UI round 4: Bands readability and de-duplication (SPEC §12.14)

Baseline before V8: `PASS 188 / FAIL 0` (brief). Each lane states its exact PASS figure.
Serial, two lanes, **test lane first (red), then impl lane (green)**. Lanes are file-disjoint, so the
order is for red-first proof, not a file conflict. Within one lane nothing runs in parallel.

**Lane T (tests, runs first) — Owns:** `test/range-view.test.mjs`, `test/i18n.test.mjs`,
`test/sw-policy.test.mjs`, `tools/smoke.mjs`.
- Adds the §12.14.9 assertions 1–8, 9–10, 11 (CSS grep), 14–16 as tests. Removes legend/bullet checks.
- `i18n.test.mjs`: `CONTRACT_KEYS` gains the four `mark.short.*` keys; `tip.map.lane` expected value
  rewritten. Count assertion updates with it.
- `sw-policy.test.mjs`: `CACHE_NAME === 'silver-ledger-v5'`; `'silver-ledger-v4'` absent from `sw.js`.
- `tools/smoke.mjs`: drop `.share-legend` / `.rate-map-legend` checks; add `[data-degenerate]` and
  `.card-row > *` count 2.
- Expected at end of Lane T: new assertions fail (red), gate `FAIL > 0` is accepted at this point only.

**Lane I (impl, runs second) — Owns:** `js/ui/range-view.js`, `js/ui/i18n.js`, `css/app.css`, `sw.js`.
- `range-view.js`: §12.14.1–12.14.4 and 12.14.6 (R4-1, R4-2, R4-3, R4-4, R4-6 markup). Removes
  `shareLegend`, `legendItem`, `ul.rate-map-legend`, `ul.share-legend`.
- `i18n.js`: §12.14.7 keys (TR and EN, exact strings), `tip.map.lane` rewrite. No key removed.
- `app.css`: §12.14.1 mark/diamond/dot rules, §12.14.2 mark rows, §12.14.3 segment tip, §12.14.4
  `.card-row` 2 columns, §12.14.5 token/rule cleanup and dead-rule deletion, §12.14.6 header row.
- `sw.js`: `CACHE_NAME = 'silver-ledger-v5'` only.
- Must not touch `js/ui/band-scale.js`, `js/engine/**`, `js/ui/dashboard.js`, `js/ui/data-view.js`,
  `index.html`, `server.mjs`.

**Dependency:** Lane I depends on Lane T only for ordering (red then green). No other dependency.
Lane I's `range-view.js` edit must keep `render(ctx)` and `bind` signatures and `#band-edge`
(`data-action="band-edge"`) and `ledger.emptyHint` unchanged.

**Done when:**
1. Lane T: new round-4 assertions fail on the pre-V8 code (proves they test something); then Lane I makes all pass, gate `FAIL 0`, `PASS 188+N` with N stated from gate output.
2. `grep` of `js/ui/range-view.js` and `css/app.css`: no `rate-map-legend`, `share-legend`, `shareLegend`, `legendItem`; `sw.js` has `silver-ledger-v5` and no `v4`.
3. `test/range-view.test.mjs` asserts §12.14.9 items 1–6 and 7–8 on a stub with market and on a stub without market.
4. Golden figures (held 261 g; held avg 125.766284; break-even 105.360153; buckets 46 / 157 / 58) unchanged in test output.
5. `i18n.test.mjs`: TR key set === EN key set; `Object.keys(DICT.tr).length === CONTRACT_KEYS.length`; `data.fromFolder` usage count in `js/ui/i18n.js` equal to its pre-V8 count (record it before Lane T).
6. Empty band (grams 0) renders no segment and no degenerate dot; `test/range-view.test.mjs` covers it.

### Checkpoint V (after V7 and V8)

Orchestrator runs and records in `docs/CHANGES.md`:
1. `powershell -NoProfile -File tools/gate.ps1` → `FAIL 0`, `PASS 178+N` (N = new groups from gate output; V8 adds its own N, state the total). State the actual figure.
2. `node tools/smoke.mjs 8137 --seed SMOKE` → `SMOKE PASS` (browser-observed).
3. `probe-u.mjs` run in TR and EN, light and dark → `PROBE PASS`, 0 exceptions (browser-observed).
4. SW freshness: load, reload to control, then F5 shows `transferSize > 0` for `/css/app.css` and `/js/main.js`; offline reload still renders the Bands screen.
5. Turkish glyph check: `ı İ ş ğ ç ö ü` render in the probe text dump, no `?` or mojibake.


## Stage W — Gold and Silver tabs (SPEC §13.1–13.11, 2026-12-30, reconciled 2026-12-31)

Escalated large (stored-data key and cross-module change). Silver behaviour and golden values unchanged. Each lane owns only the files listed; no file is shared between two lanes in the same wave.

### Execution order (file-disjoint lanes)

- **Wave 1 (parallel):** W1 (store), W3 (market), W4 (i18n), W6 (service worker).
- **Wave 2:** W2 (app-state, export/import) after W1.
- **Wave 3:** W5 (UI tabs, header, screens) after W2 and W4.
- **Checkpoint W:** after W5 only, the orchestrator runs the gate and browser smoke.

### W1 — Metal config and per-metal storage (Wave 1)

- Owns: `store/logic.js`, `store/db.js`, `test/metal-store.test.mjs` (new).
- `LOG_KEYS` = `{ silver: 'log', gold: 'log:gold' }` exported from `store/db.js`. `getLog`, `saveLog`, `saveLogIfEmpty` take `{ metal }` (§13.3); silver key `'log'` unchanged; gold key `'log:gold'`. DB version stays 2.
- Seam: `getLog(metal = 'silver')`, `saveLog(log, { metal, savedAt })`, `saveLogIfEmpty(log, { metal, savedAt })`.
- Done when:
  1. `node test/metal-store.test.mjs` passes with the fake IndexedDB used by the existing store tests.
  2. A pre-seeded `log` payload deep-equals after a gold `saveLog` (§13.11 item 4).
  3. `getLog('gold')` on empty DB returns `newLog('default')`; no throw.
  4. No real golden number appears in any tracked file this lane touches.
  5. `git diff --stat` touches only the three listed files.

### W2 — App state and Data screen per metal (Wave 2; after W1)

- Owns: `js/state/app-state.js`, `js/export/exporter.js`, `js/import/index.js`, `js/ui/data-view.js`, `test/metal-state.test.mjs` (new).
- `METAL_CONFIG` in `js/state/app-state.js` exactly as §13.2 (both metals `portfolioId: 'default'`); `state.metal`; every `PORTFOLIO_ID` use becomes `METAL_CONFIG[metal].portfolioId`.
- Prefs per §13.4: `metal`, per-metal `rates`, shared `bandEdge`, legacy `rate` read into `rates.silver` and never written again; corrupt or missing JSON falls back to defaults.
- Export stems `gumus-defteri` / `altin-defteri`; JSON snapshot `metal` (informational) and `portfolioId`. JSON import acts on the active metal; workbook import offered on the silver tab only; on the gold tab the picker is `accept=".json"` and folder import is hidden (§13.7).
- Done when:
  1. Silver `recompute` output is deep-equal to the pre-W2 output on the synthetic fixture (X3).
  2. `readPrefs({}).metal === 'silver'` and `readPrefs({}).rates.silver === null`.
  3. `exportFilename('silver', ext)` → `gumus-defteri-YYYY-MM-DD.ext`; `exportFilename('gold', ext)` → `altin-defteri-YYYY-MM-DD.ext` (YYYY-MM-DD = today).
  4. Import on the silver tab writes only key `'log'`; import on the gold tab writes only key `'log:gold'` (read both keys before and after; §13.11 item 8).
  5. `js/engine/**` has no diff.

### W3 — Gold market reference (Wave 1)

- Owns: `js/ui/market.js`, `test/market.test.mjs`.
- `fetchMarket({ metal })` per §13.6; silver chain byte-identical in behaviour; gold uses `try.xau_gram`.
- Turkpidya gold and composite XAU fallbacks are optional and may be deferred to a follow-up (A-R5-4).
- Done when:
  1. Gold fixture with `try.xau_gram` bid/ask returns mid and `sourceId 'currency-api-tr'`.
  2. Primary fails, mirror succeeds → `sourceId 'jsdelivr'`.
  3. All direct gold sources fail → result is the market-missing shape (existing contract).
  4. Silver fixture results match the pre-W3 test expectations unchanged.
  5. Cache keys `market:silver` and `market:gold` are distinct.

### W4 — i18n keys (Wave 1)

- Owns: `js/ui/i18n.js`, `test/i18n.test.mjs`.
- Adds the six keys of §13.10 to `DICT.tr`, `DICT.en` and `CONTRACT_KEYS` (test/i18n.test.mjs:19) in this lane only. Pinned count recorded in the test is incremented by 6.
- Done when:
  1. `node test/i18n.test.mjs` → FAIL 0.
  2. `DICT.tr['metal.gold'] === 'Altın'` and `DICT.en['metal.gold'] === 'Gold'`; the other five keys match §13.10 byte for byte.
  3. TR and EN key sets equal; no existing key value changed (diff shows only additions).
  4. `CONTRACT_KEYS.length === Object.keys(DICT.tr).length`.

### W5 — Tabs in header, screens render active metal (Wave 3; after W2 and W4)

- Owns: `index.html`, `js/main.js`, `js/ui/ledger.js`, `js/ui/dashboard.js`, `js/ui/range-view.js`, `css/app.css`, `test/metal-tabs.test.mjs` (new).
- `div#app-metal[role=tablist]` after `#app-title`, before `#app-nav`, full width on phones; two `button[role=tab].metal-tab`; selected = `aria-selected="true"` + `.active`; `title` = `metal.switchTip`; ArrowLeft/ArrowRight move and activate; screens re-render on switch and are never re-mounted while an input has focus (§13.1). On the Ledger screen, the `data.activeMetal` line shows the visible ledger (js/ui/ledger.js). The Data screen's `data.activeMetal` line is W2 (js/ui/data-view.js).
- `gold.emptyHint` on the Ledger when gold is empty.
- Seams unchanged: `render(ctx)`, `bind`, `#band-edge`, `ledger.emptyHint`.
- Done when:
  1. `metal-tabs.test.mjs`: exactly one `aria-selected="true"` and `.active`; click gold → flips and re-renders (§13.11 item 1).
  2. Reload restores gold from `silver:prefs.metal` (item 2).
  3. Gold empty state shows `gold.emptyHint` and zero totals (item 3).
  4. `tools/smoke.mjs` runs with both tabs and prints `SMOKE PASS` (orchestrator, browser).
  5. Dark and light: tab active state has contrast ≥ 4.5:1 for `--text` on the active fill (probe).

### W6 — Service worker v6 (Wave 1)

- Owns: `sw.js`, `test/sw-policy.test.mjs`.
- `CACHE_NAME = 'silver-ledger-v6'`; `silver-ledger-v5` absent.
- Done when:
  1. `node test/sw-policy.test.mjs` → FAIL 0.
  2. `sw.js` contains `silver-ledger-v6` and not `silver-ledger-v5`.
  3. Activate still deletes every cache name except `CACHE_NAME`.

### Checkpoint W

1. `powershell -NoProfile -File tools/gate.ps1` → `FAIL 0` (golden `SKIP golden` allowed only when `fixtures/private/` is absent, §13.12).
2. `node tools/smoke.mjs 8137 --seed SMOKE` → `SMOKE PASS`.
3. `js/engine/**` diff against the pre-Stage-W commit is empty (§13.11 item 11).

## Stage X — Portability, sanitisation and public release (SPEC §13.12–13.14)

Runs after Checkpoint W. X1–X4 are repo-file work by coders (no push, no tag). X5 is orchestrator-only.

### Execution order (file-disjoint lanes)

- **Wave 1 (parallel):** X1 (docs), X2 (tools), X3 (fixtures and tests), X4 (LICENSE and README).
- **Wave 2:** X5 (release commit) by the orchestrator, after X1–X4 and Checkpoint W, with a user go-ahead.

### X1 — Sanitise and publish docs (Wave 1)

- Owns: docs/SPEC.md, docs/ROADMAP.md, docs/CHANGES.md, docs/INTERVIEW.md, docs/LOG.md, docs/README.md, docs/IDEAS-FUTURE.md, docs/mockups/layout-options.html, .gitignore.
- Every docs/*.md is sanitised and stays tracked: Windows and absolute paths, LAN addresses, device names, the workbook author name and personal quotes removed or paraphrased neutrally; technical content kept. No file removal.
- .gitignore adds: exports/, fixtures/private/, node-runtime/. Do NOT ignore *.xlsx (fixtures/sample-ledger.xlsx must stay tracked). The root workbook stays ignored by its existing name rule.
- Done when:
  1. git grep -n -I over docs with the orchestrator's personal-pattern list → no output.
  2. git ls-files docs still lists every doc file tracked before X1.
  3. git check-ignore -v exports/x.json fixtures/private/x.json → both matched; git check-ignore fixtures/sample-ledger.xlsx → not ignored.

### X2 — Portable tools (Wave 1)

- Owns: `tools/gate.ps1`, `tools/smoke.mjs`, `tools/launcher.mjs`, `tools/release-check.mjs` (new), `.gitignore`, `.gitattributes`.
- Remove the hardcoded node fallback (gate.ps1); `gate.ps1` resolves `node` from PATH only.
- Browser discovery in `smoke.mjs`: env `CHROME_PATH` / `BROWSER_PATH` / `SILVER_BROWSER` first, then standard install paths built from `%ProgramFiles%`, `%ProgramFiles(x86)%`, `%LOCALAPPDATA%` (Windows), `/Applications` (macOS), `which chromium|google-chrome|microsoft-edge` (Linux). No browser found → print a `SKIP` line and exit 0.
- `tools/release-check.mjs` (new): checks the HEAD tree for personal patterns and real golden numbers using a pattern list from env vars (`SILVER_SCAN_PATTERNS`, `SILVER_SCAN_NUMBERS`); prints one summary line. Skips with a message when env is absent (§13.14).
- Done when:
  1. git grep -n -e 'F:\\' -e 'C:\\Users' -- tools → no output.
  2. Gate runs with `node` from PATH alone.
  3. `tools/smoke.mjs` honours `SILVER_BROWSER` when set to an existing exe (manual check line in CHANGES); with no browser it prints SKIP and exits 0.
  4. `node tools/release-check.mjs` prints a clean summary with the env set, and a skip line without it.

### X3 — Synthetic sample fixtures and private golden override (Wave 1)

- Owns: `tools/make-sample.mjs` (new), `tools/extract-sample-expected.mjs` (new), `tools/extract-golden.mjs` (default paths), `fixtures/sample-ledger.xlsx` + `fixtures/sample-ledger.json` + `fixtures/sample-expected.json` (generated, tracked), `test/buckets.test.mjs`, `test/exporter.test.mjs`, `test/figures.test.mjs`, `test/lofo.test.mjs`, `test/lot-register.test.mjs`, `test/reorder.test.mjs`, `test/store-logic.test.mjs`, `test/xlsx-reader.test.mjs`, `test/range-view.test.mjs`, `test/band-scale.test.mjs`, `test/ledger-render.test.mjs`, `test/format.test.mjs`, `test/folder-sheet.test.mjs`, `test/folder-sheet-server.test.mjs`.
- `tools/make-sample.mjs` writes `fixtures/sample-ledger.xlsx` and `fixtures/sample-ledger.json`; `tools/extract-sample-expected.mjs` derives `fixtures/sample-expected.json` through the engine, never hand-typed (§13.12).
- The real set moves to `fixtures/private/` (untracked, gitignored; orchestrator copies it before X3 lands).
- `tools/extract-golden.mjs` defaults to `fixtures/private/` when present, else the sample. Tests read the JSON fixture paths directly; no loader file. Workbook tests read `fixtures/sample-ledger.xlsx`.
- Done when:
  1. `node tools/make-sample.mjs` run twice → identical bytes.
  2. `node test/run.mjs` → FAIL 0 with `fixtures/private/` absent AND present; gate reports FAIL 0 both ways.
  3. With the private set present, `node tools/extract-golden.mjs --check` prints `GOLDEN PASS` and the real numbers hold; absent, it prints `SKIP golden` and the sample's own expected values pass.
  4. git ls-files fixtures shows no real workbook and no golden-*.json; no real golden number appears in any tracked test or fixture.

### X4 — LICENSE and public README (Wave 1)

- Owns: `LICENSE`, `README.md` (root, new). No other file. `docs/PRIVACY.md` is dropped; privacy is a README section.
- LICENSE: MIT for project code; SheetJS Apache-2.0 notice reproduced for `vendor/xlsx.full.min.js`.
- README sections per §13.13.
- Done when:
  1. Both files exist; README links `LICENSE`.
  2. README contains: install/run, portable, privacy, data sources (currency-api-tr, Turkpidya, gold-api.com, open.er-api.com, SheetJS), disclaimer, licence.
  3. README contains no personal path, LAN address or name.

### X5 — Public release commit, no history rewrite (Wave 2; orchestrator only; after X1–X4 and Checkpoint W)

History is NOT rewritten ([decided user 2026-12-31]). The latest commit ships clean; old commits keep their content (user-accepted). Coders do not run this.
0. Run `node tools/release-check.mjs` and paste the clean output (personal patterns and real numbers absent at HEAD).
1. Replace the tracked real fixture files with the X3 sample files (fixtures/sample-ledger.xlsx, fixtures/sample-ledger.json, fixtures/sample-expected.json).
2. Commit the Stage W + X result as one release commit (author unchanged): "Silver Ledger: gold and silver tabs, portability, public release".
3. Verify at HEAD only:
   - git grep -n -I over the tree with the orchestrator's personal-pattern list → no output.
   - git ls-files: no .xlsx except fixtures/sample-ledger.xlsx; no golden-ledger.json; no exports/.
   - git show --stat HEAD lists the sanitised docs, LICENSE, README.md.
   - powershell -NoProfile -File tools/gate.ps1 → FAIL 0.
4. Tag and push: NOT done here. The orchestrator asks the user; the user runs them.

## Checkpoint X (release readiness)

1. Gate FAIL 0; node tools/smoke.mjs 8137 --seed SMOKE → SMOKE PASS.
2. X5 HEAD verification block (items 0 and 3) → clean output pasted into docs/CHANGES.md (sanitised form).
3. git status shows only intended files; exports/ and fixtures/private/ ignored.
4. git log --oneline | head -3 shows the release commit on top; history preserved, no rewrite.

## Stage Y — Round 6 record: app rename and per-metal market state (implemented and committed 16ae282, 2026-12-31)

Not a plan: this stage was implemented and committed before this entry was written. Kept as the record; Stage W and Stage X contracts above stand unchanged. Detail lives in SPEC §14.

- **Y0 Name.** Visible name "Gold-Silver Ledger" / "Altın-Gümüş Defteri" (`app.title`, `index.html` title, manifest, README, LICENSE, comments, launcher messages in `tools/launcher.mjs` and `start-silver.cmd`). Identifiers kept for compatibility: DB `silver-ledger`; keys `silver:prefs`, `silver:textSize`, `log`, `log:gold`; format `silver-ledger-export`; server identity `{ app: 'silver-ledger', version: '3' }`.
- **Y1 Per-metal market state (bug fix).** The gold tab showed the silver reference because market state was shared and `refreshMarket` passed no metal. Market state (`result`, `fetchedAt`, `loading`) is now per metal; `refreshMarket` passes `metal` + `preferredSource` + `customUrl` from `prefs.sources[metal]`; metal switch refreshes the reference. New actions `setMetalSource(metal, source)`, `setMetalApi(metal, url)`.
- **Y2 Prefs sources.** `sources: { silver: { source: '', api: '' }, gold: { source: '', api: '' } }` in `silver:prefs`; `source` `''` (auto) or a built-in id or `custom`; `api` empty or an `http(s)` URL; invalid values dropped on read.
- **Y3 market.js.** `fetchReference` takes optional `preferredSource`/`customUrl`; custom API first when set (`sourceId 'custom'`, attribution `Data: custom API`); preferred built-in first, default order fallback; no-options behaviour unchanged. Custom API is reference-only.
- **Y4 Settings popover.** Per-metal source select + optional custom API URL input; TR/EN keys `settings.marketSource`, `settings.source.auto`, `settings.apiOptional`, `settings.sourceNote`.
- **Y5 Service worker and tests.** `CACHE_NAME 'silver-ledger-v7'` (v6 removed); `test/sw-policy.test.mjs` updated; new `test/round6-market.test.mjs`. Verification: gate `PASS 206 / FAIL 0`; release-check clean; `SMOKE PASS`; `PROBE PASS 114/114`.
