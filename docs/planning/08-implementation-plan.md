# Implementation Plan

Phases are an execution order, not a scope ceiling (brief §1). Each phase ends with working, tested software.

## Phase 1 — Foundation
Scaffold Next.js/TS/Tailwind; design tokens from `04-design-system.md` as CSS variables; Drizzle schema for all tables in `02-data-model.md`; migrations; seed reference data (10 provinces, major cities, category tree with `is_essential` and COICOP mapping, unit conversions, currency eras incl. the April 2024 ZWL→ZiG break).
**Exit:** migrations run clean, seeds load, typecheck and lint pass.

## Phase 2 — Ingestion
Robots-aware rate-limited fetcher with conditional requests and content-hash caching; `fetches` audit; collectors for ZimPriceCheck (tables API + price pages), Techzim fuel (JS constant extraction), ZIMSTAT (media discovery + PDF parse), exchange rates (ZPC + er-api corroboration); normalisers (units, currency, era); validators and confidence scoring per `03-methodology.md` Part A.
**Exit:** real data in the database; `ingestion_runs` green; validation flags visible; zero fabricated rows.

## Phase 3 — Calculation engine
Pure functions in `lib/calc/`: stepped electricity, vehicle running cost, internet/mobile, household basket with equivalence scaling, affordability against ZIMSTAT poverty lines, scenario diffing, trend attribution, currency conversion by basis.
**Exit:** unit tests pass including the worked ZESA 350kWh = USD 63.60 fixture; every function returns value + currency + basis + confidence + sources.

## Phase 4 — Core UI
Design system components (provenance stamp, freshness chip, stat row, ledger, rate-basis selector); bespoke SVG charts with era breaks and uncertainty rendering; Home, Cost of Living, Category, Cities, Data, Sources, Methodology.
**Exit:** pages server-render with real data; mobile verified; no number without provenance.

## Phase 5 — Interactive journeys
Build, Compare, Simulate, Calculators; URL-encoded state; number transitions on scenario change.
**Exit:** a user can build a household, get an affordability verdict, simulate a change and see line-by-line movement.

## Phase 6 — AI
Provider adapters, tool layer over the calc engine, intent router, deterministic fallback, grounding validator, caching, rate limits, `/ask` UI with visible tool calls and citations.
**Exit:** evals pass at 100% grounding; assistant answers correctly with no API key configured.

## Phase 7 — Community & admin
Contribution flow with validation, dedupe, confidence; moderation queue; projection into observations; admin for sources, runs, quality, taxonomy, AI config, health; auth and roles.
**Exit:** a submission can be made anonymously, moderated, and appear with community provenance.

## Phase 8 — Testing, visual QA, audit, deploy
Full test suite; Playwright journeys; accessibility and responsive passes; visual QA on every major page against the §11 anti-pattern checklist with redesign of weak sections; final audit against brief §30; Docker deployment and health checks.
**Exit:** tests green, audit documented, deployment reproducible.

## Non-negotiables carried through every phase

1. No fabricated data. If a source fails, record the failure and find an alternative.
2. No number without currency, basis, provenance and confidence.
3. No LLM arithmetic.
4. No scraping against `robots.txt`.
5. No page ships that fails the visual anti-pattern checklist.
