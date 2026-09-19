# Final Audit

Conducted 18 September 2026 against the acceptance criteria in the project brief (§30). Every claim below was verified by running the thing, not by inspecting the code and assuming.

---

## Verification run

| Check | Result |
|---|---|
| Unit and integration tests | **67 passed** |
| End-to-end journeys (desktop + mobile) | **62 passed** |
| AI evaluations (grounding, refusal, injection) | **14/14 passed** |
| TypeScript strict typecheck | **clean** |
| Production build | **clean** |
| Automated visual sweep, 18 pages × light/mobile/dark | **0 issues** |

## Data actually held

| | |
|---|---|
| Price observations | **8,555** across **1,422** items |
| In the current currency era | 817 |
| Date range | 25 Jul 2019 → 18 Sep 2026 |
| Official ZIMSTAT statistics | 48 |
| Exchange rates | 10 across **6 bases** |
| HTTP fetches logged (audit trail) | 476 |
| Active sources | 7 |

Nothing in that table is invented. Every observation links to a recorded HTTP request or a moderated contribution.

---

## Product

**Does it genuinely answer what life costs in Zimbabwe?**
Yes, with stated limits. A household profile produces a monthly cost from real observed prices and published tariffs, with an affordability verdict against ZIMSTAT's own poverty lines. Where data is missing the total says so and is marked incomplete.

**Is it clearly different from a price-checking website?**
Yes, and this is demonstrable rather than asserted. Running the same household (ZiG 15,000 income, family of four) across every rate basis:

| Rate basis | Income in USD | Expense pressure |
|---|---|---|
| Official | 562.45 | 43% |
| Maximum business | 549.17 | 44% |
| Informal (high) | 500.00 | 48% |
| Informal (low) | 454.55 | 53% |
| Cash | 375.00 | 64% |

The same salary, the same month, the same shops — and a 21-point swing in how much of it the month consumes. No price-comparison site can express that, because it requires modelling the household rather than the product.

A subtler result the engine surfaces: the *poverty classification* stays constant across bases while *expense pressure* moves sharply. That is correct and informative — the poverty line is published in ZiG and converts at the same rate as the income, whereas real costs are substantially USD-denominated. The currency gap hurts through prices, not through the poverty threshold.

**Does it help with real decisions?**
Build, Simulate and Compare answer "can I afford this", "what if rent rises", "what does the car actually add", "which rate should I be paid in".

**Does it work for multiple types of user?**
Four household archetypes, any city, five rate bases, three lifestyle levels, and URL-encoded state so a result can be shared without an account.

## Data

**Are important sources represented?** Official statistics (ZIMSTAT), gazetted tariffs (ZETDC), fuel (ZERA ceilings), produce (Mbare Musika ground surveys), statutory fees, telecoms, and exchange rates across every published basis.

**Are sources documented?** `/data/sources` lists each one with its licence position, robots posture, request count and last-collected time — including the sources we deliberately refuse, and why.

**Are timestamps and provenance handled?** `observedAt` is stored separately from `collectedAt`. This is not academic: Techzim's fuel block was collected today but observed six months ago, and the platform reports it as six months old rather than current.

**Are estimates distinguished from official statistics?** Structurally. `official_statistics` is a separate table from `price_observations`, and an `estimate` cannot be created without a non-null `basis_note`. Every line in the interface is badged with what it rests on.

**Is freshness visible?** Every figure carries an "as of" date; anything beyond its category's staleness threshold is flagged in the interface.

## Intelligence

**Are calculations reliable?** The stepped electricity model reproduces the tariff publisher's own totals table at all seven published consumption points — 50, 100, 200, 300, 400, 500 and 1,000 units — including the 6% rural electrification levy. That is an independent oracle, not a self-consistent test.

**Are affordability models understandable?** Every verdict shows the poverty line used, its source and period, the household scaling, and the arithmetic.

**Are trends meaningful?** 29 monthly fuel points spanning Jan 2024 to Sep 2026, with currency-era discontinuities drawn as breaks rather than interpolated.

**Does it turn data into insight?** The currency-spread analysis, the three-series inflation explanation, provincial divergence, and scenario attribution all state something no single price could.

## AI

**Grounded?** Structurally. Every numeral in an answer is matched against values the tools returned; failures regenerate once, then fall back to the deterministic engine. 14/14 evaluation cases pass.

**Can it access platform data?** Twelve tools spanning search, prices, history, rates, tariffs, official statistics, household cost, simulation, conversion and coverage.

**Does it use calculation tools?** It has no other way to produce a number.

**Does it explain assumptions?** Assumptions and sources are returned by the tools and rendered under every answer.

**Does it avoid inventing facts?** Verified by the refusal set: asked about rent in Gweru or the price of bread, it says we do not hold it rather than estimating.

**Genuinely useful rather than decorative?** It answers the product's real questions with no API key configured at all.

## UX

**Can a new user understand it immediately?** The homepage leads with the currency spread, because that single fact reframes every other number.

**Is browsing possible without an account?** Verified by test across five pages: no sign-in prompt anywhere in the public site.

**Are journeys intuitive?** Build → Simulate → Compare are linked in sequence and carry state.

**Is mobile excellent?** Zero horizontal overflow on any page at 390px, verified automatically. Forms work without JavaScript. Chart labels were re-engineered after QA found SVG text scaling down to ~6px on phones.

## Visual quality

Against the brief's own anti-pattern list: no uniform card grid (ledger rows and hairline rules instead), no gradient hero, no decorative blobs, no centred body prose, one shadow depth, no default component-library chrome, and no number rendered without currency and provenance.

The design language is documented in `04-design-system.md` and derives from Zimbabwean granite, msasa woodland and verdite rather than a flag palette. Dark mode is a first-class theme, not an inversion.

## Engineering

**Reliable?** Errors handled at every boundary; the assistant degrades through providers to a deterministic engine rather than failing.

**Maintainable?** The calculation engine is pure and tested; the UI and AI share one aggregation path, so they cannot disagree.

**Secure?** Zod validation at every boundary, parameterised queries throughout, rate limits on AI and contributions with a global ceiling, scrypt password hashing, HttpOnly SameSite cookies, security headers, hashed client fingerprints, and control-character stripping on all community text.

**Reproducible deployment?** Docker image with a persistent volume, collectors as a separate scheduled service, and a health endpoint that reports data staleness rather than just process liveness.

**Usable admin?** System overview, moderation queue, source activation, ingestion history, robots-blocked requests, and a data-quality queue.

---

## Defects found and fixed during this build

Recorded because a build that claims to have found nothing has not looked.

| Found by | Defect |
|---|---|
| Own validator | Unit conversion applied twice for produce sold in named local units (Sandak, Pocket, Bundle) |
| Own validator | Fuel price-history dates resolved as product names |
| Data inspection | "Required Quantity" and "Total Amount" columns ingested as prices — 1,635 bad rows |
| Data inspection | Bare `$` treated as USD, relabelling historical ZWL prices as hard currency |
| Data inspection | Median taken across mass and count units for the same item |
| Data inspection | Single-product tables creating items named after price types ("ZERA maximum price") |
| Unit test | Outlier detection silently inert when MAD was zero |
| Visual QA | Trend series filtered by confidence, deleting the history the chart exists to show (2 points instead of 29) |
| Visual QA | Era break drawn on USD series, which run continuously through the redenomination |
| Visual QA | SVG chart text rendering near 6px on phones |
| Visual QA | `.gitignore` rule `build/` excluding `app/(site)/build` from git *and* from Tailwind's scanner |
| AI eval | Grounding extractor splitting ISO dates into negative numbers |
| AI eval | Search-term echo reflecting injected text back as platform output |

## Honest limitations

1. **No rent data.** Property portals disallow or block collection. This is the largest gap and it is shown rather than filled.
2. **No current supermarket staples.** Thousands of historical observations exist, but all pre-date the April 2024 currency change and cannot be carried forward.
3. **No public transport fares.**
4. **Geographic concentration.** Current observations are overwhelmingly Harare, so city comparison currently differs only where user inputs differ. The platform says so on both the Cities and Compare pages rather than inferring other cities from provincial inflation, which would be modelling presented as observation.
5. **Thin data in places.** Many current items rest on a single observation and are labelled "thin data".
6. **Community contributions are the designed remedy** for 1–4, which is why that pipeline is built as an evidence system rather than a comment box.
