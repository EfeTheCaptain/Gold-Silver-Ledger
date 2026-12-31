# SPEC — Silver ledger app (Gümüş Defteri)

Status: DRAFT v3 for approval. Plan phase only — no source code written.
Source artifact investigated: `the private workbook` (Sheet1 only, Sheet2 empty, cols A–M, no named
ranges, no dates in the file). All figures below are verified against the file's own stored values;
the synthetic sample carries two dated rows (§2).

## 0. What the spreadsheet actually is

A cash ledger for physical silver bought and sold in Turkey, priced in **TL per gram**.

| Col | Header | Meaning |
|---|---|---|
| A | ALIŞ (gr) | grams bought |
| B | Kur | purchase rate, TL/gram |
| C | TL | `A*B` cost of that buy |
| D | SATIŞ (gr) | grams sold |
| E | Kur | sale rate, TL/gram |
| F | TL | `D*E` revenue of that sale |
| G | Kalan Gümüş | running grams held after this row |
| H | Akıllı Gramaj | grams of THIS buy lot still held |

Right-hand block (I1:L5, I7:L25) is the dashboard: totals, averages, current-rate box, and three
LOW/MID/HIGH buckets splitting the remaining grams by purchase rate within a ±8 TL band around the
held-stock average rate.

```
bought 608 g   sold 347 g   held 261 g   (18 buys, 11 sells, 0 rows both)
total cost 66227 TL   total sale revenue 38728 TL
avg buy rate (all history) 108.925987
held-stock cost 32825 TL   held-stock avg rate 125.766284
buckets (edge 8): LOW 46 g @ 113.33 · MID 157 g @ 124.13 · HIGH 58 g @ 140.07
break-even rate (whole history) 105.360153 TL/g · all-in result at 98 TL/g = −1921.00 TL
```

## 1. The rule that must be preserved exactly (user-approved) `[decided]`

Column H keeps the **dearest** grams: cheap grams are consumed by sales first, so the grams still
held are the ones bought at the highest rates. Reproduced all buy rows byte-level, and
`Σ H = held = 261`:

```
higher(r) = Σ A[j] over buy rows j where B[j] > B[r]
                        or (B[j] = B[r] and j > r)     # tie-break: later row loses
H[r] = 0                                if B[r] <= 0
      = MAX(0, MIN(A[r], held − higher(r)))            otherwise
held  = ΣA − ΣD
```

Properties observed in the file: `Σ H = ΣA − ΣD = held` exactly; ties resolved by row order
(oldest consumed first, for two lots sharing a rate); partial lots possible (a late buy lot can be
only partly held); several lots still hold grams.

Two properties this rule drives into the UI `[decided orchestrator; order-independence verified by
adversarial probe against the full ledger]`:

- **The rule is order-independent for every user-visible quantity.** It is a **closed form**,
  `f(multiset of (grams, rate) buy pairs, Σsold)` — each `H[r]` depends only on the other buy lots'
  (grams, rate) pairs and the single scalar `held = ΣA − ΣD`. Array position enters at exactly one
  point, the tie comparator for equal rates, so reordering can only permute which *index*
  represents a tied lot, never the retained `(rate, grams)` multiset. Verified directly: sorting
  the ledger ascending, descending, buys-first, and fully reversed produces identical totals,
  identical buckets, and an identical retained-lot multiset. Practical consequence, a genuine
  improvement over the spreadsheet: a UI table sort, row drag, or display filter **can never
  corrupt any number**. Row order is a *deterministic tie comparator over position, nothing more*
  — it is **not** semantic sequence data, and **no screen may present row position as meaningful**
  (a coder reading "load-bearing" would wrongly treat ledger order as data). A date, if present
  (§3), never overrides it either.
- **Scope of the verification, stated precisely.** Every user-visible figure — totals, averages,
  buckets, held cost, realised, unrealised, all-in, break-even — is invariant under reordering
  (verified four ways, `tools/probe-order.mjs`). The only thing position can affect is *which*
  same-rate lot is labelled as holding grams; no displayed quantity moves, and the lots are
  economically indistinguishable.
- **Tie behaviour is now proven, not assumed.** The discriminating test has been run:
  `tools/probe-tie.mjs` swaps **only** a tied pair of buy lots and diffs lot
  identities — result: **identity mapping identical, retained mass identical, heldCost and
  realised unchanged**. Reason: the tied lots stay fully retained, matching the stored H
  exactly. The tie comparator therefore
  exists for determinism on future data (a future partial consumption of an equal-rate pair will
  need it) but currently has **zero observable effect**: no screen may expose tie identities and
  no test may depend on identities moving.
- **Strongest correctness claim in this spec, stated in the open:** the app's costing is not
  merely self-consistent — it has been **cross-checked by a second, fully independent
  implementation** (`probe-tie.mjs` re-derives the §1 formula in its own file, importing nothing
  from `js/engine/lofo.js`) against **the spreadsheet's own stored answers, all exact**, and
  against the engine, all exact.
- **It must never be presented as HIFO.** Same-name confusion hides that the rule retains dearest
  stock, which is exactly why held cost (32,825 TL) differs from what a chronological FIFO would report.

The app ships this as the default method, named **LOFO / LCFO — lowest-cost-first-out** (lowest-cost
grams are consumed first, so the grams still held are the ones bought at the highest rates). It is
a specific-identification selection strategy in cost-tracking software, **not** textbook HIFO
(HIFO sells the dearest lot first). Honest UI naming, TR first: `En ucuz önce (LOFO)` /
`Cheapest first (LOFO)`, with a tooltip stating both: it is not textbook HIFO, and equal-price lots
are decided by ledger row order. Reproduced all buy rows byte-level, and `Σ H = held = 261`:

## 2. Facts the app must not get wrong

**Ledger rates are the user's own all-in platform prices (87.51–140.07 TL/g), and the gap to
today's market is a genuine fall in the silver price, not dealer markup.** `[verified 2026-12-20]`
Today's Turkish market quote (Turkpidya/BigPara) is buy 70.49 / sell 70.57 TL/g vs spot-implied
70.9285 TL/g (XAG $42.906502/oz × USDTRY 51.417 ÷ 31.1034768) = **−0.56%**, with the quote's own
buy/sell spread 0.11% — no large retail premium today. Dated rows supplied from bank records imply
XAG levels far above today's $42.91/oz at the FX of their dates, which closes the question: the gap
is a genuine fall in the silver price, not a premium.

Today XAG is **$42.91/oz** (tradingeconomics 2026-12-18; StoneX reported new 2026 lows 2026-10-22,
Nov 25 low $39.37). The user bought during the 2025–early-2026 run at real prices of roughly
$59–64/oz, and the dearest undated lots imply even higher. FX does not explain the gap: USDTRY rose
7.7% from the file's last-saved date (47.727) to today (51.417), which should have pushed TL prices
up, not down. **The loss is real; the app must not soften it.** Operational rule unchanged — a
fetched market price never silently feeds a profit figure — but the justification is now about
mixing dated and undated data, and about the metal moving, not about a premium.

**K2 "Top Kar" is mislabeled.** It computes `SUM(F3:F64)` = total sale **revenue**, not profit, with
a latent row-2 exclusion. The app sums all sales and labels it "Total sale revenue".

**L2 "Şuanki Kar" (the cash-basis figure) is cash-basis, not a loss.** It is revenue minus the cost of
everything ever bought, including the held cost still sitting in 261 g of silver. It conflates
two different things, and the split is verified to 2e-5 (`realised + unrealised = all-in`):

- **Realised: +5,326 TL** — the result of the closed sales, priced at the cost of the grams
  those sales consumed under the §1 rule. Needs no dates, is permanently true, and directly
  contradicts the user's stated belief that selling would be a loss: **selling already done was
  profitable.**
- **Unrealised: −7,247.00 TL at 98 · −14,416.67 TL at today's 70.53** — the result still at risk
  on the 261 g held.

**Zero losing sales among the closed sales — user's own stated discipline, consistent with the
verified realised figure.** Verbatim: *"no sale was on loss. I made sure of it. When I've sold
anything exchange rate price higher I buying. Buy part only unpredictable part."* In that sentence
"exchange rate" means the silver rate (kur), not USD/TRY. The user's stated error lies entirely on
the **buy** side: grams bought that did not rise were kept rather than cut — *"that's mistake and
loss; though I no official loss since I haven't sold silver grams yet."* App emphasis follows: the
loss side of the app frames **entry decisions and holding**; sale timing has been sound, and 100%
of the negative figure sits unrealised on the grams still held.

**Break-even for the whole history is 105.360153 TL/g.** The all-in (revenue + held × rate −
total cost) crosses zero there: below 105.360153 the position is negative, above it positive. Note
that the sheet's stored rate of 98 is now itself ~38.9% above today's market reference of 70.53 —
a stale-rate problem the app must handle (§5.7).

## 3. Confirmed decisions

| Question | Decision | Source |
|---|---|---|
| Shape | Local-first web app, no server, no account, no monthly cost, offline, installable phone+PC | `[decided]` round 1 |
| Data | On-device, file export/import to move or back up | `[decided]` round 1 |
| Costing rule | Keep the sheet's rule exactly as default | `[decided]` round 1 |
| Language | Turkish and English switchable | `[decided]` round 1 |
| Existing data | Import `the private workbook` directly; no other format | `[decided]` round 1 |
| Guidance | Wanted eventually, but **deferred to a planned section — not built now** | `[decided]` round 2 |
| Prices | All-in platform prices; **no per-transaction fee field** | `[decided]` round 2 |
| Dates | **Optional per-row field** — never required, never blocking an entry; no timeline or chart depends on it; LOW/MID/HIGH band view remains the primary screen. Three dated rows from bank records exist as import fixtures (§2). | `[decided]` round 2, refined round 3 |
| Platform integration | **Dropped** — no CSV/platform export import, no order placement | `[decided]` round 2 |
| Portfolios | **Single portfolio**, records keyed so a second could be added without rewrite | `[decided]` round 2 |
| LOW/MID/HIGH | The user's own mental model ("How much I hold per price band. Low/med/high") is the **primary screen**, not a secondary widget | `[decided]` round 2 |

## 4. Price sources (tested live today)

| Endpoint | Status | CORS | Role |
|---|---|---|---|
| `raw.githubusercontent.com/MehmetAkgul/currency-api-tr/main/v1/currencies/try-full.json` → `try.xag_gram` | 200, **no key, no rate limits**; MIT-licensed; payload **self-describing**: `{"bid":70.7397,"ask":70.7397,"updated_at":"2026-12-20T13:45:24.920Z","stale":false,"source":"fawaz"}` (README schema names it `is_stale`; accept either key, and show **per-value `updated_at` + `source` string** — silver may ride the daily last-resort source while FX is fresher, so one "last updated" for the whole payload would lie about silver) | `*` | **PRIMARY — Turkish market silver gram (TL/g)**; also carries `xau_gram` and coin denominations |
| `cdn.jsdelivr.net/gh/MehmetAkgul/currency-api-tr@main/v1/currencies/try-full.json` | jsDelivr form of the same file (identical payload, 5446 bytes); **alternate, not primary** | `*` | alternate mirror of primary |
| `turkpidya.com/wp-json/turkpidya-data/v1/gold?category=silver` | 200, no key; keyless tier returns `delay_minutes: 20`, `cache_seconds: 1200` | `*` | **Fallback** market reference |
| `api.gold-api.com/price/XAG` | 200, no key | `*` | silver USD/oz deeper fallback |
| `open.er-api.com/v6/latest/USD` | 200, no key | `*` | USD→TRY deeper fallback |

**Primary URL chosen = raw.githubusercontent**, one-line reason: **verified reachable on the
user's machine** (200 in ~203 ms, CORS `*`, identical payload) while the jsDelivr form was
**connection-refused from this machine four times on 2026-12-20 (~26 ms, ECONNREFUSED — also
refused during the earlier SheetJS probe)**. Observed fact about this machine's network on that
date, not a claim that the CDN is globally down — a local guide used the jsDelivr form
because that script ran on Android/Termux, not this PC. The fetcher must treat
refused/unreachable on the primary as a **normal fallback event** (switch source, show which
source is displayed), never an error dialog.

**Primary = currency-api-tr**, one reason: its payload carries its own `updated_at` and `stale`
flag — exactly what the §5.7 staleness requirement needs, and what Turkpidya's keyless tier cannot
give (flat 20-minute delay, rate cap, no per-value freshness). Turkpidya becomes the fallback.
**Honest caveat, stated as a requirement:** currency-api-tr is a static JSON file in a git repo —
if its GitHub Actions workflow stops, the file goes quietly stale while HTTP stays 200. The app
must therefore read and **display** `updated_at` and the stale flag, and must **never assume
freshness from HTTP 200**. Verified caveat on top of that: the README claims a 5-minute cron
(effective 0–15 min), but observed commits ran ~4–6 h apart on 2026-12-20 `[verified discrepancy]`.
**Global rule, stated once:** **no part of the UI may infer freshness from anything but the
payload's own `updated_at` timestamp** — not HTTP 200, not source reputation, not a documented
update cadence; no UI text may imply a known cadence.
**Cross-check requirement:** the app has two independent market references; when they agree within
tolerance (default 1% `[assumed]`; today they agreed ~0.4%: 70.7397 vs 70.49/70.57) it may display
a "sources agree" state; beyond tolerance it must **surface both values with neither silently
picked** — and still feed no profit figure either way.
**Attribution:** wherever a currency-api-tr number appears, credit
**"Data: MehmetAkgul/currency-api-tr (MIT License)"** — mandatory, same as "Data: Turkpidya" where
Turkpidya is shown. Only JSON is fetched, no code vendored; MIT is satisfied by the credit line
plus the MIT license notice in the About screen and `docs/`. Not usable, tested: frankfurter.dev (no CORS), three Turkish hosts (NXDOMAIN), and
various others. **No free keyless source exists for the user's own platform's all-in price**
`[verified]`. Consequence: the user's typed rate stays the default and is remembered; every fetched
number is a labelled market reference beside it, never the number feeding profit. The app
displays the source's own stated delay (keyless Turkpidya: 20 minutes) alongside the number.

## 5. Initial build scope

1. **Engine** — §1 as one pure function: ledger in → per-lot remaining + all figures out. No
   formulas in the UI layer. Guidance hooks (§7) are properties of this engine, not extra code.
2. **Import** — two entry points, one pipeline (parse → diff preview → confirm). (a) Folder-first:
   the local server (§5.11) exposes the workbook beside `server.mjs`; on a brand-new log (zero
   stored records, tombstones included) the app loads it itself, auto-confirmed on first load.
   (b) Manual: upload `the private workbook` on the Data screen, or press "Load XLSX from folder"
   (shows the normal preview; never writes rows silently). Map columns A–H, seed 29 transactions.
3. **Persistence** — on-device store, autosave, visible "last saved", **append-only immutable
   transaction log** (edits create revisions, deletes tombstone; nothing is physically destroyed),
   every record keyed by `portfolioId` (value `"default"`).
4. **Ledger screen** — add / edit / delete / reorder rows with instant recompute; entry validation
   (no oversell, no zero/negative rate, out-of-band warning); optional per-row date field (§3) that
   never blocks an entry and never affects any computation. **Reordering is presentation-only:**
   the engine result and every displayed figure must be identical before and after any reorder
   (§1 order-independence); what the store must preserve is the user's chosen row sequence, each
   row's identity, and its optional date.
5. **Range view (primary screen)** — LOW/MID/HIGH buckets with the band edge as an input
   (default 8), per-bucket average rate and grams, invariant check `Σ buckets = grams held`. This is
   the user's mental model made visible; it is the home screen, not a widget.
6. **Dashboard** — the headline per §6 framing: all-in at the active rate always with its two named
   components (realised + unrealised) side by side.
7. **Rate box (freshness is first-class)** — the active rate is stored with its **provenance** (typed
   by user at T, or fetched from source at T) and its **age is always shown** on every screen that
   renders a figure. A stale rate must be visually unmistakable with a stated numeric threshold
   (default: > 24 h old or > 10% away from the current market reference — exact constant `[assumed]`,
   display-only). **The app never presents a stale-rate-derived figure as current**: the headline
   switches to the dated label "at your saved rate of 98 TL/g (typed …)" plus a one-tap "use today's
   reference 70.53" that only ever changes the rate box on user action. Context: the sheet's stored
   98 is 38.9% above today's market — a remembered rate makes the position look ~17,700 TL better
   than today's market level (−1,921.00 vs −9,090.67). Fetched data states its own delay (§4).
8. **Export** — same-shape `.xlsx`, `.csv`, full JSON snapshot.
9. **i18n** — TR/EN over every label; TR decimal format `1.234,56` with a plain-decimal option.
10. **Portable packaging (decided)** — a **self-contained folder** the user keeps anywhere
    (USB-stick safe; nothing written to registry or Program Files; no admin rights), opened by
    double-clicking a **launcher script, not an installer .exe** (rejected: needs signing, triggers
    unknown-publisher warnings). "Portable" guarantees: the folder works when moved or copied, and
    user data stays inside the folder's own storage or its exports. **Data-location footgun:** the
    ledger lives in the browser profile's IndexedDB keyed by origin, *origin includes the port* —
    so the launcher must serve a **fixed default port** (lock it; see ROADMAP C8), or a port change
    makes the user's saved ledger appear to vanish. The browser's "Install" PWA button stays an
    optional later extra, not a plan item.
11. **Launcher script `start-silver.cmd`** — resolves the Node runtime in order: a `node.exe`
    bundled beside the app, then PATH; **never a hardcoded absolute dev path**; starts the existing
    static server (`server.mjs` per File map — `tools/serve.mjs` already exists on disk and can be
    promoted); on default port busy, first detects whether the running server is this app (then
    just opens the browser) and otherwise warns visibly before using another port, because a port
    switch switches data origins (§5.10); opens the app in the default browser; if the browser
    supports it, shows an "install as app" hint, never a requirement.
12. **Phone-width responsive, offline-capable app shell** — manifest + service worker (the
    browser-"install" path rides on these and remains optional; the launcher is the primary way in).

Initial build done when the imported file reproduces: 261 g, 108.925987, 32825, −1,921.00 at
rate 98, buckets 46 / 157 / 58, break-even 105.360153, realised +5,326, and the
realised + unrealised = all-in identity to within 2e-5. Dates participate in no golden value.

**Amendment — folder-first import (implemented and verified; supersedes any "manual upload only" wording).**
1. Discovery (`server.mjs`, dependency-free, 127.0.0.1 only): candidates beside the server with
   extension `.xlsx`, `.xls`, `.csv`; excluded: `~$*`, dotfiles, own exports `silver-ledger*`.
   Preference: name containing gümüş/gumus/satış/satis, else alphabetically first.
   Exported helpers: `pickSheetFile(names)`, `findSheetFile(dir)`.
2. Endpoints (GET, `cache-control: no-store`): `/__sheet` → `{ "name": string|null, "size": number|null }`;
   `/__sheet/file` → chosen file bytes with spreadsheet content-type, 404 when none. The service
   worker never intercepts paths starting `/__`.
3. Auto-import runs only when the log holds zero records ever. Then the app fetches `/__sheet/file`
   and runs the §5.2 pipeline. Any existing record, deleted rows included, disables auto-import for
   that log permanently: deletions are never undone and reloads never duplicate.
4. No workbook in the folder: manual picker remains. Empty screens carry a hint: the workbook in the
   folder loads on start; otherwise pick it on the Data screen.
5. Verified in a fresh browser profile with no clicks: 29 ledger rows; held 261 g; buckets
   46 / 157 / 58; break-even 105.360153; invariant OK. Reload keeps 29 (no re-import). The
   button shows preview 0 added / 0 changed / 0 removed and writes no records.
6. Golden values, costing rule and §7 deferred list are unchanged by this amendment.

## 6. Headline framing — realised and unrealised, side by side

`[decided orchestrator, reversible]` The previous draft's headline ("all-in + break-even as the
rate to wait for") is **removed**: casting break-even as the wait-for number invites holding
through a genuine downtrend — precisely the situation this data now shows. New design:

- **The headline is the all-in position at the active rate, always rendered as two named
  components side by side:**
  - *"Already banked — completed sales: +5,326 TL"* (realised; date-free, permanently true)
  - *"Still at risk — 261 g held: −14,416.67 TL"* (unrealised, at today's reference 70.53)
    — example basis note: **70.53 is the reference observed on 2026-12-20**; the app computes the
    headline **live** from the current reference and must never hard-code it. The golden gates that
    cite 70.53 are fixed test-fixture values, not claims about today's market.
  - with the all-in sum shown with them (−9,090.67 TL today). At the sheet's stored rate 98 the
    same split reads +5,326 / −7,247.00 / −1,921.00.
  - Rationale: this is the only framing simultaneously honest about the real loss, creditable
    about the profitable closed sales, date-free, and impossible to misread as one catastrophic
    figure — it directly replaces the conflation the sheet's L2 commits.
- **Held average (125.766284) and break-even (105.360153) stay on the range/lot view**, labelled context,
  never targets or thresholds to "beat". Comparing a sale price to the held average overstates the
  loss by an order of magnitude at today's prices.
- The app never says buy, sell, or wait. It names the two components and their definitions; the
  conclusion stays the user's. This is framing, not investment advice.
- **"No official loss until sold" — display implication.** The user distinguishes their accounting
  label (nothing is an official loss while grams remain unsold) from the economic reality. The app
  must show the unrealised figure clearly and **without arguing about whether it counts as a loss**
  (no "you have actually lost X" verdict, no "it's only a paper loss" softening), and **without
  implying the user should sell**. Wording direction only: label it with what it is — the result if
  the held grams were valued at the active rate — and leave the interpretation to the user.

## 7. Guidance — planned, NOT built in the initial release `[decided]`

The user wants the app to eventually "guide future buy/sell operations", and maybe forecasting
after that ("that's future plan"). Day-to-day guidance behaviour is explicitly kept "to be planned".
Nothing in this section is built now.

**(a) Structural hooks the initial build must already have** so guidance can be added later without
a rewrite — all three are already in §5 scope, listed here so they are never de-scoped:

- The **pure engine**: every figure is `f(ledger)` with no UI state inside it. Guidance later means
  new consumers of the same function, not a refactor.
- The **append-only immutable transaction log**: any future guidance layer can replay full history
  without trusting the UI's current view.
- The **single `portfolioId` key** on every record: a second ledger or a second metal later is new
  data, not a schema migration.

**(b) Deferred**: any buy/sell suggestion, target-rate nudging, hold/sell signals, forecasting,
alerts. Will not be designed in detail until the guidance research arrives.

**(c) Non-goals, permanent**: the app does **not** connect to the user's trading platform, does
**not** place or automate orders, and does **not** claim to predict prices. Any future guidance
feature stays inside these lines.

**(d) Optional notification hook, deferred — designed now so it is not a rewrite `[decided]`.**
The app may later POST to the user's **own ntfy server** — verified live today at
a local-network address on a headless Android device (host set by the user; SearXNG also runs
there on :8081; both ports returned 200 at probe time). Constraints when it is built: **off by
default**, requires the user to enter the server URL and topic themselves, **never required for
the app to work**, introduces **no server-side dependency**. One line of principle: the app stays
local-first; ntfy is an optional LAN-side convenience the user already owns.

**(e) Design constraint the existing alert exposes — for any future alert threshold.** The
user's running script uses a remembered constant (`THRESHOLD = 120` TL/g) against a market now at
~70.74, so **it has never fired and silently never will** — a remembered number stops meaning
anything as the market moves away. Any future alert threshold must be **derived from the ledger**
(band structure, LOFO consumed cost, break-even 105.360153) rather than a remembered round number.
This is a note for the future guidance design, not a feature now.

## 8. Improvements — kept and re-ranked

Phase 2, after the initial build works. Each item traces to an observed defect. Re-ranked for this
user: the price-band mental model leads.

| # | Improvement | Why (evidence) |
|---|---|---|
| 1 | **Lot register** — every lot's bought / sold / remaining / rate / held-cost, visible directly | 14 of 24 lots partially or fully consumed is hidden behind a SUMPRODUCT only the author can read |
| 2 | **Honest named P&L cards** — "cash in hand from sales" vs "money still in silver" vs "all-in result if sold at X" | The sheet's cash-basis cell reads as a catastrophe; the true all-in figure is −1,921.00 — a large misread |
| 3 | **Break-even on the range/lot view, labelled context** — shown **only** there, never on the dashboard: not as headline, not as a target, not as "the rate to wait for" (that framing was explicitly removed in §6, and a 105.360153 card sitting beside today's 70.53 reference would read as a wait number 41% above the market) | 105.360153 answers "am I ahead?" and the sheet never states it; §6 owns its placement — dashboard headline is all-in with the realised/unrealised split |
| 4 | **Rate what-if slider** — drag a rate, watch all-in P&L and held value move, with break-even and current rate as marked stops | Sensitivity is steep (−12,538 at 80 → +13,252 at 120); the sheet has one hard-coded what-if |
| 5 | **Sale-above-cost confirmation, per lot, date-free** — for every sale, confirm the rate exceeds the cost of the specific grams it consumes under §1 LOFO, and show the per-sale margin. This is a **positive confirmation of the rule the user already follows** — they state *"no sale was on loss. I made sure of it"* (verified: realised +5,326 across the closed sales, zero losses) — **not an alarm accusing them of a mistake**. The held average is not the comparison basis: 125.766284 is an artifact of LOFO retaining dearest grams, not a market fact, and a below-it alarm would fire on nearly every conceivable sale today. Under LOFO a new sale consumes the cheapest still-held grams, so a sale can be profitable far below the held average — exactly the insight the user is missing | Sells ran 98.218–130.000 against consumed-lot costs that vary by band; the sheet shows no per-sale confirmation of the discipline the user actually applies |
| 6 | **"Entry price vs today's market" gap view** — how far each LOW/MID/HIGH band sits above today's reference, i.e. where the loss is concentrated. Uses only the user's own prices plus one current quote; invents nothing, needs no dates | Early rows traded at real $59–64/oz and dearest undated lots higher, while today's market is $42.91/oz; the shortfall is a real price fall, and its distribution across bands is invisible in a single aggregate |
| 7 | **Sell-plan helper** — given a target TL, show which lots a sale would consume (cheapest-first) and how many grams that takes. **Verdict: kept — user has never sold at a loss and the discipline holds, so the helper's value is the exit eventuality, not a critique of past sales**: it lets the user ask "if I did sell N grams at rate R, which lots go and would that clear their cost?" and it shares the same consumed-grams function as #5. | The rule already encodes "sell cheap first"; inert arithmetic, not advice |
| 8 | **Costing-method toggle** — sheet rule / chronological FIFO / weighted average, differences called out | The same ledger gives a different held cost under each method — a multi-thousand-TL spread one number would hide |
| 9 | **Undo / edit history** — every recomputation is derived, deletes tombstoned | The ledger log (§5.3) already records revisions; this surfaces them |
| 10 | **Backup discipline** — timestamped snapshots, restore, stale-backup reminder | On-device storage is the only copy; browsers clear it without warning |
| 11 | **Entry validation hardening** — reject oversell, negative rates, out-of-band warning | Already in §5.4 baseline; this item extends it with lint over imported history |

Dropped, with reasons (all `[decided]` by the user in round 2): fee/spread field (prices are all-in platform prices), mandatory dates + backfill prompt + all time-based
charts (dates typed by hand were "kind irrelevant"; a per-row date stays optional, §3, and never
feeds a computation), platform/CSV import (not possible, not needed),
multi-portfolio UI (single portfolio; the `portfolioId` key leaves the door open with no UI).

## 9. Out of scope

No server, database, login, or paid dependency. No rewriting of the sheet's costing rule. No
substitution of market/spot price for the user's own rate. No required dates, timelines, or
time-based charts (a per-row date is optional and computational-inert, §3). No fabricated numbers
of any kind.

## 10. Open items

Items 1–3 of the previous draft are **RESOLVED** by round-2 answers and moved into §3: no fee
field; dates dropped; single portfolio. Genuinely open:

1. **Guidance plan details** — user's own choice to keep this "to be planned"; the anchoring research
   note arrives separately and §6–§7 may be revised when it does. Nothing blocks the initial build.
2. **Headline framing** — now `[decided orchestrator, reversible]` (§6: all-in always with
   realised/unrealised side by side; "break-even as the wait-for rate" removed). Confirm it reads
   clearly to the user at first real use; it is reversible without structural change.

---

## 11. UI round 2 — amendment (2026-12-27)

Responds to the user's Bands screenshot feedback plus the three pending items from the previous
message. Nothing in §0–§2 (golden values, LOFO rule, order-independence) or §6–§7 (headline
framing, guidance quarantine) changes. Visual design choices below are `[decided planner,
delegated by user]`; items copied from the user's messages are `[decided user]`.

### 11.0 Assumptions (rejected only if the user says so)

- **A-U1** `[assumed]` "Predict/plan easier" is served by **factual, date-free arithmetic tools**
  (what-if rate explorer, band-to-reference gaps, lot register, named totals) — never by price
  forecasts, trend lines, or buy/sell/hold suggestions. §7(b) and §7(c) stand unchanged.
- **A-U2** `[assumed]` `computeBuckets` (`js/engine/buckets.js`) may gain **additive, read-only**
  fields (`minRate`, `maxRate`, `lots`) so band spans and lot→band membership come from the single
  engine loop instead of being re-derived in UI code. No existing field, golden value, or rule
  changes. Alternative rejected: recomputing band membership in `range-view.js` would duplicate
  the `heldAvg ± edge` boundary rule in two places.
- **A-U3** `[assumed]` Per-sale historical cost attribution (§8.5) is **deferred**, and not for
  budget reasons alone: it is **incompatible with §1 order-independence**. Under closed-form LOFO
  a sale consumes "the cheapest still-held grams" as an aggregate, not a specific lot; assigning
  lots to individual historical sales requires simulating sales in row order, which makes row
  position carry meaning that moves displayed numbers. Only aggregate `realised` (+5,326 TL)
  is order-independent and safe to show.
- **A-U4** `[assumed]` Data becomes a **fourth real screen**, not a scroll anchor on Ledger.
  Reason: a real screen gets an honest `.active` nav state via the existing `snapshot.screen`
  mechanism, a distinct `data-screen` container for probes and users, and removes a hidden
  block from the bottom of Ledger. Scroll anchors fight `isEditingContainer()` re-rendering and
  never produce a truthful `aria-pressed`/`active` state without extra state. Sole owner of
  import/export/about on screen is the new Data screen; Ledger no longer renders them.
- **A-U5** `[assumed]` The what-if slider (§8.4) lives **on the Range screen**, not Dashboard, with
  break-even as a marked reference on the axis. Reason: §8.3/§6 forbid showing break-even on the
  Dashboard, while §8.4 wants break-even on the what-if scale; putting the slider on the rate map
  satisfies both without revising §6.

### 11.1 Bands + market rate merge (replaces the per-card fill bars)

**Why the old bars are removed** (`[decided planner]`): each `.band-bar-fill` was
`bucket.grams / heldGrams` drawn inside its own card. Its maximum ("full") is `held`, which a band
can reach only when the other two bands are empty, so "full" meant nothing and the three bars
could not be compared as a distribution. Every new graphic encodes a named variable with an
explicit scale.

Range screen (`js/ui/range-view.js`, root `<section class="card" data-screen="range">`) top to
bottom. Block headings use `<h3 class="card-title">`: `range.chartTitle` immediately before the
rate map, `range.sliderTitle` immediately before the explorer, `range.shareTitle` immediately
before the share bar, `range.gapTitle` immediately before the gap chips (omitted with the gap
chips when market reference is unavailable).

1. **Title + band-edge control.** Keeps `id="band-edge"`, `data-action="band-edge"`, and existing
   `min`/`max`/`step` attributes and `value > 0 && value <= 100` `change` guard via
   `actions.setBandEdge` (behaviour unchanged). Label key `range.bandEdge`
   becomes **`Bant Sınırı (±TL/g)` / `Band Edge (±TL/g)`** — the old `(%)` was **wrong**: edge is a
   TL/g rate distance (`buckets.js`: `rate < heldAvgRate - edge` → low), never a percentage. A ⓘ
   tooltip (`range.bandEdgeTip`) explains what the edge does, interpolated with `{edge}`.
2. **Rate map (`div.rate-map`, `data-rate-map`)** — one shared horizontal scale in **TL/g**:
   - Lanes top→bottom: `ref/active` marker band header row (ticks + legend below, not overlapping
     flags), then three band lanes `low`, `mid`, `high` (`div.rate-map-lane[data-band="low"]` etc.),
     each containing: lane label (`range.low`/`mid`/`high`), a positioned track with one segment
     `div.rate-map-seg[data-band="low"]` spanning from `startPos` to `endPos` (the **actual
     minimum and maximum held lot rate** in that band from the engine), a small tick at `avgPos`
     (band average rate), and a text line with grams and average rate (`46 g · Ortalama Kur:
     113.33 TL/g`). Segments have fixed bar height (10px), never width-from-grams.
   - **Scale bounds** come from pure `js/ui/band-scale.js` (`buildRateAxis`): minimum and maximum
     are taken over **all** band lot rates plus **all present markers** (`market ref`, `active
     rate`, `heldAvg`, `breakEven`), then padded outward by `6%` of the span on each side (floored
     at 0). Because `min`/`max` are computed **including** the market reference, a reference far
     below the bands (e.g. 70.53 vs ~108–138) **always lands inside the axis at the lower end**
     with a visible empty gap before the LOW segment — it is never clipped, never drawn outside
     0–100%, and the gap itself is the honest visual statement.
   - Four markers on the axis (`div.rate-map-mark`, `data-marker="ref|active|heldAvg|breakEven"`),
     positioned with `left: (pos*100)%`:
     - `ref` (`◆`, `--mark-ref`) — only when a market reference value exists; tooltip
       `range.markRefTip` carries `{value}`, `{source}` (**the attribution text from the chosen
       market candidate, satisfying §4 credit wherever the number appears**), and `{updated}`.
     - `active` (`●`, `--text`) — only when `state.rate.value` is finite; tooltip `range.markActiveTip`.
     - `heldAvg` (thick tick, `--band-mid`) — always when held > 0; tooltip `range.heldAvgNote`.
     - `breakEven` (`▾`, `--mark-breakeven`) — always when held > 0; tooltip `range.breakEvenNote`.
     Marker labels are **not** placed as floating text next to each tick (they collide when active
     98 and break-even 105.360153 are wide); instead a **legend list** (`.rate-map-legend`, four inline
     items `◆ Piyasa Referansı: 70,53 TL/g` etc.) lists each present marker's name + formatted
     value with its own ⓘ tooltip. That is collision-free at any screen width. ~~(legend list superseded by §12.14.2: labelled mark rows under the axis)~~
   - **Market missing** (`!state.market.result || value == null`): `ref` marker and `ref` legend
     item are omitted; nothing is substituted for them.
3. **What-if rate explorer (`div.explore`, `data-explore`)** — §8.4 on Range view:
   - `<input type="range" data-action="explore-rate">` with `min = axis.min` floored down and `max = axis.max` rounded up to the nearest `0.25` multiple (an HTML range input snaps values onto `min + k*step`, so bounds must sit on the grid or active rate 98 / dragged 90 land on 97.999958 / 89.999958 and the readout disagrees with computed figures; rendered `value` is snapped to the same grid and clamped to `[min, max]`; rate map and axis labels keep using unrounded `axis.min`/`axis.max`), `step="0.25"`.
     Value stored **only** in `drafts.range.sliderRate` (string). Initial value when
     `drafts.range.sliderRate` is absent/invalid: active rate if finite > 0, else `heldAvg`.
     `input` event updates only `drafts.range.sliderRate` and the readout spans in place (no state
     action, no `setRate`, no re-render while dragging); `change` also updates drafts only.
     Render always reads the slider position back from `drafts.range.sliderRate` so the 300 ms
     `focusout` re-render in `main.js` never resets it.
   - Readout (`div.explore-readout`): three items — `range.exploreAt` (`Kur: {rate}`) with the
     chosen rate formatted, `range.exploreUnrealised` (`Bekleyen Değer`) = `figures.unrealisedAt(r)`,
     `dash.allIn` = `figures.allInAt(r)` — signed with `value-pos`/`value-neg`, plus the formula
     caption `range.exploreUnrealisedDef` and sentence caption `range.sliderCaption` ("This does
     not change the active rate"). Unrealised/all-in here are **at the chosen exploration rate**,
     labelled as such, never presented as today's current figures.
   - Break-even tick is already on the map directly above; the explorer readout never says "needed
     to reach" or "target" (§6).
4. **Gram distribution bar (`div.share-bar-wrap`)** — the honest replacement for the three fill
   bars: one single horizontal bar `div.share-bar` with three segments
   `div.share-seg.share-seg--low|mid|high` whose `width` is `grams / totalBucketGrams × 100%`
   (fills are relative to **total held grams**, so the whole bar IS 100% = all held grams; a band
   filling its segment means that band holds all held grams — self-explanatory). Each segment has
   `title`? **No** — uses the ⓘ tooltip pattern via a focusable overlay or a legend row of three
   ⓘ items (`range.bandTip` per band). Below the bar, three legend chips (LOW/MID/HIGH swatch +
   label + grams + share % via `formatPercentDigits`) each carrying `range.bandTip`.
5. **Band summary & context block (replaces the 3 band cards' data, keeps every required string):**
   - Per band a compact summary row/chip list with `range.grams`, `range.avgRate`, and band gap:
     - `div.gap-chips` (only when market ref exists): three chips (`range.gapChip` label
       `{band}: {pct}`) where `pct = formatPercentDigits((bandAvg - ref)/ref, 1, { ...opt, sign: true })`
       (`+` prefix when band avg sits **above** market reference, `-` when below — sign and magnitude
       are the non-colour cue). Tooltip `range.gapTip` with `{avg}`, `{ref}`, `{pct}`.
     - `range.heldTotal`, `range.heldAvg` values as today (`range.heldAvgNote` shown as caption),
       `range.breakEven` value + `range.breakEvenNote` caption as today.
     - Invariant pill unchanged (`range.invariantOk`/`range.invariantFail` + `pill-ok`/`pill-warn`).
   - **Empty ledger path unchanged**: still renders `range.empty` **and `ledger.emptyHint`**
     (`test/folder-sheet.test.mjs:193` asserts `range-view.js` contains `ledger.emptyHint`).

### 11.2 Tooltip mechanism (CSS-only, hover + keyboard + touch)

Pure CSS component (no JS listener, no new module; survives full innerHTML re-renders because it
has no state):

```
<span class="tip[ tip--end]" tabindex="0">
  <span class="tip-icon" aria-hidden="true">ⓘ</span>
  <span class="tip-body" role="tooltip" id="{id}">{text}</span>
</span>
```

- Trigger `<span class="tip">` has `tabindex="0"`, `aria-label` set to a short label (e.g. the
  nearby label text or `range.bandEdge` / band label), `aria-describedby="{id}"`. IDs are
  deterministic per screen render (`tip-band-edge`, `tip-mark-ref`, `tip-band-low`, etc.) and
  unique within the screen.
- CSS: `.tip { position: relative; display: inline-flex; }`; `.tip-body` hidden by default
  (`display: none`); `.tip:hover .tip-body, .tip:focus .tip-body { display: block; }`. Using
  `display: none` (not opacity alone) keeps hidden tooltips out of layout and out of overflow
  checks. On touch devices tapping a `tabindex="0"` span focuses it, which opens `:focus` until
  the user taps elsewhere (blur). Escape/blur naturally closes it. No JS needed.
- `.tip-body` styling: `position: absolute; bottom: calc(100% + 6px); left: 0; width: max-content;
  max-width: min(280px, 70vw); white-space: normal; z-index: 40;` themed via `--tip-bg`,
  `--tip-text`, `--tip-border`, subtle shadow. Variant `.tip--end .tip-body { left: auto; right: 0; }`
  **must** be applied to right-aligned triggers (HIGH band chip, rightmost gap chip, break-even
  legend item when last, footer checkbox hint if wrapped in a tip) so tooltips near the right edge
  open inward and never push page width. Acceptance invariant: **no open `.tip-body` bounding rect
  extends outside the viewport horizontally** and `document.documentElement.scrollWidth <= innerWidth`
  at 390px whether or not a tooltip is open.
- Sentence case inside tooltips (they are full sentences, §11.6).

### 11.3 Data screen — real fourth screen

- `js/state/app-state.js` `setScreen` accepts `'data'` alongside `'range'`, `'dashboard'`,
  `'ledger'`. Default screen stays `'range'`.
- `js/main.js`: imports `* as dataView from './ui/data-view.js'`; `SCREENS` includes `data:
  dataView`. `renderNav` `isActive = item.key === snapshot.screen` (no `data` special case), click
  always calls `app.setScreen(item.key)`. Removes `drafts.ledger.showData` and its special branch.
  Keeps `controllerchange` handler (`test/folder-sheet.test.mjs:199`) and `autoImportFolderSheet`.
- `js/ui/data-view.js` (new module, exports `render(ctx)` and `bind(root, ctx)`):
  - Root `<section class="card" data-screen="data">`, `<h2 class="card-title">` with `data.title`,
    hint paragraph `data.hint` (sentence).
  - Owns, verbatim behaviour moved from `ledger.js:147-195` and its `bind` handlers:
    file input `data-action="import-file"` (`.xlsx,.xls,.csv`), folder button
    `data-action="import-folder-sheet"` (rendered when `location.protocol` is `http:`/`https:`),
    import preview `data-import-confirm` with `confirm-import`/`cancel-import`, export buttons
    `export-xlsx`/`export-csv`/`export-json`, and About card (`data.about`, `data.aboutText`,
    `data.licenseNote`).
  - Status messages from folder-import lookup write to a `.status-line` **inside `root`**
    (`root.querySelector('.status-line')`, falling back to footer via state.error where already
    handled), not a document-global query that could hit another container.
  - `render` includes the string `import-folder-sheet` (satisfies updated wiring test).
- `js/ui/ledger.js` deletes the entire `.data-block` section, the `showData` draft read, and all
  import/export/folder/toggle handlers (including the `import { fetchFolderSheet }` import).
  Ledger renders only: title, summary strip (11.4), table, reorder note, add form, edit form,
  status line. Ledger keeps its own `.status-line` for row add/edit errors.
- Import pending state (`state.pendingImport`) survives navigating away and back (it lives in
  app-state), and Data screen renders the pending preview on arrival.

### 11.4 Ledger visual clarity

- **Summary strip** above the table (`.ledger-summary`, three `.ledger-summary-item` chips):
  - `ledger.summary.buy` (`Alım: {count} · {grams} · {tl}`), counts = `rows.filter(kind==='buy').length`,
    grams/TL from `figures.totals.gramsBought` and `figures.totals.totalCost` (never hand-summed in
    view if figures present; fall back to computing from rows only if `figures` is null).
  - `ledger.summary.sell` with `gramsSold` and `totalRevenue`.
  - `ledger.summary.held` with `gramsHeld` and `heldCost`. All three templates name cost vs
    revenue explicitly and use exact strings listed in §11.6 (`{count}` is row count, not grams;
    `{grams}`, `{tl}`, `{cost}` are pre-formatted with `fmt`).
- **Buy/sell distinction** (colour + non-colour cue together):
  - Tür/kind cell renders `<span class="kind-chip kind-chip--buy">▲ Alım</span>` for buy and
    `<span class="kind-chip kind-chip--sell">▼ Satış</span>` for sell. Text label (`ledger.kind.buy`
    / `sell`) and the ▲/▼ glyph are the non-colour cues; `▲`/`▼` are `aria-hidden` glyph spans.
    CSS colours from new vars `--buy/--buy-bg/--buy-border` and `--sell/--sell-bg/--sell-border`
    (§11.7 list), never `--danger` (the delete button owns danger red).
  - Same chip classes are applied to the `buy`/`sell` `<select>`? **No** — leave form `<select>`
    unstyled by chip classes so native dropdown layout is untouched.
- **Money direction colour on the TL column:** TL cell classes `row-num cell-num value-pos` for
  sell (`tl > 0`) or `value-neg` for buy (`tl < 0`, falls back `value-neg` only when negative —
  use `tl >= 0 ? 'value-pos' : 'value-neg'`). The signed text from `fmt.formatSignedTL` already
  prints `+` for positive and `-` for negative, so sign is a non-colour cue. Keep `formatSignedTL`
  (signed TL of the row = revenue in / cost out — add a one-line column caption under the table?
  **Yes**: change `ledger.reorderNote`? Keep `ledger.reorderNote` untouched and add new sentence
  hint key `ledger.tlNote`: TR `'TL sütunu satır tutarıdır: alımda ödenen (eksi), satışta elde edilen
  (artı).'` / EN `'The TL column is the row amount: paid out on a buy (minus), received on a sale
  (plus).'`). Rendered right after `.reorderNote` as `<p class="hint">`.
- **Number alignment & legibility:**
  - Grams, rate, TL `<td>` get class `cell-num` (`text-align: right`, `font-variant-numeric:
    tabular-nums`); their `<th>` also get `cell-num` so headers align with figures. Date `<td>` and
    `<th>` stay left-aligned (date cell keeps plain text, drop `row-num` grey from date or keep —
    drop `row-num` from date so dates read in normal `--text` colour instead of faint grey).
  - Remove `width: 1%` squeeze on numeric cells? `.row-num` had `width: 1%` and `color:
    var(--text-faint)` (grey numbers!). Numeric cells now use `cell-num` **without** `row-num` so
    numbers render in `--text` (not faint grey) and size to content; `.row-actions` keeps `width: 1%`.
    CSS rule `.cell-num { text-align: right; font-variant-numeric: tabular-nums; color: var(--text); }`
    and `.cell-num.value-pos/.cell-num.value-neg` override colour via existing `.value-pos`/`.value-neg`
    (place `.cell-num` before `.value-pos` in cascade or give `td.cell-num.value-pos` specificity so
    signed colours win). Spec: use `td.cell-num { color: var(--text) } td.cell-num.value-pos { color:
    var(--value-pos) } td.cell-num.value-neg { color: var(--value-neg) }`.
  - Keep `.ledger-table { min-width: 560px }` inside `.table-wrap { overflow-x: auto }` — sideways
    scrolling stays **inside** `.table-wrap`, page `body` never overflows horizontally at 390px.
- **Row action buttons:** markup classes (`btn btn-sm`, `btn btn-icon btn-sm`, `btn btn-danger
  btn-sm`) and CSS `.row-actions` rules at `css/app.css:487-516` (34px height/min-width, 6px
  `margin-left` gap) are **untouched**. Verified contract: 4 buttons per row, each 34px high, 6px
  horizontal gaps, zero overlap.

### 11.5 Dashboard additions (factual only — SPEC §8.1, §8.2, §8.6 support)

Render a wrapper `<div data-screen="dashboard">` containing three sibling `<section class="card">`
blocks in the exact order below (headline, totals, lot register). Probe contract:
`[data-screen="dashboard"]` exists once and contains these blocks in this order:

1. **Headline (existing 3 parts, `data-realised`, `data-unrealised`, `data-all-in` kept):**
   - `data-unrealised` definition now shows `dash.definition.unrealised` = **exact** TR
     `Mevcut Gram × Aktif Kur − Yapılan Maliyet`, EN `Held Grams × Active Rate − Held Cost`
     `[decided user]`.
   - Break-even and held average stay OFF the dashboard (§6, §8.3) — the lot register below shows
     per-lot rates, never a break-even card.
   - When `rate.value` is missing (today the whole dashboard collapses to `dash.needRate`):
     still render realised (rate-independent) with its value, unrealised and all-in showing `—`
     and `dash.needRate` hint. **Totals strip and lot register always render regardless of rate.**
2. **Named totals strip (`div.totals-strip`, `data-totals`)** — completes §8.2, four cells
   (`dash.totalsTitle` heading above it):
   - `dash.totalsBought` (`Toplam Alım`): value `formatGrams(gramsBought)` + note
     `dash.totalsCost` (`Maliyet: {tl}`).
   - `dash.totalsSold` (`Toplam Satış`): `formatGrams(gramsSold)` + `dash.totalsRevenue`
     (`Hasılat: {tl}`) — explicitly named **revenue**, fixing the K2 "Top Kar" mislabel lesson.
   - `dash.totalsHeld` (`Bekleyen Gram`): `formatGrams(gramsHeld)` + `dash.totalsHeldCost`
     (`Yapılan Maliyet: {tl}`).
   - `dash.avgBuyAll` (new label `Genel Alım Ortalaması` / `Overall Average Buy`): value
     `formatRate(figures.avgBuyRateAll)` + note `range.heldAvg`? No — note is static caption
     `dash.avgBuyAllNote` (new sentence key: TR `'Tüm alımların ağırlıklı ortalaması; elde
     tutulanla karıştırma.'` / EN `'Weighted average of all purchases; differs from the held
     average.'`). Gives context why all-history avg buy (108.925987) ≠ held avg (125.766284).
   - All four numbers are rate-independent engine outputs; stale-rate logic never touches them.
3. **Lot register (`div.lot-register`, `data-lots`, heading `dash.lotsTitle`):**
   - Pure helper `js/ui/lot-register.js` exports
     `buildLotRegister(ledger, buckets) -> [{ index, rate, bought, consumed, held, heldCost, band }]`
     where `band` is `'low' | 'mid' | 'high'` (looked up from `buckets[band].lots` by matching lot
     `index`, fallback: compare `lot.rate` to `buckets.heldAvgRate ∓ buckets.edge`), rows are
     `ledger.lots` sorted by `(rate asc, index asc)` — cheapest-first, the engine's own consumption
     order, **not** ledger row order — and **all** lots are included (24 rows on golden: 14 with
     held > 0, 10 fully consumed). `heldCost = held * rate` computed per lot by the helper; totals
     equal `heldCost` sum to `figures.heldCost` within 1e-6.
   - Render: caption line `dash.lotsCount` (`{total}` = total lots, `{held}` = count with held > 0),
     then a table `<table class="ledger-table lots-table">` inside `.table-wrap` with columns:
     `ledger.col.rate` (Kur, right-aligned `cell-num`), `dash.lots.band` (Bant chip
     `kind-chip band-chip band-chip--low|mid|high` reusing band colours, text `range.low/mid/high` —
     non-colour cue is the chip text), `dash.lots.bought` (Alınan), `dash.lots.consumed`
     (Tüketilen), `dash.lots.held` (Kalan), `dash.lots.heldCost` (Kalan Maliyet, formatted with
     `formatTL`). Fully consumed rows (`held === 0`) get class `lot-consumed` (muted `--text-faint`
     text) — visually showing 10 lots fully consumed vs 14 still holding grams. Footer summary row
     (`<tfoot>`) with totals: bought 6080 g, consumed 347 g? — consumed per lot sums to
     `gramsBought − gramsHeld` = `gramsSold` ✓ (identity `consumed = bought − held` per lot makes
     `Σ consumed = gramsBought − gramsHeld = gramsSold` exactly — assert in test!).
   - Footnote `dash.lotsNote` (sentence): lots ordered cheapest first; a new sale consumes cheapest
     first (LOFO). No buy/sell recommendation wording.
   - Pure helper returns data only (numbers + band key); formatting stays in `dashboard.js`.
4. **Empty ledger:** if `!figures` → existing empty card; if `figures` exists but zero rows, lot
   table renders empty state `range.empty` and totals show zeros (never `NaN`).

### 11.6 i18n — exact label changes, new keys, casing rule

**Rule** `[decided user]`: short UI labels (nav items, field labels, button labels, card titles,
column headers, status pills with no verb clause, formula captions of the `A × B − C` form) use
**Title Case in both languages**. Full sentences (definitions, hints, captions with a verb
predicate, warnings, stale reasons, tooltips) stay **sentence case** (first word + proper nouns +
acronyms only).

Turkish casing rules coders MUST apply (do not use `.toUpperCase()`/CSS to fake it; write the exact
strings in `DICT`):
- Turkish alphabet: `i → İ` (dotted capital İ), `ı → I` (dotless capital I). Example: `Sınırı` →
  `SINIRI` (never `SINIRİ`); `İçe` stays `İçe`; `Dağılımı` → `DAĞILIMI`.
- Multi-word Turkish labels capitalise **every word** (including `-ı/-i` possessive suffixes:
  `Kur Haritası`, `Bant Sınırı`, `Piyasa Referansına Uzaklık` — postposition/suffix after space:
  `Referansına` is one word, capitalise its initial R only).
- English Title Case: capitalise all words except articles/short prepositions/conjunctions
  (`a, an, the, and, or, of, to, at, from, in, on`) **when they are not the first or last word**:
  `Use the Market Reference`, `Held Grams Valued at the Active Rate`, `Load the XLSX from This Folder`.
  Compound last/head words keep internal caps as natural (`Break-Even Rate`, `All-In`).
- Existing CSS `.card-title { text-transform: uppercase }`, `.field-label { text-transform:
  uppercase }`, `.pill { text-transform: uppercase }` **must be removed/changed to `none`** in
  `css/app.css` — otherwise CSS re-shouts Title Case into ALL CAPS and defeats the user's rule
  (and Turkish `i` CSS-uppercased by browser locale rules can produce `I` in `Sınırı`/`SINIRI`).
  Keep letter-spacing modest (`0.02em`) or none for `.card-title`/`.field-label`. `.pill` becomes
  `text-transform: none` so `'Toplamlar Tutuyor'` renders exactly with its Turkish dots.

**Exact value changes** (keys unchanged; every listed key updates in BOTH `TR` and `EN` as shown,
or only the listed side when marked TR-only/EN-only):

| Key | TR new value | EN new value |
|---|---|---|
| `rate.yourRate` | `Kendi Kurun` | `Your Own Rate` |
| `rate.reference` | `Piyasa Referansı` | `Market Reference` |
| `rate.value` | `Piyasa Referansı: {value}` | `Market Reference: {value}` |
| `rate.provenance.typed` | `Elle Girildi` | `Typed By You` |
| `rate.provenance.fetched` | `Piyasadan Alındı` | `Fetched From Market` |
| `rate.stale.title` | `Eskimiş Kur` | `Stale Rate` |
| `rate.stale.title.none` | `Kur Girilmedi` | `No Rate Yet` |
| `rate.stale.useReference` | `Piyasa Referansını Kullan` | `Use the Market Reference` |
| `rate.useThis` | `Bunu Kullan` | `Use This` |
| `rate.crosscheck.agree` | `İki Kaynak Uyuşuyor` | `Two Sources Agree` |
| `rate.crosscheck.disagree` | `Kaynaklar Uyuşmuyor` | `Sources Disagree` |
| `rate.crosscheck.single` | `Tek Kaynak` | `Single Source` |
| `dash.unrealised` | `Bekleyen Gramın Aktif Kurdaki Değeri` | `Held Grams Valued at the Active Rate` |
| `dash.allIn` | `Toplam` (unchanged) | `All-In` |
| `dash.atRate` | `Aktif Kur: {rate}` | `At the Active Rate: {rate}` |
| `dash.savedRate` | `Kayıtlı Kur: {rate} ({when})` | `At Your Saved Rate: {rate} ({when})` |
| `dash.definition.unrealised` | `Mevcut Gram × Aktif Kur − Yapılan Maliyet` | `Held Grams × Active Rate − Held Cost` |
| `dash.definition.allIn` | `Gerçekleşen + Bekleyen Değer` | `Realised + Held Value` |
| `range.bandEdge` | `Bant Sınırı (±TL/g)` | `Band Edge (±TL/g)` |
| `range.avgRate` | `Ortalama Kur` | `Average Rate` |
| `range.heldAvg` | `Bekleyen Ortalama Kur` | `Held Average Rate` |
| `range.breakEven` | `Başabaş Kur` | `Break-Even Rate` |
| `range.heldTotal` | `Bekleyen Toplam` | `Held Total` |
| `range.invariantOk` | `Toplamlar Tutuyor` | `Totals Match` |
| `range.invariantFail` | `Toplamlar Tutmuyor` | `Totals Do Not Match` |
| `ledger.moveUp` | `Yukarı Taşı` | `Move Up` |
| `ledger.moveDown` | `Aşağı Taşı` | `Move Down` |
| `ledger.addTitle` | `Kayıt Ekle` | `Add Entry` |
| `ledger.editTitle` | `Kaydı Düzenle` | `Edit Entry` |
| `ledger.field.date` | `Tarih (Opsiyonel)` | `Date (Optional)` |
| `data.import` | `XLSX İçe Aktar` | `Import XLSX` (unchanged) |
| `data.fromFolder` | `Klasördeki XLSX Dosyasını Yükle` | `Load the XLSX from This Folder` |
| `data.exportXlsx` | `XLSX İndir` | `Download XLSX` (unchanged) |
| `data.exportCsv` | `CSV İndir` | `Download CSV` (unchanged) |
| `data.exportJson` | `JSON İndir` | `Download JSON` (unchanged) |
| `data.importConfirm` | `İçe Aktarmayı Onayla` | `Confirm Import` |
| `data.importNothing` | `Değişiklik Yok` | `No Changes` |
| `footer.plainDecimal` | `Düz Ondalık` | `Plain Decimal` |

Keys deliberately **left sentence case** (coders must not "fix" these): `rate.stale.reason.*`,
`rate.unavailable`, `rate.fallback.note`, `dash.needRate`, `dash.definition.realised`,
`range.heldAvgNote`, `range.breakEvenNote`, `range.empty`, `ledger.empty`, `ledger.emptyHint`,
`ledger.reorderNote`, `ledger.field.dateHint`, `data.aboutText`, `data.licenseNote`,
`data.folderNone`, `data.folderRestart`, `state.*` error messages, and all new `*Tip`/*Caption`/
`*Note` sentences added below (exceptions: `*Note` labels that are formula captions listed above).

**New keys** (all must be added to both `TR` and `EN` AND to `CONTRACT_KEYS` in
`test/i18n.test.mjs` — that test asserts `CONTRACT_KEYS.length === Object.keys(DICT.tr).length`):

Labels / short templates (Title Case where multi-word):
- `range.chartTitle`: `Kur Haritası` | `Rate Map`
- `range.shareTitle`: `Gram Dağılımı` | `Gram Distribution`
- `range.gapTitle`: `Piyasa Referansına Uzaklık` | `Distance to Market Reference`
- `range.mark.active`: `Aktif Kur` | `Active Rate`
- `range.exploreAt`: `Kur: {rate}` | `Rate: {rate}`
- `range.exploreUnrealised`: `Bekleyen Değer` | `Held Value`
- `range.exploreUnrealisedDef`: `Mevcut Gram × Seçilen Kur − Yapılan Maliyet` | `Held Grams × Chosen Rate − Held Cost`
- `dash.totalsTitle`: `Toplamlar` | `Totals`
- `dash.totalsBought`: `Toplam Alım` | `Total Bought`
- `dash.totalsSold`: `Toplam Satış` | `Total Sold`
- `dash.totalsHeld`: `Bekleyen Gram` | `Held Grams`
- `dash.totalsCost`: `Maliyet: {tl}` | `Cost: {tl}`
- `dash.totalsRevenue`: `Hasılat: {tl}` | `Revenue: {tl}`
- `dash.totalsHeldCost`: `Yapılan Maliyet: {tl}` | `Held Cost: {tl}`
- `dash.avgBuyAll`: `Genel Alım Ortalaması` | `Overall Average Buy`
- `dash.lotsTitle`: `Lot Kaydı` | `Lot Register`
- `dash.lots.band`: `Bant` | `Band`
- `dash.lots.bought`: `Alınan` | `Bought`
- `dash.lots.consumed`: `Tüketilen` | `Consumed`
- `dash.lots.held`: `Kalan` | `Held`
- `dash.lots.heldCost`: `Kalan Maliyet` | `Held Cost`
- `ledger.summary.buy`: `Alım ({count}): {grams} · Maliyet {tl}` | `Buys ({count}): {grams} · Cost {tl}`
- `ledger.summary.sell`: `Satış ({count}): {grams} · Hasılat {tl}` | `Sells ({count}): {grams} · Revenue {tl}`
- `ledger.summary.held`: `Bekleyen: {grams} · Maliyet {cost}` | `Held: {grams} · Cost {cost}`

Templates and full sentences (sentence case):
- `range.bandEdgeTip` ({edge}): TR `Bekleyen gramlar alım kuruna göre bölünür: bekleyen ortalama kurun ±{edge} TL/g içi Orta, altı Düşük, üstü Yüksek bant.` | EN `Held grams are split by purchase rate: within ±{edge} TL/g of the held average rate is Mid, below it Low, and above it High.`
- `range.bandTip` ({avg}, {grams}, {share}): TR `Bu banttaki gramların ortalama alım kuru {avg}; bekleyen miktar {grams} (toplam bekleyenin {share} kadarı).` | EN `Held grams in this band have an average purchase rate of {avg} and total {grams} ({share} of all held grams).`
- `range.gapChip` ({band}, {pct}): TR `{band}: {pct}` | EN `{band}: {pct}`
- `range.gapTip` ({avg}, {ref}, {pct}): TR `Bu bandın ortalama alım kuru {avg}, piyasa referansı {ref}; fark {pct}. Piyasa referansı hiçbir kâr hesabına girmez.` | EN `This band's average purchase rate is {avg}, the market reference is {ref}; the difference is {pct}. The market reference never feeds any profit figure.`
- `range.markActiveTip`: TR `Senin girdiğin veya piyasadan aldığın kur; kâr rakamları bu kur ile hesaplanır.` | EN `The rate you typed or took from the market; profit figures are computed with this rate.`
- `range.markRefTip` ({value}, {source}, {updated}): TR `Bilgi amaçlı piyasa referansı: {value}. Kaynak: {source}. Güncelleme: {updated}. Hiçbir kâr hesabına girmez.` | EN `Informational market reference: {value}. Source: {source}. Updated: {updated}. Never feeds any profit figure.`
- `range.sliderTitle`: `Kur Keşfi` | `Rate Explorer` (label, listed here so it is not missed)
- `range.sliderCaption`: TR `Sürüklediğin kura göre bekleyen değer ve toplam sonuç hesaplanır; bu çubuk aktif kuru değiştirmez.` | EN `Drag the slider to compute held value and all-in result at that rate; this slider does not change the active rate.`
- `dash.avgBuyAllNote`: TR `Tüm alımların ağırlıklı ortalamasıdır; bekleyen ortalama ile farklıdır.` | EN `Weighted average of all purchases; differs from the held average.`
- `dash.lotsCount` ({total}, {held}): TR `{total} lotun {held} tanesinde hâlâ gram var.` | EN `{held} of {total} lots still hold grams.`
- `dash.lotsNote`: TR `Lotlar en ucuzdan pahalıya sıralıdır; yeni bir satış önce en ucuz lotlardan düşer (LOFO).` | EN `Lots are ordered cheapest first; a new sale consumes the cheapest lots first (LOFO).`
- `ledger.tlNote`: TR `TL sütunu satır tutarıdır: alımda ödenen (eksi), satışta elde edilen (artı).` | EN `The TL column is the row amount: paid out on a buy (minus), received on a sale (plus).`
- `data.hint`: TR `İçe aktarma, dışa aktarma ve uygulama bilgileri bu ekrandadır.` | EN `Import, export and app information live on this screen.`
- `footer.plainDecimalHint`: TR `Sayıları 1.234,56 yerine 1234.56 biçiminde yazar.` | EN `Writes numbers as 1234.56 instead of 1,234.56.`

Note on `data.fromFolder`: `test/folder-sheet.test.mjs:195` asserts the substring `data.fromFolder`
occurs **exactly twice** in `i18n.js` (once as TR key, once as EN key). Never mention `data.fromFolder`
inside another string value. No new key name may collide with an existing one.

**Footer plain-decimal visible label** (`js/main.js` `renderFooter`, owned by U7):
- Keep `<label class="footer-toggle">` wrapping `<input type="checkbox">`, but replace the
  `<span class="visually-hidden">` with a **visible `<span>`** (class `footer-toggle-text`) whose
  text is `t('footer.plainDecimal')`.
- Checkbox `title` attribute and `aria-label` become `t('footer.plainDecimalHint')` (so hover tooltip
  explains the effect) while the visible label names the state; also set `aria-checked` naturally by
  checkbox state. Keep `change` → `actions.setPlainDecimal(cb.checked)` unchanged.

**Ripple files that MUST change with `i18n.js` (same task U1):**
- `test/i18n.test.mjs`: extend `CONTRACT_KEYS` with every new key above; update exact-string
  assertions at lines 118 (`Piyasa Referansı: 70,54 TL/g`, `Market Reference: 70.54 TL/g`),
  123 (`Aktif Kur: 98,00 TL/g`), 124 (`Kayıtlı Kur: 98,00 TL/g (...)`), and 138/139
  (`Düz Ondalık` / `Plain Decimal`). Keep key-parity and `!key!` tests intact.
- `tools/smoke.mjs` lines 267–268 (`--seed` checks): `'Kayıtlı kur'` → `'Kayıtlı Kur'`, and
  `'Elle girildi'` → `'Elle Girildi'`. No other smoke check text changes (`toplamlar tutuyor` regex
  is case-insensitive and still matches `Toplamlar Tutuyor`). Also add one smoke check line:
  after `click('data')`, assert `document.querySelector('[data-screen="data"]') != null` and after
  `click('ledger')` assert `document.querySelectorAll('[data-data-block]').length === 0` — add
  these inside `dataProbeJs`/checks without removing existing checks (U7 owns `data-screen` and
  would break if added in U1 — so **do NOT add the data-screen smoke assertions in U1**; only the
  two label strings change in U1's `tools/smoke.mjs`, and **U7 adds the data-screen smoke assertions**
  in `tools/smoke.mjs` — therefore `tools/smoke.mjs` is edited in U1 and U7: **order U7 AFTER U1**
  so no parallel overlap. Wave 2 is already after wave 1, so serial order is guaranteed).

### 11.7 CSS variables & cache rule

**New CSS variables (defined in BOTH `:root` and `@media (prefers-color-scheme: dark) :root`):**

| Var | Light | Dark |
|---|---|---|
| `--tip-bg` | `#0f172a` | `#1e293b` |
| `--tip-text` | `#f8fafc` | `#e2e8f0` |
| `--tip-border` | `#334155` | `#475569` |
| `--band-low` | `#0ea5e9` | `#38bdf8` |
| `--band-mid` | `#6366f1` | `#818cf8` |
| `--band-high` | `#9333ea` | `#c084fc` |
| `--band-low-soft` | `#e0f2fe` | `#0c4a6e` |
| `--band-mid-soft` | `#e0e7ff` | `#3730a3` |
| `--band-high-soft` | `#f3e8ff` | `#581c87` |
| `--band-low-ink` | `#075985` | `#bae6fd` |
| `--band-mid-ink` | `#3730a3` | `#c7d2fe` |
| `--band-high-ink` | `#6b21a8` | `#e9d5ff` |
| `--mark-ref` | `#b45309` | `#fbbf24` |
| `--mark-breakeven` | `#64748b` | `#94a3b8` |
| `--buy` | `#1d4ed8` | `#93c5fd` |
| `--buy-bg` | `#eff6ff` | `#172554` |
| `--buy-border` | `#bfdbfe` | `#1e40af` |
| `--sell` | `#b45309` | `#fbbf24` |
| `--sell-bg` | `#fffbeb` | `#422006` |
| `--sell-border` | `#fcd34d` | `#b45309` |

Also in dark theme, existing rule `.btn { background: var(--bg-elev); }` (line 748) and
`.btn { color: var(--text) }` override `.btn-primary`/`.btn-danger` backgrounds — leave that alone
(out of scope), except ensure `.kind-chip` colours are NOT overridden by `.btn` rules (chips are
`<span>`, not `<button>`, so they are naturally immune).

**Band chip classes:** `.band-chip--low { background: var(--band-low-soft); color: var(--band-low-ink); }`
(and likewise `--mid`/`--high` with `--band-mid-ink` / `--band-high-ink`)
— dark-mode contrast check: dark `--band-low` `#38bdf8` on `#0c4a6e` has contrast ≈ 4.6:1 (passes
AA for small text); `--band-mid` `#818cf8` on `#3730a3` ≈ 3.9:1 — **raise dark chip text colours**:
for `.band-chip` text use a dedicated readable pair instead of raw fill vars: define
`--band-low-ink` (`#075985` light / `#bae6fd` dark), `--band-mid-ink` (`#3730a3` / `#c7d2fe`),
`--band-high-ink` (`#6b21a8` / `#e9d5ff`) for chip text and segment legend labels on soft
backgrounds; use `--band-low/mid/high` (fill vars) for solid bar segments. Contrast: `#075985` on
`#e0f2fe` ≈ 6.6:1; `#3730a3` on `#e0e7ff` ≈ 7.4:1; `#6b21a8` on `#f3e8ff` ≈ 6.6:1; dark `#bae6fd` on
`#0c4a6e` ≈ 7.5:1; `#c7d2fe` on `#3730a3` ≈ 6.9:1; `#e9d5ff` on `#581c87` ≈ 7.6:1. All AA-pass.
Similarly `.kind-chip--buy` uses `color: var(--buy)` on `var(--buy-bg)` (`#1d4ed8` on `#eff6ff` ≈
6.8:1; `#93c5fd` on `#172554` ≈ 8.0:1 — pass) and `.kind-chip--sell` (`#b45309` on `#fffbeb` ≈
4.8:1; `#fbbf24` on `#422006` ≈ 8.5:1 — pass). `.band-chip` text colour uses the `--band-*-ink` vars.

**Service worker cache rule** (root cause verified):
- `server.mjs:117-120` already sends `cache-control: no-store` on every static file — **server is
  not the culprit and is NOT edited** (keeps `test/launcher.test.mjs` untouched).
- The stale CSS came from `sw.js`: non-navigation same-origin GET requests were served
  **cache-first** (`caches.match` before `fetch`) from cache `silver-ledger-v2`, so once cached,
  edits to `app.css`/JS never reached the browser until the cache name changed or a hard reload
  bypassed SW.
- New `sw.js` rule:
  - `CACHE_NAME = 'silver-ledger-v3'` (one-time cache purge on activation deletes v2).
  - Precache list: add `/js/ui/data-view.js`, `/js/ui/band-scale.js`, `/js/ui/lot-register.js` to
    `PRECACHE` (keep all existing entries). During wave 1 these three files may not exist yet; the
    existing per-file fallback in `install` already tolerates missing entries.
  - `/__*` and cross-origin requests: unchanged pass-through (never cached).
  - Non-GET: unchanged pass-through.
  - Navigations: network-first (already is), cache `/index.html` on success, fall back to cached
    `/index.html` offline.
  - **All other same-origin GET requests (css/js/html/json/webmanifest/icons/vendor): network-first.**
    Try `fetch(req)`; on `response.ok` (and `response.type === 'basic'`) put a clone into
    `CACHE_NAME` and return it; if fetch throws or returns `!ok`, fall back to `caches.match(req,
    { ignoreSearch: true })` (also try ignoring search on `cache.put`? No — cache under `req` and
    match with `ignoreSearch: true` so query-busted URLs still find offline copies); if neither
    works return a 503 Response (never throw inside `respondWith`).
  - Result: online (normal launcher + F5) always serves the fresh server bytes from wave-2 code
    onward; offline falls back to the last successfully fetched assets. Cache-first never applies
    to app code again. No version-string manual bump needed for future edits (network-first is the
    rule; bumping `CACHE_NAME` is now optional hygiene, not a correctness requirement).
  - `main.js` `controllerchange` reload already exists (`main.js:246`); keep it (U7 must not remove
    it). One-time consequence of v2→v3: an open tab reloads once on SW activation; unsaved form
    drafts in memory may be lost on that single transition — acceptable and stated.

### 11.8 Engine additive seam (U4) — exact contract

In `js/engine/buckets.js` `computeBuckets`:
- Each band object `low`/`mid`/`high` (and mirrored in `.buckets` alias) gains:
  - `lots`: array of `{ index, rate, grams }` for every held lot assigned to that band in the
    existing loop (`index` = `heldByBuy` key, `rate` = `Number(rows[index].rate)`, `grams` = `h`).
    Order within `lots` is not guaranteed to callers (UI sorts or aggregates).
  - `minRate`: minimum `rate` across `lots` or `null` when `lots.length === 0`.
  - `maxRate`: maximum `rate` across `lots` or `null` when `lots.length === 0`.
- Existing `grams`, `avgRate` (0 when empty), `edge`, `heldAvgRate`, `sumEqualsHeld` unchanged.
- Golden values unchanged: 46 / 157 / 58 g and `avgRate` 113.33 / 124.13 / 140.07.

Pure UI math seams (no DOM, import nothing from engine — tested directly in Node):

- `js/ui/band-scale.js`:
  `export function buildRateAxis({ buckets, markers, padRatio = 0.06 })`
  - `markers` = `{ ref: number|null, active: number|null, heldAvg: number|null, breakEven: number|null }`.
  - Collect candidate values: every finite positive marker value, and for each band with
    `grams > 0` and finite `minRate`/`maxRate` those two values (`avgRate` fallback if min/max null).
  - If no candidates or total grams ≤ 0 → return `null`.
  - `min0 = Math.min(...vals)`, `max0 = Math.max(...vals)`, `rawSpan = max0 - min0`,
    `pad = rawSpan > 0 ? rawSpan * padRatio : Math.max(max0 * 0.1, 1)`;
    `min = Math.max(0, min0 - pad)`, `max = max0 + pad`, `span = max - min`.
  - Returns `{ min, max, span, markers: [{ key, value, pos }...] (only non-null finite > 0 markers, in fixed order ref, active, heldAvg, breakEven, pos clamped [0,1]), bands: [{ key: 'low'|'mid'|'high', grams, avgRate, minRate, maxRate, startPos, endPos, avgPos, hasSpan, share }] (share = grams / sumBandGrams, sumBandGrams = low.grams+mid.grams+high.grams) }`.
  - For a band with `grams === 0` or null min/max: `hasSpan = false`, `startPos = endPos = avgPos` (position of avgRate clamped if avgRate > 0 else 0).
  - `totalBandGrams` is `buckets.low.grams + buckets.mid.grams + buckets.high.grams` (fallback to held if 0 → all shares 0).

- `js/ui/format.js` gains one pure export:
  `export function formatPercentDigits(ratio, decimals = 1, opts = {})`
  - Takes a ratio (`0.2937` → `%29,4` TR / `29.4%` EN); `decimals` integer ≥ 0 (default 1).
  - Uses `buildNumber(ratio * 100, { ...opts, decimals })` magnitude formatting (so `plainDecimal`
    and grouping behave identically to `formatNumber`); sign handling: negative → leading `-`
    before `%` in TR (`-%5,2`) and before number in EN (`-5.2%`); positive and `opts.sign === true`
    → leading `+` before `%` in TR? **No**: TR puts `+` before `%` or before number? Existing
    `buildPercent` puts `-` before `%` in TR (`-%5` from code line 51 `out = '-' + out`). Follow
    existing convention: TR `'-' + '%' + body` / `'+' + '%' + body` when sign flag set, EN `'-' + body + '%'` / `'+' + body + '%'`. `formatPercentDigits` signature: `(ratio, decimals = 1, opts = {})` with `opts.sign` defaulting to `true` for gaps? Keep `opts.sign` default **false**; U5 passes `{ ...opt, sign: true }` for gap chips and `{}` for shares.
  - Non-finite `ratio` → returns `''` (matches other formatters).

- `js/ui/lot-register.js`:
  `export function buildLotRegister(ledger, buckets)` as specified in §11.5. Returns `[]` when
  `ledger` or `ledger.lots` is missing/empty (never throws on partial input; non-finite lot numbers
  skipped? No — engine lots are finite; coerce with `Number`). Also export
  `export function bandOfLot(rate, buckets)` used internally and exported for direct unit tests:
  checks `buckets.low.lots`/`mid.lots`/`high.lots` membership by `index` first (build a map from
  lot index → band across the three `lots` arrays when available), else boundary rule
  `rate < buckets.heldAvgRate - buckets.edge ? 'low' : rate > buckets.heldAvgRate + buckets.edge ? 'high' : 'mid'`.
  For `buildLotRegister(ledger, buckets)` membership is resolved by **lot `index`** map from
  `buckets[band].lots` (exact match with engine assignment, no float re-comparison ambiguity),
  falling back to `bandOfLot` boundary rule only if `lots` arrays are absent.

### 11.9 Failure & edge behaviour and simulations

Invariants (each names its enforcing step):
1. **Golden values and engine rule never change** — U4 touches only `buckets.js` additive fields;
   enforced by `test/buckets.test.mjs` existing assertions + `figures.test.mjs`/`lofo.test.mjs`.
2. **Market price never feeds profit** — explorer uses the **user-chosen slider** or active rate;
   market ref appears only as a marker (`range.markRefTip` explicitly states it never feeds profit);
   gap chips are display-only ratios. Enforced by U5 code review + absence of `setRate` in slider
   path (test/probe: dragging slider to 70.53 leaves `state.rate.value` unchanged).
3. **No fabricated numbers when inputs are missing** — market unavailable → `ref` marker, legend
   item, and gap chips omitted; band axis still computed from local lots/rates. Enforced by U5
   `buildRateAxis` handling null markers + U5 render guards.
4. **Order-independence of all displayed figures** — lot register sorts by `(rate, index)` purely
   for display of engine `lots`; `ledger` order untouched; U4 derives spans from `heldByBuy` which
   is order-independent. No per-sale historical margin shown (A-U3).
5. **No sideways page overflow at 390px, buttons 34px/6px** — wide tables stay inside `.table-wrap`;
   `.tip-body` max width `min(280px, 70vw)` + `.tip--end` on right-edge triggers; `.row-actions` CSS
   untouched. Verified by headless probe geometry.
6. **Every visible label/tooltip has a translation in TR and EN and no `!key!`** — U1 adds all
   keys before wave 2 renders them; enforced by `test/i18n.test.mjs` + smoke `no !key!` check.

**Simulations:**
- *Sequence A (today's real adverse case — market far below everything):* golden ledger, active
  rate 98 (stale), market ref 70.53, break-even 105.360153, heldAvg 125.766284, band lot rates spanning
  roughly ~87–150 TL/g. Axis candidates include 70.53 → `min0 = 70.53`; `max0` = highest held lot
  rate; padded by 6% → ref marker `pos` ≈ 0.04 (near left edge, strictly inside 0–100%), LOW/MID/HIGH
  segments to the right with a visible empty stretch between the `◆` ref marker and LOW's
  `startPos`. Stale banner and `dash.savedRate` pill still show for rate 98. Dragging slider from 98
  down to 70.53 updates explorer readout to `unrealisedAt(70.53)` = −14,416.67 and `allInAt(70.53)`
  = −9,090.67 without changing `state.rate.value`. When user then clicks "Use Market Reference"
  in the stale banner, `state.rate` changes via existing action and explorer default (only if
  `drafts.range.sliderRate` not set — it IS set from dragging, so slider keeps its explored value
  70.53 which now equals the active rate anyway). Consistent with §6/§5.7.
- *Sequence B (offline start, then user clicks Data and imports a broken file):* market fetch fails
  → `market.result` null or `status:'unavailable'` → map renders 3 band segments + active/heldAvg/
  break-even markers (ref omitted), no gap chips, no layout error. User clicks Data nav →
  `setScreen('data')` accepted → nav button `[data-nav="data"]` has `.active` and
  `aria-pressed="true"`, `#screen` has `[data-screen="data"]`, import/export buttons present,
  Ledger's table is not rendered. User picks an invalid file → `importFile` catches, sets
  `state.error`, `pendingImport` stays null → Data screen renders without `data-import-confirm`,
  footer shows the error, no crash, Ledger unchanged on return.
- *Sequence C (repeated clicks & interrupted import):* user double-clicks Data nav → idempotent
  `setScreen('data')` twice → one screen render, no duplicate listeners (main.js replaces `#screen`
  with a fresh clone on every render and re-binds). User picks a valid XLSX → `pendingImport`
  preview appears on Data → user clicks Ledger nav without confirming → Ledger shows old 29 rows,
  preview block gone from view but `state.pendingImport` preserved → user clicks Data again →
  preview reappears with same diff summary → Cancel clears it via `cancelImport`. Ledger never
  renders import/export controls.

### 11.10 Explicitly deferred this round (kept small)

From SPEC §8 / Stage D list, **not built in Stage U**:
- §8.5 per-sale above-cost confirmation — deferred on the §1 order-independence conflict (A-U3);
  aggregate `realised` is already shown on Dashboard.
- §8.7 sell-plan helper — deferred (`ledger.consume` hook already exists; needs its own UX wording
  review so it never reads as advice).
- §8.8 costing-method toggle (FIFO/weighted average comparison) — deferred (risks diluting the
  single approved default method; §1 HIFO-naming rule).
- §8.9 undo/edit-history viewer — deferred.
- §8.10 backup snapshots / stale-backup reminder — deferred (manual JSON export exists on Data).
- §8.11 imported-history lint — deferred.
- Explorer "set active rate to slider value" button — deferred (active rate change stays in the
  rate box, one place, with provenance).
- Any timeline, date-based chart, forecast, projection cone, alert, or target-rate UI — **permanent
  non-goals** under §3, §7(b–c), §9.

## 12. UI round 3 — layout, text size, calm explorer, hover info (2026-12-27)

Source: `INTERVIEW.md` round 3 (verbatim user feedback and answer "Option A - Split view + top strip
(Recommended)"). Nothing in §0–§2, §6–§7, §8.4 meaning, or the golden gates changes. Amends §11.1
items 2–5 and §11.4 summary as listed in 12.9. Chosen wireframe: `docs/mockups/layout-options.html`
Option A. Options 4 and 5 are used only for the explorer and the Held/Avg/Break-even tiles.

### 12.0 Assumptions (rejected only if the user says so)

- **A-V1** `[assumed]` "What rate explorer draggable filter do?" is answered by the explorer's
  caption `explore.preview` (EN "Preview only, changes nothing."): it is a what-if preview, not a
  filter. No filtering of rows, lots, or figures.
- **A-V2** `[assumed]` Text size is stored in its own key `localStorage['silver:textSize']`, not inside
  `silver:prefs`, so the prefs schema and its existing readers are untouched. Device-only; it never
  touches the ledger or IndexedDB.
- **A-V3** `[assumed]` The theme switch is deferred (no theme token exists). The gear popover
  contains Text Size only.
- **A-V4** `[assumed]` The band-edge control (`#band-edge`) moves into the Rate Map card header. Its
  behaviour and guard are unchanged.
- **A-V5** `[assumed]` Gate count is counted in test groups (the `PASS n` figure). N below is the
  number of NEW groups; the orchestrator confirms it from gate output, not from this text.

### 12.1 Page width

- Root cause: `css/app.css:76-83` caps the page at 960px. Remove the cap: `#screen` and the app
  shell use `max-width: none`, with horizontal padding `clamp(12px, 2vw, 32px)`.
- Acceptance: at a 1440px viewport, `#screen` content box width > 1200px; at 390px,
  `document.documentElement.scrollWidth <= innerWidth`.

### 12.2 Text size (gear Settings popover)

- Header gear button `button#settings-toggle` (`data-action="settings-toggle"`, `aria-expanded`,
  `aria-controls="settings-pop"`) opens `div#settings-pop` (`role="dialog"`, closed by default).
  Closing: second click, Escape, or click outside. Built with `<details>`-free markup, toggled by
  `main.js` only; no state action.
- Only one control in the popover: the Text Size group `div.settings-sizes` with four buttons
  `button[data-text-size="small|medium|large|xl"]`, each with `aria-pressed`. Order: S, M, L, XL.
- Values: `small` → root 16px, `medium` → 18px (**default**), `large` → 20px, `xl` → 22px. Set as
  `document.documentElement.dataset.textSize`, with `html[data-text-size="…"] { font-size: … }`.
- **Every `font-size` in `css/app.css` is in `rem`** (no px font sizes), so the scale reaches all
  text. Acceptance: computed `body` font-size at `xl` ÷ at `medium` ≥ 1.2 (22/18 = 1.22).
- Persistence: write `silver:textSize` on click; read on boot before first render; any value other
  than the four valid strings → `medium`. Boot code `js/ui/settings.js` exports `TEXT_SIZES`,
  `readTextSize(storage)`, `writeTextSize(storage, v)`, `applyTextSize(doc, v)` (pure except the
  passed-in objects).

### 12.3 Bands screen layout — Option A (`[decided user]`)

Root stays `<section class="card" data-screen="range">`, containing in this order:

1. **Stat strip** `div.stat-strip` (`data-stat-strip`): three `div.stat-tile` in order
   `data-stat="held"` (`range.heldTotal` value `formatGrams`), `data-stat="avg"` (`range.heldAvg`),
   `data-stat="breakEven"` (`range.breakEven`). Each has a `.tip` (12.7). Labels Title Case, value large.
   Stacked one per row under 600px.
2. **Split row** `div.split-row`: two cards side by side, `grid-template-columns: minmax(0,3fr)
   minmax(0,2fr)`, collapsing to one column under 900px (Rate Map first).
   - Left: **Rate Map card** `div.rate-map` (12.4) with `#band-edge` control in its header.
   - Right: **Rate Explorer card** `div.explore` (12.5).
3. ~~**Card row** `repeat(3, …)` with Legend card and band legend chips~~ **SUPERSEDED by §12.14.4**
   (2 columns; no legend card; no band bullets). Gap card rule below stands.

Empty ledger path unchanged (`range.empty` + `ledger.emptyHint`).

### 12.4 Rate Map — wide one-line lanes

- Lanes `div.rate-map-lane[data-band="low|mid|high"]` are **one row each** on ≥ 600px:
  `grid-template-columns: 7rem minmax(0,1fr) auto` = label | track | inline text
  `{grams} · {avg}` (e.g. `46 g · 113.33 TL/g`). Under 600px the inline text wraps under the track
  but stays inside its lane. Replaces the §11.1 item 2 text line placed below the lane.
- Track height 28px; `.rate-map-seg` bar height 12px centred; `.rate-map-avg` tick is the band average.
- Markers (`div.rate-map-mark[data-marker]`), distinct colour **and** shape:

  | data-marker | glyph | colour token | present when |
  |---|---|---|---|
  | `ref` | ◆ | `--mark-ref` (amber) | market reference value exists |
  | `active` | ● | `--text` (near-black / near-white) | `state.rate.value` finite |
  | `heldAvg` | 3px vertical bar | `--mark-held` (new, rose) | held > 0 |
  | `breakEven` | ▾ | `--mark-breakeven` (slate) | held > 0 |

- Marker positions `left: pos*100%` from `buildRateAxis` (unchanged; `band-scale.js` not edited).
  Rules from §11.1 item 2 remain: axis includes all markers, padded 6% each side, floored at 0.
- ~~Legend (12.3 card row) lists each present marker~~ **SUPERSEDED by §12.14.2**: each marker carries its
  own label + value row under the axis; no legend list exists.

### 12.5 Rate Explorer — calm, fixed result block (`[decided user]`)

Stacked top to bottom inside `div.explore`:

1. Title `h3.card-title` `range.sliderTitle`.
2. Preview line `p.explore-note` `explore.preview` (one line).
3. Slider `input[type=range][data-action="explore-rate"]`, `width: 100%` of the card, full width, no
   sibling in its row. `min`/`max`/`step` as §11.1 item 3 (0.25 grid). Value from
   `drafts.range.sliderRate` only; `input`/`change` update drafts and the readout in place, no
   `actions.setRate`, no re-render while dragging.
4. Results block `div.explore-results` with a **fixed height** (3 rows × 2.4rem min-height), three
   `div.explore-row[data-result="rate|held|allIn"]`, each: label left, value right. Value cell has
   `min-width: 12ch; text-align: right; font-variant-numeric: tabular-nums`, so digit changes do not
   reflow. Rows, in this order:
   - `explore.rowRate` = `formatRate(r)` + ` TL/g`
   - `explore.rowHeld` = `figures.unrealisedAt(r)` signed, `value-pos`/`value-neg`
   - `explore.rowAllIn` = `figures.allInAt(r)` signed, `value-pos`/`value-neg`
   - Each row has a `.tip`. No formula text on the row itself (formula lives in the popup, 12.7).

Acceptance (probe): slider `getBoundingClientRect()` x and width unchanged across 5 sampled values;
the three `.explore-row` heights and the `.explore-results` box unchanged across the same samples.

### 12.6 Ledger summary — stat tiles with sign colours

- `div.ledger-summary` holds three `div.stat-tile` (replaces the 3 `.ledger-summary-item` chips;
  class `.ledger-summary-item` may stay as the layout wrapper):
  - `data-tile="buy"` `stat-tile--buy`: label `ledger.tile.buy`; value `{grams}` and `{tl}` where
    `tl` is negative → class `value-neg`. Count of buy rows stays in the label `ledger.summary.buy`
    text (unchanged template).
  - `data-tile="sell"` `stat-tile--sell`: `value-pos` on the TL figure.
  - `data-tile="held"` `stat-tile--held`: `--silver-grey` colour on the gram figure; cost in
    `--value-neg` style is NOT applied (the cost sign is shown as `-` text, colour stays silver-grey).
- Exact figures (TR, golden): buy `6080 g / -66227 TL`; sell `347 g / +38728 TL`;
  held `261 g / -32825 TL`.
- Each tile has a `.tip` (12.7).

### 12.7 Hover info — every element

- Mechanism exactly §11.2 (`.tip`, `.tip-body`, `display:none`, `:hover`/`:focus`), `tabindex="0"`.
- Applies to: each stat tile (12.3), each lane and each marker (12.4), each gram-share segment
  (§12.14.3; replaces band legend chips), each gap chip, the band-edge control, each explorer row and the slider (12.5),
  the settings gear and each size button (12.2), each ledger tile (12.6).
- Popup text is a full sentence and states any formula **in words** (never symbols only).
- Tooltips on right-aligned triggers use `.tip--end`. At 390px a focused tooltip must lie inside the
  viewport (§11.2 invariant).
- Every `.tip` has a non-empty `.tip-body`; ids unique per screen.

### 12.8 Typography & casing

- Base sizes via 12.2. Turkish first-class: every TR string is checked for ı/İ/ş/ğ/ç/ö/ü rendering
  in the probe (no `?`, no mojibake).
- Labels (`.card-title`, `.stat-tile` labels, buttons, legend names) in **Title Case**; popup
  sentences and captions in **sentence case**.
- Keep `text-transform: none` (§11.7 rule).

### 12.9 Amendments to earlier sections (explicit, not silent)

- §11.1 item 2: lane text moves inline (12.4); legend moves to the card row (12.3).
- §11.1 item 3: readout changes from side-by-side items with a formula caption to the three stacked
  rows in 12.5; `range.exploreUnrealisedDef` becomes a popup sentence, not a visible caption.
- §11.4 summary: `.ledger-summary-item` chips become `stat-tile`s (12.6); strings unchanged.
- No conflict with §6, §8.3, §8.4 (break-even and held average stay on Range only; the explorer never
  says "target").

### 12.10 i18n — keys and exact strings (TR / EN)

New keys (both languages, added to `CONTRACT_KEYS`):

| key | TR | EN |
|---|---|---|
| `settings.open` | Ayarlar | Settings |
| `settings.textSize` | Yazı Boyutu | Text Size |
| `settings.size.small` | Küçük | Small |
| `settings.size.medium` | Orta | Medium |
| `settings.size.large` | Büyük | Large |
| `settings.size.xl` | XL | XL |
| `settings.textSizeTip` | Yazı boyutunu yalnızca bu cihazda değiştirir; verileriniz etkilenmez. | Changes text size on this device only. Your data is not affected. |
| `explore.preview` | Yalnızca önizleme, hiçbir şeyi değiştirmez. | Preview only, changes nothing. |
| `explore.rowRate` | Kur | Rate |
| `explore.rowHeld` | Bekleyen Değer | Held Value |
| `explore.rowAllIn` | Genel Sonuç | All-In |
| `ledger.tile.buy` | Alımlar | Buys |
| `ledger.tile.sell` | Satışlar | Sells |
| `ledger.tile.held` | Elimizdeki Gram | Held Grams |
| `range.marketMissing` | Piyasa referansı yok. | No market reference. |
| `tip.stat.held` | Alımların satışlardan sonra kalan toplam gramı. | Total grams still held: bought grams minus sold grams. |
| `tip.stat.avg` | Elimizdeki gramların ağırlıklı ortalama alım kuru. Hedef değildir. | Average purchase rate of the grams you hold. Not a target. |
| `tip.stat.breakEven` | Genel sonucun sıfır olduğu kur. Hedef değildir. | The rate at which your all-in result is zero. Not a target. |
| `tip.explore.slider` | Kuru 0,25 TL/g adımlarla kaydırın. Sonuçlar yalnızca bu önizlemeyi gösterir. | Drag in 0.25 TL/g steps. Results only preview this rate. |
| `tip.explore.rate` | Önizleme için seçtiğiniz kur. Aktif kurunuzu değiştirmez. | The rate picked for this preview. It does not change your active rate. |
| `tip.explore.held` | Elimizdeki gramı bu kurla çarpar, yapılan maliyeti çıkarırız. | We multiply your held grams by this rate, then subtract the held cost. |
| `tip.explore.allIn` | Bu kurda gerçekleşen kâr veya zarar ile bekleyen değerin toplamı. | Realised profit or loss plus held value, at this rate. |
| `tip.map.lane` | Bu bantta en düşük ve en yüksek elimizdeki lot kuru arasındaki aralık. | The span from the lowest to the highest held lot rate in this band. |
| `tip.settings.size` | Yazı boyutunu seçin. | Choose a text size. |

Reused, values unchanged: `range.markRefTip`, `range.markActiveTip`, `range.heldAvgNote`,
`range.breakEvenNote`, `range.bandTip`, `range.gapTip`, `range.bandEdgeTip`, `range.heldTotal`,
`range.heldAvg`, `range.breakEven`, `range.sliderTitle`, `ledger.summary.*`, `ledger.tlNote`.

Value rewrite (sentence case, formula in words; key names unchanged):
- `range.exploreUnrealisedDef`: TR `Elimizdeki gramı bu kurla çarpar, yapılan maliyeti çıkarırız.`
  EN `We multiply your held grams by this rate, then subtract the held cost.`
  (identical text to `tip.explore.held`; `range.exploreUnrealisedDef` is used only in the tooltip.)

Constraint: `data.fromFolder` still appears exactly twice in `js/ui/i18n.js`; no value embeds another
`key.name`; TR key set === EN key set.

### 12.11 CSS tokens & cache

- New tokens in BOTH `:root` and dark `:root`: `--silver-grey` (light `#64748b`, dark `#cbd5e1`),
  `--mark-held` (light `#be185d`, dark `#f9a8d4`).
- Existing tokens reused: `--buy*`, `--sell*`, `--value-pos`, `--value-neg`, `--band-*`, `--tip-*`.
- Service worker: `CACHE_NAME = 'silver-ledger-v4'` (from `v3`). No other SW change.

### 12.12 Unchanged (hard)

Golden gate values, LOFO rule, order-independence, `computeBuckets` contract, `buildRateAxis`,
`#band-edge` id/action/guard, `ledger.emptyHint`, `import-folder-sheet` wiring, Data screen,
`controllerchange` handler, 34px/6px row-action rules. No new dependency, no build step, no date
logic. Deferred: theme switch, new chart types, anything in `IDEAS-FUTURE.md`.

### 12.13 Failure & edge behaviour

- Explorer slider with no held grams: results rows show `—`; slider still moves; no NaN.
- Market missing: ref marker, ref legend item, and gap chips omitted; card shows `range.marketMissing`.
- Corrupt `silver:textSize` value: falls back to `medium`, no throw.
- Narrow (390px) with `xl`: no horizontal page scroll; tables keep scrolling inside `.table-wrap`.

### 12.14 Round 4 amendment — Bands readability and de-duplication (2026-12-27)

Source: round 4 brief, local and untracked (user screenshot notes, TR,
dark mode). **Supersedes** §12.3 (Legend card, 3-column card row), the §12.4 legend sentence, and the
§12.7 "each legend item / each band legend chip" entries. Golden values, `buildRateAxis`,
`band-scale.js`, `#band-edge` and all engine code unchanged.

Current defects (verified in `js/ui/range-view.js`): zero-width degenerate band (`width:0`, lines
367–377); lane values repeated in bullets (`ul.share-legend`, 405–417) and legend card (`ul.rate-map-legend`,
192–221); unreadable mark legend (`swatch` + `--text-muted` text); card row not aligned; header wraps.

#### 12.14.0 Assumptions (all `[assumed]`, rejected only if the user says so)

- **A-R4-1** `[assumed]` Degenerate band with lots (`grams > 0`, `hasSpan === false`, min == max) renders a visible 10px dot
  at `avgPos` instead of a zero-width segment; an empty band (`grams === 0`) emits no segment and no dot.
- **A-R4-2** `[assumed]` Legend card removed. Each mark gets its own labelled row under the axis (value
  shown there). **One deliberate duplicate remains:** Avg and Break-even values appear in the stat strip
  (§12.3, user-decided) and in their mark label. Reason: user asked that every mark value be findable on
  the map.
- **A-R4-3** `[assumed]` Gram share bullets removed. Share percentages move to the tip of each share
  segment, so they are hover/focus-only. This is the only value that becomes tip-only.
- **A-R4-4** `[assumed]` Card row = 2 columns (Gram Distribution, Distance Market Reference). Gap card kept.
- **A-R4-5** `[assumed]` Mark label value uses `fmt.formatRate` (includes ` TL/g`, same as lane text). No
  new number formatter. Brief example `◆ Piyasa 70,54` is shortened to this form.
- **A-R4-6** `[assumed]` Mark labels use one row per mark, sorted by position (no collision maths).
- **A-R4-7** `[assumed]` `heldAvg` text glyph changes `─` → `│` to match §12.4 "vertical bar".
- **A-R4-8** `[assumed]` Share-bar segments get a 1px separator to tell close hues apart.
- **A-R4-9** `[assumed]` `tip.map.lane` text is rewritten to carry min / max / avg (no new lane key).
- **A-R4-10** `[assumed]` Coder wave order: test lane red first, then impl lane (see ROADMAP V8).

#### 12.14.1 R4-1 Lane marks (file: `js/ui/range-view.js`, `segmentMarkup`)

- Lane text unchanged: `{grams} · {avg}` (the single value source for lanes).
- `hasSpan === true`: `.rate-map-seg` bar at real width (as now). `.rate-map-avg` becomes a 9px diamond:
  rotated square, 2px border `var(--text)`, fill `var(--band-<key>)`, centred on `avgPos`, above the bar.
- `hasSpan === false` (degenerate): no `width:0` element. Emit one `.rate-map-seg.rate-map-seg--degenerate`
  dot: 10px circle, 2px border `var(--text)`, fill `var(--band-<key>)`, centred on `avgPos`,
  `data-degenerate="true"`.
- Empty band (grams === 0): emit NO segment and NO dot (the track div stays empty). Only a band with lots and min == max draws the dot.
- Lane tip (`.tip` inside `.rate-map-text`): body = `t('tip.map.lane', {min, max, avg})` with
  `min`/`max` from `buckets[key].minRate` / `maxRate` (formatRate). For degenerate lanes min = max.

#### 12.14.2 R4-2 Mark rows under the axis (file: `js/ui/range-view.js`, marks block; CSS in `css/app.css`)

- Remove the `ul.rate-map-legend` block entirely (`data-rate-map-legend`).
- `div.rate-map-marks` gets inline `style="height:{n × 1.6}rem"`, `n` = number of present marks.
- Each present mark is `div.rate-map-mark[data-marker][style="left:{pos×100}%;top:{i×1.6}rem"]`,
  where `i` is its index after sorting marks by `pos` ascending (ties in order ref, active, heldAvg,
  breakEven). **No two marks share a `top` value.**
- Content: glyph span (`MARK_GLYPH`, §12.4 table, glyph coloured by its token) + label span
  `.rate-map-mark-label` = `t('mark.short.<key>') + ' ' + fmt.formatRate(value)`, colour `var(--text)`.
- Glyph centred on `left` (`translateX(-50%)`). Label sits right of the glyph by default. If `pos > 0.88`
  the label is placed left of the glyph (`.rate-map-mark--end`). Labels never leave the card.
- Tip (`.tip` on the glyph row) kept per mark (ids `tip-mark-<key>`, §12.7).
- Golden simulation (buckets and held as in brief; axis 66,50 / 141,83): ref and active both at pos ≈
  0.054 (same value), breakEven ≈ 0.437, heldAvg ≈ 0.694 → four rows, top-to-bottom: Piyasa, Kur,
  Başabaş, Ort. Labels do not overlap by construction. Marks stay in the same order even when two markers
  coincide.
- Market missing: `ref` row absent; rows renumber (`i` is over present marks only).

#### 12.14.3 R4-3 Gram Distribution (file: `js/ui/range-view.js`, `shareSegment`, `shareLegend` removed)

- Remove `ul.share-legend` and `shareLegend()`.
- Each `div.share-seg.share-seg--<key>` gets `tabindex="0"`, `aria-describedby="tip-share-<key>"`,
  and a child `span.tip-body` (`id="tip-share-<key>"`) whose text is `t('range.bandTip', {avg, grams,
  share})`. The segment is itself the trigger; no `.tip-icon` inside it.
- `.share-bar` must not set `overflow: hidden` (tip would clip). Keep `height` as now.
- Segments separated by `box-shadow: inset 1px 0 0 <card surface colour>` on every segment except the first.

#### 12.14.4 R4-4 Card row (file: `js/ui/range-view.js` card-row block; CSS `.card-row`)

- Exactly two direct children: `div.share-bar-wrap` and `div.gap-card` (the gap card also carries the
  market-missing branch). No legend child.
- `.card-row`: `grid-template-columns: repeat(2, minmax(0,1fr))`; one column under 900px; `align-items:
  stretch`. `.gap-card` is `display:flex; flex-direction:column`; `.gap-chips` wraps (`flex-wrap:wrap`).

#### 12.14.5 R4-5 Legibility, dark and light (file: `css/app.css`)

- Mark labels `var(--text)`; only the glyph carries the mark token. Delete the duplicate
  `.rate-map-mark[data-marker="heldAvg"]` rule (line ~937, `--text-muted`); keep the single `--mark-held`
  rule (line ~1378).
- Delete dead rules: `.rate-map-legend*`, `.share-legend*`, `.swatch--ref|active|heldAvg|breakEven`,
  and `.swatch--low|mid|high` if grep shows no remaining user (coder greps before deleting).
- No new colour tokens. `--text` on the card surface must reach WCAG AA (≥ 4.5:1) in dark and light
  (probe item).

#### 12.14.6 R4-6 Rate Map header (file: `js/ui/range-view.js` header block; CSS `.rate-map-header`)

- Markup unchanged order: `h3.card-title` then `div.field` (label, input, tip) — the field stays one
  element (`#band-edge`, `data-action="band-edge"` untouched).
- `.rate-map-header`: `display:flex; align-items:center; gap:0.75rem; flex-wrap:nowrap`. `.rate-map-header
  .field`: `margin-left:auto; display:flex; align-items:center; gap:0.4rem`. Title `white-space:nowrap`.
- Under 600px: `flex-wrap: wrap` (allowed to wrap); at ≥ 600px one row.

#### 12.14.7 i18n (file: `js/ui/i18n.js`; parity in `test/i18n.test.mjs`)

New keys (TR / EN), added to `CONTRACT_KEYS`:

| key | TR | EN |
|---|---|---|
| `mark.short.ref` | Piyasa | Market |
| `mark.short.active` | Kur | Rate |
| `mark.short.heldAvg` | Ort. | Avg. |
| `mark.short.breakEven` | Başabaş | Break-even |

Value rewrite (key kept):
- `tip.map.lane`: TR `Bu bantta elimizdeki lotların en düşük kuru {min}, en yüksek kuru {max} ve ortalama kuru {avg}.`
  EN `Lots in this band: lowest rate {min}, highest rate {max}, average rate {avg}.`

Reused unchanged: `range.bandTip`, `range.markRefTip`, `range.markActiveTip`, `range.heldAvgNote`,
`range.breakEvenNote`, `range.mark.active`, `rate.reference`, `range.heldAvg`, `range.breakEven`. **No key
removed.** Existing `data.fromFolder` usage in `js/ui/i18n.js` unchanged (not re-counted here); TR key set === EN key set; no
value embeds another `key.name`.

#### 12.14.8 Cache

- `sw.js`: `CACHE_NAME = 'silver-ledger-v5'` (from `v4`). Nothing else in `sw.js` changes.

#### 12.14.9 Acceptance (`Done when:`)

R4-1
1. Rendered output for a degenerate lane (min == max) has `data-degenerate="true"` and no `width:0` inline style.
2. Non-degenerate lane renders `.rate-map-seg` with width > 0 and a `.rate-map-avg` diamond element.
3. Lane `.tip-body` text contains the formatted min and max rates.

R4-2
4. Output contains no `rate-map-legend` and no `data-rate-map-legend`.
5. Each present mark has `div.rate-map-mark[data-marker]` with a `.rate-map-mark-label` containing `mark.short.*` text and a formatted value; `top` values are distinct.
6. Market missing (stub without ref) → three mark rows; with ref → four.

R4-3
7. Output contains no `share-legend` / `data-share-legend` and no `<li>` inside `[data-share-bar]`.
8. Each `.share-seg` contains a non-empty `.tip-body`; `.share-bar` CSS has no `overflow: hidden`.

R4-4
9. `.card-row` has exactly 2 direct children, both with and without market reference.
10. CSS: `.card-row` declares `repeat(2, minmax(0,1fr))` at ≥ 900px.

R4-5
11. CSS grep: no `.rate-map-legend`, `.share-legend`, `.swatch--ref|active|heldAvg|breakEven` rule remains.
12. Probe (orchestrator): `--text` vs card surface ≥ 4.5:1 in dark and light.

R4-6
13. Probe at 640px: `.rate-map-header` title and `.field` share the same top (±4px) and one row (`height` of header ≤ 1.6× title line height).

Global
14. Golden figures unchanged: held 261 g; held avg 125.766284; break-even 105.360153; buckets 46 / 157 / 58; edge 8.
15. `sw.js` declares `silver-ledger-v5`; `test/sw-policy.test.mjs` asserts it.
16. `tools/gate.ps1` → `FAIL 0`; `node tools/smoke.mjs 8137 --seed SMOKE` → `SMOKE PASS` (with no `.share-legend` / `.rate-map-legend` checks left).
17. 390px with `xl`: no horizontal page scroll with mark rows present.
18. Empty band (R4-1, grams === 0): rendered output contains no `.rate-map-seg` with `data-band="<key>"` and no `data-degenerate` (its `.rate-map-track` stays empty).



## 13. Round 5 — Gold and Silver tabs, portability, public release (2026-12-30, reconciled 2026-12-31)

Source: user request round 5 (verbatim in INTERVIEW.md, local only). Stage W (ROADMAP) implements §13.1–13.11; Stage X implements §13.12–13.14. §13.15 records the 2026-12-31 reconciliation. Everything not named here is unchanged.

### 13.0 Assumptions (all `[assumed]` unless marked decided; rejected only if the user says so)

- **A-R5-1** `[assumed]` Gold is a second portfolio in the same app and the same IndexedDB database. It is not a separate app.
- **A-R5-2** `[assumed]` Gold starts empty. Gold never auto-imports a workbook.
- **A-R5-3** `[assumed]` Gold market reference = `try.xau_gram` (bid/ask mid, TL/g) from the same `try-full.json` payload already used for silver (primary and jsdelivr mirror). Display only.
- **A-R5-4** `[assumed]` Turkpidya gold and composite gold-api XAU are optional fallbacks. Acceptance does not require them.
- **A-R5-5** [decided user 2026-12-31] The public repo ships a SYNTHETIC sample ledger only. The real transactions, the real workbook and the real golden numbers are never committed; they live in untracked, gitignored `fixtures/private/`.
- **A-R5-6** [decided user 2026-12-31] History is NOT rewritten. The latest commit ships clean; older commits keep their old content (explicitly accepted by the user).
- **A-R5-7** `[assumed]` Gold uses identical maths (grams, TL/g, LOFO, bands). The differences are metal id, storage key, market source, labels and file stems.
- **A-R5-8** `[assumed]` Silver remains the default tab on first run and for existing users.
- **A-R5-9** `[assumed]` Both metals use `portfolioId` `'default'`. Separation is by storage key and prefs, never by portfolioId (§13.2 reason).

### 13.1 Tab UI (`[decided user]` two tabs; markup `[decided user]` 2026-12-31)

- Container `div#app-metal` with `role="tablist"` and `aria-label` = `t('metal.label')`. Placed after `#app-title` and before `#app-nav`. Full width on phones.
- Two `button[type=button]` with `role="tab"`, `data-metal="silver"` and `data-metal="gold"`. Visible labels `metal.silver` and `metal.gold` (§13.10).
- Selected tab: `aria-selected="true"` and class `.active`. The other: `aria-selected="false"`, no `.active`. Exactly one is selected.
- Selected tab has tabindex 0; the other has tabindex -1 (`[assumed]`).
- Tabs carry no `.tip` markup. Each has `title` = `t('metal.switchTip')` (exception to §12.7, recorded here).
- Click, Enter or Space selects. ArrowLeft and ArrowRight move focus and activate the neighbouring tab (`[assumed]`).
- Activation: set `state.metal`, persist `silver:prefs.metal`, re-render the four screens (Bands, Dashboard, Ledger, Data). Screen order and `data-screen` attributes unchanged.
- Screens are not re-mounted while an input has focus; labels, aria attributes and classes are updated in place.
- No screen ever shows the other metal's rows.

### 13.2 State shape

- `state.metal`: `'silver'` | `'gold'`. Default `'silver'`. Unknown values normalise to `'silver'`.
- `METAL_CONFIG` is exported from `js/state/app-state.js` (pure object, no DOM):

```js
export const METAL_CONFIG = {
  silver: { portfolioId: 'default', logKey: 'log', fileStem: 'gumus-defteri', marketMetal: 'silver' },
  gold:   { portfolioId: 'default', logKey: 'log:gold', fileStem: 'altin-defteri', marketMetal: 'gold' },
};
```

- **Both metals use `portfolioId` `'default'`.** Reason (recorded): records are partitioned by `portfolioId` inside a log, and the metal is separated by the storage key and the prefs. A second `portfolioId` would silently drop records anywhere a caller still passes `'default'`.
- Every use of `PORTFOLIO_ID` (js/state/app-state.js:34) becomes `METAL_CONFIG[metal].portfolioId`. Value is `'default'` for both metals.

### 13.3 Storage (IndexedDB)

- Database `silver-ledger`, version stays `2` (CURRENT_SCHEMA unchanged). Store `ledger`, keyPath `key`. No index change.
- `LOG_KEYS` is exported from `store/db.js`: `{ silver: 'log', gold: 'log:gold' }`. It must equal `METAL_CONFIG[m].logKey` for both metals (test asserts).
- Silver record: key `'log'` (LOG_KEY, store/db.js:12), payload shape unchanged. **Not rewritten, not re-keyed, not migrated.**
- Gold record: key `'log:gold'`, payload `{ key: 'log:gold', portfolioId: 'default', schema: 2, log, savedAt }`.
- `getLog(metal = 'silver')`, `saveLog(log, { metal, savedAt })`, `saveLogIfEmpty(log, { metal, savedAt })`. Omitted `metal` = silver, so existing silver callers are unchanged.
- Absent gold key: `getLog('gold')` returns `newLog('default')`. No error, no import.
- `readAll()` returns all records (both keys). Export uses only the active metal.
- **Migration:** none. Zero data loss by construction.
- Auto-import (`autoImportIfEmpty`, js/state/app-state.js) targets silver only. It runs at boot regardless of the active tab. It never writes `log:gold`.

### 13.4 Preferences (localStorage `silver:prefs`, PREFS_KEY js/state/app-state.js:35)

Shape:

`{ lang, plainDecimal, bandEdge, metal: 'silver' | 'gold', rates: { silver: { value, provenance, at, sourceId } | null, gold: { ... } | null } }`

- `metal` default `'silver'`.
- `rates` holds one rate per metal. Each entry uses the existing silver rate object shape, unchanged.
- `bandEdge` stays a single shared value (a display edge, not data). Default 8.
- Legacy `rate` (bare number or object) is read into `rates.silver` on load. The legacy `rate` key is never written again.
- Corrupt or missing JSON falls back to these defaults: `metal: 'silver'`, `rates: { silver: null, gold: null }`, `bandEdge: 8`, existing `lang` and `plainDecimal` defaults.
- Gold writes never change `rates.silver`.

### 13.5 Engine

- No change to `js/engine/**` (byte-identical). `recompute(log, bandEdge, portfolioId)` is called with `METAL_CONFIG[metal].portfolioId`, the shared `bandEdge`, and `rates[metal]`.
- Gold rate explorer and held, avg and break-even use the same formulas and the same "TL/g" unit.

### 13.6 Market fetcher (js/ui/market.js)

- Existing export keeps its signature and gains option `metal` (default `'silver'`).
- Silver chain: unchanged (currency-api-tr → jsdelivr → turkpidya category=silver → composite XAG). Golden silver market tests unchanged.
- Gold chain, in order:
  1. `currency-api-tr`: `https://raw.githubusercontent.com/MehmetAkgul/currency-api-tr/main/v1/currencies/try-full.json` → `json.try.xau_gram` (bid/ask mid).
  2. `jsdelivr`: `https://cdn.jsdelivr.net/gh/MehmetAkgul/currency-api-tr@main/v1/currencies/try-full.json` → same field.
  3. Optional `turkpidya`: `https://turkpidya.com/wp-json/turkpidya-data/v1/gold?category=gold`. Accepted only when `prices` is non-empty (currently empty, so skipped).
  4. Optional `composite`: `https://api.gold-api.com/price/XAU` (USD/oz) × `https://open.er-api.com/v6/latest/USD` (TRY) ÷ 31.1034768.
- Cache key per metal (`market:silver`, `market:gold`). `MARKET_CACHE_MS` and `CROSS_CHECK_TOLERANCE` unchanged.
- Market reference **never** feeds profit, held, avg or break-even. Unavailable → existing "market missing / unavailable" UI, unchanged.
- Attribution: currency-api-tr strings unchanged. Gold composite uses existing `GOLD_ATTRIBUTION`.

### 13.7 Export and import (Data screen)

- Export and import act on the **active metal's** rows only.
- JSON snapshot: `{ format: 'silver-ledger-export', version: 2, metal, portfolioId, exportedAt, rows }`. `portfolioId` is `'default'` for both metals.
- Export file names: `gumus-defteri-YYYY-MM-DD.{xlsx,csv,json}` (silver) and `altin-defteri-YYYY-MM-DD.{xlsx,csv,json}` (gold). Stems are lowercase ASCII (§12 capitalisation rule applies to visible labels only).
- **JSON import acts on the active metal.** Rows of a Silver Ledger JSON snapshot are written into the active metal's log. The snapshot's `metal` field is informational: it is recorded in the import result only. There is **no metal-mismatch refusal**. A snapshot without `metal` imports into the active metal.
- **Workbook import (xlsx/csv) is offered on the silver tab only** (folder import and file picker). On the gold tab the folder-import control is hidden and the file picker has `accept=".json"`. `[assumed]` No new error key is needed. If a workbook still reaches the gold import path, the importer returns `{ ok: false, reason: 'workbook-on-gold' }`, writes nothing, and the UI shows the existing `data.importNothing` text. (js/ui/i18n.js has no generic import-error key; only `data.storageError` exists, which is for storage faults.)
- Import on the silver tab writes only key `'log'`. Import on the gold tab writes only key `'log:gold'`. Neither touches the other key.

### 13.8 Service worker

- `CACHE_NAME = 'silver-ledger-v6'` (sw.js:11). `silver-ledger-v5` removed. Activate deletes other cache names (existing rule).

### 13.9 Explicitly unchanged

- Golden silver values: held, average, break-even, bucket totals and edge 8. The numbers live only in the private expected file (§13.12); no number is written into any committed doc.
- Silver stored key `log`, portfolioId `default`, DB name and version.
- LOFO, buckets, figures, validate, exporter column schema.

### 13.10 i18n — new keys (exact strings; pinned count changes in the same lane as js/ui/i18n.js)

| key | TR | EN |
|---|---|---|
| `metal.label` | Metal | Metal |
| `metal.silver` | Gümüş | Silver |
| `metal.gold` | Altın | Gold |
| `metal.switchTip` | Gümüş ve altın defterleri ayrıdır; sekmeyi değiştirmek yalnızca görünen defteri değiştirir. | Silver and gold ledgers are separate; switching the tab only changes the ledger you see. |
| `data.activeMetal` | Bu ekrandaki işlemler: {metal} | Actions on this screen apply to: {metal} |
| `gold.emptyHint` | Altın defteriniz boş. Bir kayıt ekleyerek başlayın. | Your gold ledger is empty. Add a record to start. |

- Stage W adds exactly six keys. Both DICT.tr and DICT.en gain exactly these six. CONTRACT_KEYS (test/i18n.test.mjs:19) gains the same six. The pinned count rises by 6. No existing key value changes.
- `{metal}` in `data.activeMetal` is filled with the value of `metal.silver` or `metal.gold`.
- Casing: short labels Title Case (EN "Metal", "Silver", "Gold"). Sentences sentence case. `metal.switchTip` is a tooltip sentence, an accepted exception to §12.8.

### 13.11 Acceptance — `Done when:` (numbered, testable)

1. Two `button[role=tab].metal-tab` exist with `data-metal` silver and gold; exactly one has `aria-selected="true"` and class `.active`; clicking gold flips it and re-renders four screens.
2. Reload restores the last metal from `silver:prefs.metal`; first run defaults to silver.
3. Gold with no `log:gold` record: Ledger shows `gold.emptyHint`; totals are zero; no workbook import attempted.
4. After a gold write, the stored `log` payload (key `'log'`) deep-equals its pre-write value.
5. `getLog('silver')` on a legacy `log` payload returns the same log; DB version remains 2.
6. Gold market fixture with `try.xau_gram` yields a gold reference value; without it the UI shows the market-missing state; profit, held, avg and break-even are identical with and without the reference.
7. `sw.js` declares `silver-ledger-v6`; `silver-ledger-v5` absent; `test/sw-policy.test.mjs` passes.
8. Import on the silver tab writes only key `'log'`; import on the gold tab writes only key `'log:gold'`; neither touches the other key (proved by reading both keys before and after). A gold-metal JSON snapshot imported on the silver tab writes its rows into `'log'` and records `metal: 'gold'` in the import result only. A snapshot without `metal` imports into the active metal.
9. TR and EN key sets are equal; `CONTRACT_KEYS.length === Object.keys(DICT.tr).length`; count equals the count recorded before Stage W plus 6.
10. With `fixtures/private/` present, `node tools/extract-golden.mjs --check` prints `GOLDEN PASS` and the gate reports `FAIL 0`. With it absent, the gate prints `SKIP golden` and reports `FAIL 0`.
11. `js/engine/**` has no diff against the pre-Stage-W commit.

### 13.12 Fixture strategy ([decided user 2026-12-31])

- Tracked synthetic sample, three files:
  - `fixtures/sample-ledger.xlsx`: written by `tools/make-sample.mjs` (new). Synthetic: generic rows, no real amounts or dates, at least 12 rows covering low, mid and high bands, at least one sell, one revision and one deletion.
  - `fixtures/sample-ledger.json`: produced from the workbook by `tools/extract-golden.mjs` (same schema as the golden ledger file).
  - `fixtures/sample-expected.json`: produced by `tools/extract-sample-expected.mjs` (new) from the synthetic workbook through the engine. Never hand-typed.
- Generation is byte-stable: fixed dates and amounts, no `Date.now()`.
- Tests read the JSON fixture paths directly (no loader file). Every tracked test that asserted a real golden number is re-pointed to the values in `fixtures/sample-expected.json`. Affected: test/buckets, exporter, figures, lofo, lot-register, reorder, store-logic, xlsx-reader, range-view, band-scale, ledger-render, format, folder-sheet, folder-sheet-server.
- Real set (untracked, gitignored): `fixtures/private/golden-ledger.json`, `fixtures/private/golden-expected.json`, `fixtures/private/ (real files, untracked)`. The orchestrator copies them locally; they are never committed.
- `tools/extract-golden.mjs` defaults to `fixtures/private/` when it exists, else to the sample. `tools/extract-golden.mjs --check` compares its output against `fixtures/private/golden-expected.json` and prints `GOLDEN PASS`, or `SKIP golden` when the private set is absent. The gate calls `--check`.
- No real number appears in any committed file, doc or test (§13.14).
- `fixtures/<real workbook>`, `fixtures/sample-ledger.json` and `fixtures/sample-expected.json` are removed from the index in Stage X5. The sample files replace them.

### 13.13 Public documentation and licence

- Root `README.md`: what it is; install and run (Node.js optional; `start-silver.cmd` or `node server.mjs`); portable (copy the folder, no install); **privacy section** (data stays in the browser's IndexedDB; no account; exports are local files); data sources and attribution (currency-api-tr MIT; Turkpidya; gold-api.com; open.er-api.com; SheetJS); disclaimer (not financial advice; market reference is display only); licence; release notes section (no tag created by coders).
- `docs/PRIVACY.md` is **dropped**. Privacy is a README section only.
- `LICENSE`: MIT for project code; SheetJS vendor notice (Apache-2.0, `vendor/xlsx.full.min.js`) kept verbatim; third-party data attribution lives in README, not in LICENSE.

### 13.14 Docs sanitisation, history and release ([decided user 2026-12-31])

- Dev logs are cleaned and published: every docs/*.md (SPEC, ROADMAP, CHANGES, INTERVIEW, LOG, README, IDEAS-FUTURE) is sanitised. Windows and absolute paths, LAN addresses, device names, the workbook author name and personal quotes are removed or paraphrased neutrally; technical content is kept. No doc file is removed; all stay tracked and public.
- Scan list: the personal-pattern list and the real golden numbers are held by the orchestrator outside the repo. They are not written into any repo file, including this one.
- History: NOT rewritten. The latest commit ships clean; older commits keep old content (accepted by the user). No filter-branch, no orphan rebuild, no reflog or gc tricks.
- HEAD scan (Stage X5): the external pattern list and the real-number list give no output at HEAD.

### 13.15 Reconciliation record (2026-12-31)

- METAL_CONFIG moved to `js/state/app-state.js`. Both metals use `portfolioId` `'default'`; separation is the key `'log'` vs `'log:gold'`.
- Prefs shape: per-metal `rates`, legacy `rate` read into `rates.silver`, shared `bandEdge`.
- i18n: six keys replaced by the set in §13.10. Dropped `metal.tabs`, `tip.metal`, `data.importMetalMismatch`.
- Import: no mismatch refusal. JSON acts on the active metal; workbook import is silver-only.
- Tabs: `role="tablist"` markup (§13.1), not aria-pressed buttons.
- Fixtures: `.xlsx` synthetic sample; tests read JSON directly; `--check` owns the real-value comparison.
- Real numbers removed from SPEC and ROADMAP.

## 14. Round 6 — app rename and per-metal market state (2026-12-31; implemented and committed 16ae282)

Record of what was built. Nothing in §1–13 changes; all Stage W/X contracts stand.

### 14.0 App name, compatibility kept

- Visible name is now "Gold-Silver Ledger" (EN) / "Altın-Gümüş Defteri" (TR): `app.title`, `index.html` title, manifest, README, LICENSE, code comments, launcher messages (`tools/launcher.mjs`, `start-silver.cmd`).
- Identifiers unchanged for compatibility: DB name `silver-ledger`; storage keys `silver:prefs`, `silver:textSize`, `log`, `log:gold`; export format `silver-ledger-export`; server identity `{ app: 'silver-ledger', version: '3' }`. No migration.

### 14.1 Per-metal market state (bug fix)

- Bug: the gold tab showed the silver reference rate because `refreshMarket` called the fetcher without `metal` and market state was shared between metals.
- Market state is now per metal: `result`, `fetchedAt` and `loading` are held per metal. `refreshMarket` passes `metal` plus `preferredSource` and `customUrl` from `prefs.sources[metal]`. Switching metals refreshes the reference for the active metal.
- New state actions: `setMetalSource(metal, source)`, `setMetalApi(metal, url)`.

### 14.2 Prefs: per-metal market sources

- `silver:prefs` gains `sources: { silver: { source: '', api: '' }, gold: { source: '', api: '' } }`.
- `source` is `''` (auto) or one of `currency-api-tr`, `jsdelivr`, `turkpidya`, `composite`, `custom`. `api` is empty or an `http(s)` URL. Invalid values are dropped on read.

### 14.3 market.js

- `fetchReference` accepts optional `preferredSource` and `customUrl`. A set custom API is tried first (`sourceId 'custom'`, attribution `Data: custom API`, `{ single, ok }` shape). A preferred built-in source goes first; without it the default order is the fallback. With no options the default behaviour is unchanged (silver, legacy order).
- The custom API is reference-only and never feeds profit, held, avg or break-even.

### 14.4 Settings popover and i18n

- The Settings popover gains a per-metal source select and an optional custom API URL input. New TR/EN keys: `settings.marketSource`, `settings.source.auto`, `settings.apiOptional`, `settings.sourceNote`.

### 14.5 Service worker, tests, verification

- `CACHE_NAME = 'silver-ledger-v7'` (v6 removed); `test/sw-policy.test.mjs` updated. New `test/round6-market.test.mjs`.
- Verification: gate `PASS 206 / FAIL 0`; release-check clean; `SMOKE PASS`; probe `PROBE PASS 114/114`.
