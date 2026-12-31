<div align="center">

# Gold-Silver Ledger

**A local-first ledger for gold and silver buys and sells.**

No account. No cloud. No build step. No paid services. Your numbers stay in your browser.

<sub>Altın-Gümüş Defteri — Türkçe arayüz de var.</sub>

</div>

---

<p align="center">
  <img src="docs/screenshots/bands.png" alt="Gold-Silver Ledger — Bands screen" width="900">
</p>

<p align="center"><em>Bands — where your average cost, break-even and both rates sit, plus a small rate explorer.</em></p>

## What it does

Gold-Silver Ledger is a small, practical app for keeping a personal record of gold and silver
purchases and sales. It replaces a spreadsheet, not your broker.

- **Two separate ledgers** — Gold and Silver, each with its own records, own saved rate and own
  export files, switched with a tab in the header.
- **Costs that follow the rule you already use** — lowest-cost-first-out (LOFO) lot costing, with a
  lot register showing which purchases are still holding grams.
- **Three numbers that matter** — realised profit/loss from completed sales, held grams valued at
  your rate, and all-in.
- **Rate bands** — your held average, break-even, your own rate and the market reference on one
  map, with an adjustable band edge.
- **Your rate is yours** — type it by hand, or take the fetched market reference with one click.
- **Works offline** — after the first load the app shell is cached; the ledger works with no network.
- **XLSX, CSV, JSON** — export and import per metal. Sheets you can open in Excel, data you can back up.
- **Turkish and English**, dark and light (follows your system), four text sizes.

## The screens

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Dashboard screen" width="900">
</p>

<p align="center"><em>Dashboard — realised, held value and all-in at the active rate.</em></p>

<p align="center">
  <img src="docs/screenshots/ledger.png" alt="Ledger screen" width="900">
</p>

<p align="center"><em>Ledger — every buy and sell, editable, reorderable, with dates optional.</em></p>

## Gold and silver, separately

Each metal has its own ledger, its own rate, and its own market reference. A small gold ledger in
the screenshots below uses demo entries; the silver figures come from the synthetic sample shipped
with the repository.

<p align="center">
  <img src="docs/screenshots/gold-dashboard.png" alt="Gold dashboard" width="900">
</p>

<p align="center"><em>Gold dashboard — the same three numbers, in gold's own ledger.</em></p>

<p align="center">
  <img src="docs/screenshots/gold-bands.png" alt="Gold bands" width="900">
</p>

<p align="center"><em>Gold bands — gold's own reference, never silver's.</em></p>

## Your own rate, your own source

The market reference is context, never input to a profit figure. In Settings you can choose the
market source per metal — Automatic, `currency-api-tr`, `jsdelivr`, `turkpidya`, `composite` or
Custom — and optionally paste your own price API URL. A custom API is tried first when set, and is
still shown only as a labelled reference.

<p align="center">
  <img src="docs/screenshots/settings.png" alt="Settings popover with source and API controls" width="900">
</p>

<p align="center"><em>Settings — text size and per-metal market source / optional API URL.</em></p>

## Data stays on your device

<p align="center">
  <img src="docs/screenshots/data.png" alt="Data screen with import, export and about" width="900">
</p>

<p align="center"><em>Data — import a workbook, export XLSX / CSV / JSON, read what the app is.</em></p>

- All ledger data lives in your browser's IndexedDB on this device. Nothing is uploaded.
- There is no account, no telemetry and no analytics.
- The only network calls are market reference fetches. With the network down, the app still works.
- Exports are ordinary local files you choose where to save.

## Honest limits

- It is a **ledger**, not a trading platform: no live trading, no price alerts, no forecasts and no
  investment advice.
- Profit, held value and break-even use **your active rate**. The market reference is shown for
  context and never feeds those figures.
- The public repository ships a **synthetic sample ledger** only. No real workbook, transaction or
  figure is included.
- Market data depends on free third-party endpoints and can be unavailable, delayed or stale; the
  app says so instead of pretending otherwise.

## Quick start

- Requires Node.js (any current LTS) for the tiny static server. No build step, no package install.
- **Windows:** double-click `start-silver.cmd`; it finds Node.js, starts the server and opens the browser.
- **Any OS:** `node server.mjs` (optionally `node server.mjs 8081`), then open `http://localhost:8080/`.
- The app is an installable PWA; installing it is optional.
- Portable: copy the folder to another machine and run it there. Your data stays in that browser
  unless you export and import it.

## Data sources

- [currency-api-tr](https://github.com/MehmetAkgul/currency-api-tr) (MIT) for Turkish market silver
  and gold gram prices, with a jsdelivr mirror.
- Turkpidya and gold-api.com / open.er-api.com as fallbacks.
- SheetJS (`vendor/xlsx.full.min.js`, Apache-2.0) for spreadsheet read and write.

## Development

- Gate (all tests, no browser): `powershell -NoProfile -File tools/gate.ps1`
- Browser smoke test (needs a Chromium browser; set `CHROME_PATH` or pass `--browser=<path>`): `node tools/smoke.mjs`
- Regenerate the synthetic fixture: `node tools/make-sample.mjs` then `node tools/extract-sample-expected.mjs`
- Personal-data scan before release: `node tools/release-check.mjs`
- More design notes and decision history are in [`docs/`](docs/README.md).

## Release notes

### v1.0.0

First public release.

- Separate Gold and Silver ledgers (own records, own rate, own export), switched in the header.
- LOFO lot costing, realised profit/loss, held grams and all-in, shown in Bands, Dashboard, Ledger
  and Data screens.
- Per-metal market reference with selectable source and an optional custom API URL; the reference
  never feeds a profit figure.
- XLSX, CSV and JSON import/export per metal.
- Turkish and English UI, light/dark, four text sizes, installable offline PWA.

## Disclaimer

Not financial advice. Market values are reference figures shown for context and never change any
profit, held amount or break-even figure.

## License

MIT for the project code; see [`LICENSE`](LICENSE). The bundled SheetJS build keeps its own
Apache-2.0 notice.
