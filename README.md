# Gold-Silver Ledger

Altın-Gümüş Defteri

Gold-Silver Ledger is a local-first, offline personal ledger for gold and silver purchases and sales. It runs entirely in the browser, keeps data on the device in IndexedDB, requires no account and no paid dependency, and makes no forecasts. The market reference is informational only and never feeds any profit figure.

## Quick start

- Requires Node.js (any current LTS) for the tiny static server. No build step, no package install.
- Windows: double-click `start-silver.cmd`; it finds Node.js, starts the server and opens the browser.
- Any OS: `node server.mjs` (optionally `node server.mjs 8081`), then open `http://localhost:8080/`.
- The app is an installable PWA; installing it is optional.

## Features

- Two separate ledgers, Gold and Silver, switched with a tab in the header; each keeps its own records, rate and export files.
- Settings let you pick the market reference source per metal and optionally enter your own price API URL.
- Four screens: Bands, Dashboard, Ledger, Data.
- LOFO (lowest-cost-first-out) costing and a lot register.
- Rate bands around the held average rate, with an adjustable edge.
- All-in figures: realised profit/loss plus held value, at the market rate or a manual rate.
- Market reference for display only; the ledger works fully offline.
- XLSX, CSV and JSON export and import per ledger.
- Turkish and English UI, dark and light themes, text size options.

## Data and privacy

- All ledger data stays in the browser (IndexedDB) on your device. Nothing is uploaded, there is no account and no telemetry.
- The only network calls are the market reference fetches; with the network down the app still works.
- Exports are ordinary local files you choose where to save.
- This repository ships a synthetic sample ledger for tests only. No real user workbook, transaction or figure is included.

## Data sources

- currency-api-tr (MIT) for Turkish market silver and gold gram prices, with a jsdelivr mirror.
- Turkpidya and gold-api.com / open.er-api.com as fallbacks.
- SheetJS (`vendor/xlsx.full.min.js`) for spreadsheet read and write.

## Disclaimer

Not financial advice. Market values are reference figures shown for context and never change any profit, held amount or break-even figure.

## Development

- Gate (all tests, no browser): `powershell -NoProfile -File tools/gate.ps1`
- Browser smoke test (needs a Chromium browser; set `CHROME_PATH` or pass `--browser=<path>`): `node tools/smoke.mjs`
- Regenerate the synthetic fixture: `node tools/make-sample.mjs` then `node tools/extract-sample-expected.mjs`
- Personal-data scan before release: `node tools/release-check.mjs`

## License

MIT for the project code; see `LICENSE`. The bundled SheetJS build keeps its own Apache-2.0 notice.
