# ZiMINDEX

A cost-of-living intelligence platform for Zimbabwe.

It answers a question that sounds simple and is not: **what does it actually cost to live here, and can a given income cover it?**

It is deliberately not a price-comparison site. Prices are the raw material; the product is what you get when you connect them to official statistics, household circumstances, income, location and time — and make the arithmetic inspectable.

---

## The thesis

On 18 September 2026, one US dollar was worth **26.65 ZiG officially and 40.00 in cash** — a ~50% spread. Simultaneously, ZIMSTAT published **three separate inflation rates** for the same month (ZiG 2.9%, USD 3.1%, weighted 3.2%), because one number does not describe the country.

So "the price of bread" is not a number in Zimbabwe. It is a number plus a currency plus a rate basis plus a place plus a date. Every platform that collapses that into one column discards the most decision-relevant information a household has.

This one does not collapse it.

## Quick start

```bash
npm install
npm run db:migrate      # create the schema
npm run db:seed         # geography, categories, currency eras, sources
npm run ingest          # collect real data from live sources
npm run dev             # http://localhost:3000
```

No configuration needed: with an empty environment it uses a local SQLite file and the deterministic assistant. Production runs the same code against Turso — only the URL differs.

No API keys are required. The AI assistant runs on a deterministic engine when no language-model provider is configured, and answers the core questions with full grounding.

To deploy it, see **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**: Vercel for the site, Turso for the database and GitHub Actions for the collectors, all on free tiers, with the budget each one allows and how the site stays inside it. **[docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)** covers running it on a server of your own instead.

To create an administrator for moderation:

```bash
npx tsx scripts/create-admin.mts you@example.com 'a-long-password' admin
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js development, build, production |
| `npm run db:migrate` / `db:seed` | Schema and reference data |
| `npm run ingest -- [collector]` | Run collectors; omit the name for all |
| `npm test` | Unit and integration tests |
| `npm run test:e2e` | Playwright journeys, desktop and mobile |
| `npm run evals` | AI grounding, refusal and injection evaluations |
| `npm run typecheck` / `lint` | Static checks |

Collectors: `exchange-rates`, `zesa-tariff`, `zpc-prices`, `fuel-history`, `zimstat`, `zimstat-history`, `fx-archive`, `zpc-tables`.

## How it is built

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 15, React 19, TypeScript | SEO matters and most pages are read-heavy data views, so server rendering beats a SPA |
| Data | SQLite + Drizzle | Read-dominant, modest volume, updated by scheduled jobs. Zero-ops, and the Postgres path stays mechanical |
| Charts | Bespoke SVG and HTML on d3-scale | Off-the-shelf charts cannot express currency-era breaks, uncertainty bands or thin-data marks |
| Maps | Schematic SVG cartogram | No tile costs or API keys, readable at phone width, and honest about being a diagram |
| AI | Provider adapter + deterministic engine | No lock-in; works with zero keys |
| Auth | Session cookies + scrypt | Accounts exist only for moderation and saved work; browsing is never gated |

In production the site runs on Vercel against Turso. The collectors run in GitHub Actions, so a slow source can never block a page render. After each collection they compute the heavy views once and store them, so a page reads one row rather than scanning the price table. The same code also runs self-hosted, from one Docker image (`compose.yaml`), with the database as a local SQLite file.

## The rules the code enforces

1. **Every number carries its provenance** — source, method, observation date, currency, rate basis and confidence.
2. **Arithmetic is deterministic and inspectable** — every figure expands into the steps that produced it. The assistant calls the same functions the interface does.
3. **Uncertainty is shown, not hidden** — a gazetted tariff and a single community report never look alike on screen.
4. **Currency is explicit** — no conversion happens without naming its basis. A missing rate fails loudly rather than silently substituting another.
5. **We do not fabricate** — where data is missing, the interface says so and leaves the line out of the total, marking it incomplete.

The engine is verified against independent oracles where they exist: the stepped electricity calculation reproduces the tariff publisher's own totals table at all seven published consumption points, including the 6% rural electrification levy.

## Data and ethics

`robots.txt` is re-read before every collection run, not once at build time, so a publisher who adds a restriction tomorrow stops being collected tomorrow.

The clearest consequence is **rent**. It is usually the largest line in a household budget, and Zimbabwe's property portals either disallow crawling residential listings or block automated access outright. So rent is not collected. That leaves a real hole, and the interface shows the hole rather than filling it with something taken against a publisher's wishes.

Some sources are excluded by judgement rather than access: diaspora grocery services publish current, crawlable Zimbabwean prices, but those prices carry remittance and delivery margins and do not represent what a household here pays.

`/data/sources` lists every source, including the ones we refuse and why.

## Where the data is strong, and where it is not

**Strong:** electricity tariffs, fuel, fresh produce, statutory fees and licensing, exchange rates across every published basis, official inflation and poverty lines.

**Weak:** supermarket staples (thousands of historical observations, but all from before the April 2024 currency change, which cannot be carried forward), rent, public transport fares, and anything outside Harare.

Community contributions are the designed mechanism for closing those gaps, which is why the contribution pipeline is a first-class evidence system — validated, deduplicated, confidence-scored and moderated — rather than a comment box.

## Documentation

`docs/planning/` holds the research and design record: what was verified about each source, the data model, the methodology the calculations implement, the design language, the AI architecture and the technical decisions.

Start with `00-research-findings.md` — it records what was actually verified by live request, including the negative findings.

`docs/DEPLOYMENT.md` covers hosting end to end. `docs/TURSO_MIGRATION_PLAN.md` records why the data layer is shaped the way it is, with the measurements behind it.
