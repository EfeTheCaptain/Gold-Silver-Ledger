# INTERVIEW — Altın-Gümüş Defteri (Gold-Silver Ledger)

## 2026-12-20 — round 1 (product shape)

| # | Question (plain English) | Recommendation | User answer |
|---|---|---|---|
| 1 | Where should the app live and where does your data get stored? | Local-first web app, no server | "Local-first web app, no server (Recommended)" |
| 2 | The sheet has a "Mevcut Kur" box you type by hand. How should that work? | Auto-fetch live price + manual override | "Auto-fetch live price + manual override (Recommended)" |
| 3 | Which grams are still in my pocket — keep the sheet's rule exactly? | Keep the sheet's rule exactly | "Keep the sheet's rule exactly (Recommended)" |
| 4 | Language and number format? | Turkish, Turkish numbers | "Turkish + English switch" |
| 5 | Need existing spreadsheet data on day one? | Upload the .xlsx and it loads | "Yes — upload the .xlsx and it loads (Recommended)" |
| 6 | Where will you actually use it? | Phone + computer, installable | "Phone + computer, installable (Recommended)" |

## 2026-12-20 — round 2 (scope change, mid-investigation)

Asked: "But I want to improve it. Not just implement it 1 to 1. So come up with an improvement plan also."

Effect: deliverable changed from 1:1 port to Phase 1 faithful port + Phase 2 improvement plan
(SPEC §6, ROADMAP Stage D). No prior answer was invalidated.

## 2026-12-20 — round 3 (answers to SPEC §8 open items)

| # | Question | User answer | Consequence |
|---|---|---|---|
| 1 | Are ledger rates retail prices including dealer spread, and do you want a fee field? | "Does mean bank fee ? These bought online, stored online, so final prices. Idk what spread mean here, if it answers your question, no need to explain it." | Rates are **all-in final prices** from an online purchase + online storage platform. No separate fee/commission field needed — improvement item 14 dropped. Also reveals: the metal is **custodied by a platform**, not held at home, so the platform's own transaction history is a real import source. |
| 2 | Dates for the 59 existing transactions? | "?" | Question not understood as asked; needs re-asking in plain English (see round 4). The reason dates matter: without them the app cannot show a timeline of the position. |
| 3 | One portfolio or a second metal/account? | "Maybe later." | Ship one portfolio. Keep records keyed so a second can be added later without a rewrite, but build no multi-portfolio UI. |
| 4 | Current-rate box manual-by-default with spot as labelled reference? | Not answered directly; superseded by "bought online, stored online" — the platform is where the user transacts, so its quote matters more than spot. | Planner to resolve; spot stays a labelled reference only. |

## 2026-12-20 — round 3 also added a new primary requirement

> What I want thorough app can guidance for future movements buy/sell operations and record my
> buy-sell. Then maybe improve it further for forecasting but that's future plan. Get researcher
> and planner shape app better app should cover, how can be improved, what else already made and
> can we implement app and merge ours.

Understood as: two jobs, in this order — (1) record buys/sells, (2) **advise on the next move**.
Forecasting is explicitly a later phase, not launch scope. Research requested into what already
exists and whether our app can be built on / merged with it. Logged in `CHANGES.md`.

## 2026-12-20 — round 4 (re-asked in plain English; answers)

| # | Question as asked | User answer | Decision taken |
|---|---|---|---|
| 1 | The sheet never records WHEN a buy or sell happened. What should the app do? | "I bought all them manually, when seemingly lowers week/month. As you can see some them quite high. Those mistakes. I thought price going increase but did not. Some sort economical manipulation/normalization happened beyond foresight. Dates are kind of irrelevant because since I typed all by hand took too much time and effort and dates did not affect general picture. How much I from range price. Low/med/high. This my understanding things. nothing professional." | **Dates dropped as a requirement.** No date field, no timeline, no charts, no backfill prompt. The user's own mental model is the LOW/MID/HIGH price-band view, which becomes the app's primary screen. |
| 2 | Can you download your past transactions from the platform? | "not possible. not needed either. These values match bank's values almost." | **Platform import dropped.** The .xlsx is the record of truth and already reconciles with the bank. |
| 3 | What should the app treat as "the current price" when it advises? | "I don't know what that means. Currently I can't buy or sell. No reserve money buy, not worth sell, be loss." | Spot-vs-premium framing **rejected as unusable** for this user: any market price shown must be plainly labelled and must never silently feed a profit number. The second half is the key design input — the user reads held average 108.925987 as "selling means a loss". See CHANGES 12:40. |
| 4 | How should guidance behave day to day? | "Hmm there lots of possibilities for this one. If it's not going to affect initial build app should keep this as 'to planned' still." | **Guidance UI deferred** to a "to be planned" stage. Initial build adds only the structural hooks guidance will later need, so it cannot force a rewrite. |

## Still open

Nothing blocking. Optional only: confirm the app may display a delayed public market reference
(keyless tier is ~20 min stale, attribution required), and confirm the single headline number on
the dashboard once wording is drafted.

## 2026-12-27 - round 3: layout, text size, calm explorer, hover info

User feedback (verbatim): "What rate explorer draggable filter do ?" / "This line confusing: Rate: 104.00 TL/g Held Value: -9,533.39 TL All-In: +2,935.63 TL ... Held Grams x Chosen Rate - Held Cost and not readable cleanly." / "Everything is too cramped up. Rate map totally unreadable me. When I slide rate explorer button whole UI goes crazy." / "app doesn't use whole page uses middle section only. Instead group everything and tidy up page." / "Prepare 4-6 different layout styles using dumb boxes and simple text and offer me and let me choose path forward." / "Dashboard tad bit better. All text too small. Have setting gear icon settings. should modular enough so handle different text sizes." / "Ledger and Data clean now ... use similar -/+ and color scheme gram silver well. This unreadable me, either too crowded or maybe it's because it's just plain text, too small read."

Decision: Rate Explorer is a what-if PREVIEW (not a filter): it picks a hypothetical rate and shows what the position would be worth there. It changes nothing and resets on reload. The "UI goes crazy" cause: the readout shared the slider's flexible row, so changing digit widths resized the track under the pointer.

Mockup offer: 6 wireframe layouts drawn in docs/mockups/layout-options.html (Wide Workbench, Card Grid, Left Rail + Stage, Split Map/Explorer, Tabbed Focus, Stacked Large Type).

User answer (verbatim): "I like Option 4's Rate explorer piece and Gram Distribution piece. I don't know what those yellow slits do. I also liked Option 5 - Tabbed Focus' tabs for held, avg, break-even. Again I don't know what those slits do. We should get a detailed hover info popup for each element."

Follow-up answer (verbatim): "Option A - Split view + top strip (Recommended)".

Decision taken (no further user question; user said act autonomously on non-critical choices):
- Merged layout = top strip (Held, Avg, Break-even) + split Rate Map / Rate Explorer (Option 4 stacked result rows) + Gram Distribution, Legend, Distance cards.
- Yellow slits were crude wireframe ticks for the rate markers -> real screen gives each marker its own colour/symbol, legend value and hover popup.
- Every element gets a hover info popup.
- Full page width, gear Settings with text-size scale (S/M/L/XL) saved on device, calm explorer (result tiles fixed under the slider), wide rate map lanes, ledger summary as stat tiles with sign colours.

2026-12-31 round 5 | Orchestrator asked three release questions via the question tool. Q1 test data in the repo -> A "Fake sample public, real stays local": the public repo ships a synthetic sample ledger and its own generated expected numbers; the user's real workbook, real 29 transactions and real golden values stay on his disk untracked. Q2 development logs -> A "Clean and publish them": docs/*.md are sanitised (no absolute paths, LAN IPs, device names, author name, personal quotes) and published. Q3 history rewrite -> A "Only clean the latest commit": no history rewrite; the latest commit ships clean and old commits keep their old content.
2026-12-27 round 4 | User feedback from an annotated screenshot (kept locally, not part of this repository): the user said the Bands rate map slit is confusing, a lane row value is unclear, and some legend/card items are redundant or poorly aligned or unreadable. -> Orchestrator: de-dup Bands screen (lanes are the value source), make marks visible + labelled, align card row, fix dark-mode contrast. Decided autonomously per standing preference.

## 2026-12-31 — round 6 (rename, gold reference fix, editable APIs)

User request (verbatim): "Silver Ledger" Change the name to Gold-Silver Ledger. Gold values are certainly wrong (69.8447) tl/g. In the settings let apis be editable. Gold/Silver source and/or api(optional).

| # | Question (plain English) | Decision | Source |
|---|---|---|---|
| 1 | What is wrong with the gold tab reference? | Bug: the market fetch did not pass the active metal and one shared cache served silver xag_gram (69.8447) to gold. Fixed with per-metal market cache and metal/source passed to the fetcher. | diagnosis |
| 2 | What exactly gets renamed? | Visible name → Gold-Silver Ledger (TR Altın-Gümüş Defteri): title, i18n, manifest, README, LICENSE, comments, launcher text. DB name, storage keys, export format and server identity stay for compatibility. | self-decided (routine scope) |
| 3 | How are APIs editable? | Settings popover: per metal (Gold / Silver) a source select (Automatic, currency-api-tr, jsdelivr, turkpidya, composite, custom) and an optional custom API URL (http/https only). Saved in silver:prefs sources. A custom URL is tried first when set; built-in fallback order still applies. | self-decided (user asked "source and/or api (optional)") |
| 4 | Does the custom API feed profit or change figures? | No. It is a market reference only, labelled "Data: custom API", never feeds any profit figure. | standing non-negotiable |
