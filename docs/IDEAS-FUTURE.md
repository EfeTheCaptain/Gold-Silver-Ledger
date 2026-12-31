# Future ideas (deferred — not planned, not built)

Notes captured for later review. Nothing here is in scope for the current build round.

## 1. Inflation comparison (TÜFE) + bread and gasoline references

**User's words (2026-12-27):** "How much have we lost by waiting (not profiting more), how much would cash lose if it was waiting as cash." Then clarified: "lost amount to inflation. We don't do interests." And: "I want 2 more comparisons. Bread and gasoline prices. Check https://github.com/emraher/tuikr".

### What it would show

Three side-by-side reference series for the same date window, in TL:

1. **TÜFE (inflation)** — the purchasing power of the TL spent on silver, then vs now. No deposit interest, no bank rates.
2. **Bread** — how many loaves the same TL bought then vs now.
3. **Gasoline** — how many litres of gasoline the same TL bought then vs now.

Plus the silver side: the same money held as silver, valued at the active rate. So a window like "the TL you spent on 2025 buys" shows: cash lost X% to inflation; bread bought N loaves then, buys M now; gasoline bought N litres then, buys M now.

### Facts checked (2026-12-27)

- **tuikr (emraher/tuikr)** is an R package only. It queries TÜİK's SDMX endpoint (`https://nsiws.tuik.gov.tr/rest/data/<dataflow>/<key>/?...`) and the veriportali.tuik.gov.tr portal API (which needs a cookie session: landing page first, then the API with `Referer`/`Origin`/`X-Requested-With`).
- From this machine, with no session/auth: the SDMX `data` endpoint returns **401 Unauthorized** and **no CORS header**; the veriportali API returns 404 without the session. So a browser-only local-first PWA **cannot** call TÜİK directly.
- Consequence: the data has to arrive one of these ways —
  (a) a **snapshot JSON shipped in the repo** (`fixtures/`), refreshed occasionally by a small script;
  (b) a **proxy inside `server.mjs`** that performs the tuikr-style session (landing page cookie, then API) and caches the result to disk so the app stays offline-first;
  (c) some other keyless, CORS-enabled source for TÜFE / bread / gasoline (needs a research pass — none tested yet).

### Hard rules the feature must keep

- The reference numbers never feed any profit figure; they are a labelled, attributed reference like the market price.
- No interest, no deposit/bank comparison, no "you should have" advice, no buy/sell wording.
- Dates are optional: today only **2 of 29 rows** in the imported workbook have dates. A window needs two dates, so the feature must work on a user-picked date window (start/end) and state clearly where no date exists.
- Offline-first: cached snapshots only; no network call may block a screen.
- Turkish and English labels; TL formatting per the app's locale rules.

### Open questions to answer before any build

- Which period grain: monthly TÜFE (TÜİK publishes monthly), monthly average bread and gasoline prices? Bread is not one national price (TÜİK publishes monthly average prices for some goods; Istanbul/Ankara vary).
- Which gasoline grade and city (95 octane Istanbul suggested retail?).
- Snapshot file format and who updates it.
- Which "window" is the default: each dated buy? whole ledger? user-picked range?
- Computing "lost to inflation": e.g. inflation factor = CPI_end / CPI_start; the TL cost of a buy in start-period purchasing power = cost × CPI_end / CPI_start; the loss = cost × (CPI_end / CPI_start − 1). Bread: loaves bought = cost / breadPrice_start, versus cost / breadPrice_end. Same shape for gasoline (price per litre).
