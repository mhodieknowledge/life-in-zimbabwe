# Technical Architecture

## Stack decisions

Chosen against the brief's criteria: practical, maintainable, cost-conscious, replaceable — not "familiar".

| Layer | Choice | Why this and not the obvious alternative |
|---|---|---|
| Framework | **Next.js 15 (App Router) + React 19 + TypeScript** | SEO is a hard requirement (§23) and most pages are read-heavy data views. Server components render data pages without shipping the data twice. A SPA would forfeit indexability of the long-tail city/category pages. |
| Styling | **Tailwind CSS v4** with a custom token layer | Tokens from `04-design-system.md` compile to CSS variables. We use Tailwind as a utility engine over *our* tokens, and deliberately avoid any component library so the product cannot inherit a default look. |
| Database | **SQLite (better-sqlite3) + Drizzle ORM** | The dataset is modest (hundreds of thousands of observations), read-dominant, and updated by scheduled jobs. SQLite gives zero-ops, real transactions and sub-ms reads. Drizzle keeps the Postgres migration mechanical if write concurrency ever demands it. Running a Postgres cluster for this workload would be cost for its own sake. |
| Charts | **Bespoke SVG on `d3-scale`/`d3-shape`** | Off-the-shelf charts cannot express currency-era breaks, uncertainty bands or thin-data marks, and carry a recognisable default look the brief bans. We need ~4 chart types, not 40. |
| Maps | **Bespoke SVG, Zimbabwe province geometry** | No Mapbox key, no tile costs, no third-party script, works offline and on slow connections. We need a locator and a choropleth, not a slippy map. |
| AI | **Provider adapter + deterministic fallback** | See `05-ai-architecture.md`. No lock-in; works with zero keys. |
| Auth | **Session cookies + scrypt** | Minimal requirement (saved scenarios, contributions, admin). A third-party identity provider would add a dependency, a cost and a privacy surface for no gain. |
| Testing | **Vitest + Playwright** | Unit/integration plus real-browser E2E and visual QA. Chromium is already present. |
| Deployment | **Docker, single Node process + volume** | Reproducible, portable, no vendor lock. Documented Vercel + Turso/Neon path for serverless. |

## Repository layout

```
/app                  Next.js routes (server components by default)
  /(site)             public pages
  /admin              authenticated admin
  /api                route handlers: ai, contribute, calc, health
/components
  /charts             bespoke SVG chart primitives
  /data               provenance stamp, freshness chip, stat row, ledger
  /forms              build/simulate/contribute inputs
/lib
  /db                 drizzle schema, client, migrations, queries
  /calc               deterministic engine (pure, tested, AI-exposed)
  /currency           rate basis resolution + conversion
  /ingest             collectors, fetcher, parsers, validators, normalisers
  /ai                 providers, tools, router, grounding validator
  /quality            confidence, freshness, outliers, dedupe
/data                 seed reference data (locations, categories, units)
/scripts              ingest runners, migration, snapshot
/docs/planning        these documents
/evals                AI evaluation suite
/tests                unit, integration, e2e
```

## Data flow

```
Collectors ──HTTP──► raw cache (content-hashed)
    │                    │
    │                    ▼
    │              Parsers ──► Normalisers ──► Validators ──► Quality scoring
    │                                                            │
    └──────────── fetches (audit) ◄──────────────────────────────┤
                                                                 ▼
Community submissions ──► moderation ──► projection ──► price_observations
                                                                 │
                                          official_statistics ───┤
                                          tariffs / estimates ───┤
                                                                 ▼
                                                    Aggregation + calc engine
                                                          │            │
                                                      Web UI       AI tools
```

Both the UI and the AI consume the **same** aggregation and calculation functions. There is no second code path that could disagree.

## Ingestion scheduling

Cron-driven (container cron or platform scheduler), staggered by source volatility:

| collector | cadence | rationale |
|---|---|---|
| exchange rates | 6h | informal rates move intraday |
| fuel | daily | ZERA reviews fortnightly, but announcements are irregular |
| produce (Mbare) | daily | high volatility |
| groceries | daily | |
| electricity / internet / mobile tariffs | weekly | low volatility |
| government fees | monthly | static |
| ZIMSTAT releases | daily poll, monthly payload | release dates vary |
| historical backfill | once, then on demand | |

Every run writes an `ingestion_runs` row; failures alert in admin and never silently no-op.

## Performance

- Static generation + ISR for city/category/data pages; dynamic only for Build/Simulate/Ask.
- Aggregates materialised on ingest, not computed per request.
- Critical JS budget ≤ 100KB; charts server-render their SVG where interaction is not required.
- Images: AVIF/WebP, explicit dimensions, lazy below the fold.
- Targets: LCP < 2.0s on a simulated 3G connection, CLS < 0.05, TBT < 200ms.

## Reliability & security

- Zod validation at every boundary (API routes, contribution forms, AI tool arguments).
- Parameterised queries throughout (Drizzle); no string-built SQL.
- Rate limiting on contribute and AI endpoints; per-IP and global ceilings.
- Secrets via environment only; none committed; `.env.example` documents every variable.
- CSP with no `unsafe-inline` for scripts; strict referrer policy; HSTS in production.
- Session cookies `HttpOnly`, `Secure`, `SameSite=Lax`, rotating on privilege change.
- Structured logging with request ids; errors captured with stack, never leaked to users.
- Automated SQLite backup on a schedule with restore verification.
- Health endpoint reporting DB reachability, last successful ingest per collector, and stale-data warnings.

## Postgres migration path

Drizzle schema is written with dialect-portable types. Migration requires: swapping the driver, regenerating migrations for the `pg` dialect, and replacing the three SQLite-specific expressions (documented inline in `lib/db/schema.ts`). No application or calculation code changes.
