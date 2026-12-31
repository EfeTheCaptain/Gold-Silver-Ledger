# docs/ — Altın-Gümüş Defteri (Gold-Silver Ledger)

Start here. Each file answers one question; open only what you need. The app is built and runnable via `start-silver.cmd`; UI/UX round 2 is in `SPEC.md` §11 / `ROADMAP.md` Stage U; round 3 is in `SPEC.md` §12 / Stage V.

| File | Answers |
|---|---|
| `SPEC.md` | What the spreadsheet actually is; the costing rule (**LOFO/LCFO**, keep-dearest, row-order tie-break) that must be reproduced exactly; verified facts incl. the dated-row proof that the loss is a real price fall not markup; confirmed decisions; tested price sources; initial-build scope; headline framing; deferred guidance; 11 re-ranked improvements |
| `ROADMAP.md` | Build order in Stages A–V (includes quarantined Stage G), one single-command "Done when" per task, and the standing gates |
| `INTERVIEW.md` | Every question asked and the user's verbatim answer, with the decision each produced (rounds 1–4) |
| `CHANGES.md` | Scope changes and my own withdrawn claims, with exact user wording and timestamps |
| `LOG.md` | One-line running record: what happened, verdict, next action |
| `IDEAS-FUTURE.md` | Deferred ideas not built: inflation (TÜFE-only) comparison + bread/gasoline references, and why TÜİK needs a snapshot/proxy |
| `mockups/layout-options.html` | The six wireframe layouts offered in round 2; the chosen one (Split view + top strip) is what SPEC §12 / Stage V built |

## Golden gates (from the active sample fixture)

261 g held · held avg rate **125.766284** · held cost **32825 TL** · realised
**+5326 TL** · unrealised **−7247.00** at rate 98 / **−14416.67** at today's 70.53 ·
all-in **−1921.00** at 98 / **−9090.67** at 70.53 · buckets **46 / 157 / 58 g** ·
break-even **105.360153 TL/g** · realised + unrealised = all-in within 2e-5.

## Non-negotiables a subagent must not violate

- The LOFO rule is closed-form and order-independent: reordering changes no figure and no
  retained-lot multiset; row order is a deterministic tie-break only. A date never overrides it;
  nothing may destroy the user's intended entry sequence or a row's attached date.
- Dates are optional and computation-inert. No chart or figure may depend on them.
- A fetched market price never silently feeds a profit figure, and a stale rate is never shown as current.
- The workbook beside `server.mjs` auto-loads only into a brand-new log (zero records ever); once any record exists it is never auto-imported again.
- The single source of truth is the private workbook (Sheet1 only, Sheet2 empty, cols A–M, no named
  ranges). Read it; never modify it.
