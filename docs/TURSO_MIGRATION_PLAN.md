# Migration plan — Vercel + Turso + GitHub Actions

**Goal:** make the app persistent and free, with the smallest safe change.
No REST API, no service split, no rewrite of `lib/calc/`.

**Target architecture**

| Layer | Host | Notes |
|---|---|---|
| Whole Next.js app | Vercel (Hobby) | Server components keep querying directly |
| Database | Turso (free) | libSQL — SQLite dialect preserved |
| Collectors | GitHub Actions cron | Replaces the compose `ingest` worker |

---

## 0. The headline finding

The app was written against a **local, zero-latency** database, and it shows.
Measured with `npx tsx scripts/bench-rows.mts` against the live 3.9 MB file:

| Page | Rows pulled | Statements (round trips) |
|---|---:|---:|
| `/` homepage | **70,068** | 22 |
| `/compare?mode=basis` | 5,670 | **540** |
| `/cities/harare-city` | 6,859 | **434** |
| `/build?step=result` | 1,134 | **108** |
| `/cost-of-living/food-produce` | 2,262 | 9 |

On a local file that is free — same process, no serialisation. Against Turso,
each statement is a network round trip. At a realistic 25 ms, `/compare`
alone is **13 seconds** before rendering.

Turso's free tier allows 500M row reads/month. The homepage as written costs
70k rows per view — about **7,100 homepage views per month** before the quota
is gone.

**Conclusion: the aggregation pushdown (§3) is not an optimisation, it is the
blocking prerequisite.** The async conversion (§1) is the easy half.

---

## 1. Files and call sites needing async changes

115 synchronous Drizzle calls (`.get()` / `.all()` / `.run()`) across 31
files. `drizzle-orm/libsql` is already bundled with the installed
`drizzle-orm`; its `transaction()` returns `Promise<T>`, so every call site
becomes awaited.

### 1a. Data layer — convert first (46 calls)

| File | Calls | Note |
|---|---:|---|
| `lib/db/index.ts` | — | Swap driver; drop the two pragmas (§4) |
| `lib/db/queries.ts` | 25 | Every exported function becomes `async` |
| `lib/contributions.ts` | 12 | Includes the submit/approve/reject writes |
| `lib/auth.ts` | 3 | `currentUser`, `requireRole` already async |
| `lib/currency/index.ts` | 1 | `tryConvert` — **cascades widely**, see below |
| `lib/ai/tools.ts` | 2 | `ToolDef.run` is typed sync; signature changes |
| `lib/ai/assistant.ts` | 1 | Already async |

### 1b. Calculation engine — signatures only, no logic change (13 calls)

These become `async` and gain `await` at their DB reads. **The arithmetic,
the step traces, the confidence scoring and the warnings are untouched** —
this is the constraint the migration must respect.

| File | Calls | Becomes async |
|---|---:|---|
| `lib/calc/prices.ts` | 5 | `getPrice`, `getSeries` |
| `lib/calc/household.ts` | 3 | `computeHouseholdCost`, `computeHouseholdAffordability` |
| `lib/calc/electricity.ts` | 3 | `loadElectricityTariff`, `computeElectricity` |
| `lib/calc/affordability.ts` | 2 | `loadPovertyLines` |

Cascade: `lib/calc/scenario.ts` (`simulate`, `applyDelta`) and
`lib/calc/vehicle.ts` (`computeVehicleFuel`) call the above, so they become
async without touching their own bodies.

### 1c. Pages and routes — mostly just `await` (22 calls)

Every page is already an async Server Component, so most changes are adding
`await` to an existing call. Exceptions worth flagging:

- `app/sitemap.ts` and `app/robots.ts` — Next.js supports async here, fine.
- `app/api/health/route.ts` — already async.
- `app/admin/*/page.tsx` — server actions (`approve`, `reject`,
  `toggleSource`) already async.
- `app/(site)/contribute/page.tsx` — the `submit` server action is async.

Files: `app/(site)/cities/[slug]/page.tsx` (3), `app/admin/quality/page.tsx`
(4), `app/admin/page.tsx` (3), `app/admin/sources/page.tsx` (3),
`app/api/health/route.ts` (3), `app/(site)/cities/page.tsx` (2),
`app/(site)/trends/page.tsx` (2), `app/admin/moderation/page.tsx` (2),
`app/sitemap.ts` (1), `app/admin/login/page.tsx` (1),
`app/(site)/contribute/page.tsx` (1).

### 1d. Scripts and collectors (34 calls)

`scripts/seed.ts` (13), `scripts/create-admin.mts` (3), `scripts/ingest.ts`
(2), `lib/ingest/fetcher.ts` (3), `lib/ingest/write.ts` (2),
`lib/ingest/items.ts` (2), and the four collectors (8 total).

### 1e. Tests

`tests/` currently import calc functions synchronously. 67 unit tests —
assertions unchanged, calls gain `await`.

---

## 2. Queries pulling large datasets unnecessarily

Ranked by measured cost.

### Critical — fix before any deploy

**`countForCategories()` — `lib/db/queries.ts`**
Pulls the entire `price_observations` table and counts in JavaScript. The
homepage calls it **seven times** (once per explore group, once for produce),
which is where 70k of the homepage's row reads come from. One `GROUP BY`
replaces all seven calls.

**`priceMovers()` — `lib/db/queries.ts:338`**
9,977 rows in 2 statements: all non-superseded observations plus all 1,422
items, to return **six**. Needs a windowed query, or a per-item pre-aggregate.

**`itemsInCategory()` — `lib/db/queries.ts:205`**
2,239 rows. The category filter is applied **in JavaScript**
(`ids.includes(r.categoryId)`) after fetching every current-era observation,
and the full `items` table is loaded to resolve names. Both belong in SQL.

**`itemsAtLocation()` — `lib/db/queries.ts`**
Same pattern; `locationIds` filtered in JS. (Added recently — my own, same
mistake.)

### High — round-trip bound, not row bound

**`getPrice()` — `lib/calc/prices.ts:54`**
Correctly scoped (filters by `itemId` in SQL, returns a handful of rows) but
issues **3 statements per call**: item lookup, category lookup, observations.
`computeHouseholdCost` calls it once per basket entry — the food basket has
18 — so `/build` costs 108 round trips. Fix by batching the basket lookup
into one query, or caching item/category metadata per request.

**`tryConvert()` — `lib/currency/index.ts`**
Calls `latestRates()` on every conversion; each call re-reads the
`exchange_rates` table. Called once per cost line and once per observation
during ingestion. Rates change a few times a day — this is the clearest
candidate for a per-request cache.

### Medium — full-table reads of small tables

`locations` (27 rows), `categories` (27), `items` (1,422) are loaded whole in
13 places to build id→name lookup `Map`s. Locations and categories are cheap
enough to keep and cache per request. **`items` at 1,422 rows is not** — it
should be joined or filtered to the ids actually needed.

Sites: `app/(site)/cities/page.tsx:21-22`, `app/(site)/trends/page.tsx:27-28`,
`app/admin/quality/page.tsx:30`, `app/admin/moderation/page.tsx:37-38`,
`app/sitemap.ts:51`, `lib/db/queries.ts:106,138,217,309,345,449`.

---

## 3. Aggregations to move into SQL

All of these are currently done in JavaScript over a fully-loaded table. The
schema already carries **19 indexes**, so most become index-backed.

| Aggregation | Where it is now | Move to |
|---|---|---|
| Count observations per category | `countForCategories` — JS filter + length | `GROUP BY category_id` with a `CASE WHEN` for the era boundary |
| Per-item median price | `itemsInCategory`, `itemsAtLocation` — sort in JS | `GROUP BY item_id` in SQL; median via ordered subquery, or `AVG` of the middle rows |
| Min / max / count / newest per item | same | `MIN()`, `MAX()`, `COUNT()`, `MAX(observed_at)` |
| Distinct retailer count per item | `new Set(...).size` in JS | `COUNT(DISTINCT retailer_id)` |
| Period-over-period movers | `priceMovers` — group and compare in JS | Window function over `(item_id, period)`, or two grouped queries joined |
| Observation count per location | `cities/page.tsx` — JS `Map` accumulation | `GROUP BY location_id` |
| Category id → name resolution | `new Map(all items)` | `INNER JOIN items` — **the codebase currently has zero joins** |

**Important constraint:** the median, the era-boundary rule and the
confidence threshold are *product logic*, not incidental. Moving them into
SQL must preserve exact behaviour — same tie-breaking on even counts, same
`>= REDENOMINATION.date`, same `confidence >= 0.15`, same ZWL exclusion. The
existing unit tests cover these and must pass unchanged.

---

## 4. SQLite features Turso/libSQL does not support

Verified against the codebase; **the remote-behaviour items still need
confirming against a real Turso instance during Phase 1** — Turso's public
docs assert SQLite backwards compatibility but do not enumerate remote PRAGMA
behaviour.

| Feature used | File | Status | Action |
|---|---|---|---|
| `pragma('journal_mode = WAL')` | `lib/db/index.ts:11` | **Not applicable** — journal mode is a local-file concern; the remote server manages durability | Remove |
| `pragma('foreign_keys = ON')` | `lib/db/index.ts:12` | Not settable per-connection remotely. **Moot here:** the schema declares **zero** `references()` — FK integrity is by convention already | Remove; consider adding real FKs later as a separate change |
| `db.transaction(cb)` sync callback | `scripts/seed.ts:5`, `lib/ingest/collectors/zpc-tariffs.ts:76` | libSQL's `transaction()` returns `Promise<T>`; interactive transactions need the WebSocket protocol, not plain HTTP | `await db.transaction(async (tx) => …)` and use a `libsql://` URL. For pure batches, prefer `db.batch()` — one round trip |
| `sqlite` raw export | `lib/db/index.ts:14` | No native handle exists remotely | Remove the export; nothing outside `lib/db` uses it except `scripts/bench-rows.mts` |
| `.backup()` | `docs/DEPLOYMENT.md` only | Native-only | Replace with Turso's own point-in-time restore (1 day on free) plus a periodic `turso db dump` |
| `AUTOINCREMENT` | migration `0000_*.sql`, 11× | **Supported** | None |
| Drizzle migrator | `scripts/migrate.mts` | Supported via `drizzle-orm/libsql/migrator` | Swap the import |

No `ATTACH`, no user-defined functions, no custom collations, no
`WITHOUT ROWID`, no generated columns, no partial indexes, no `STRICT`
tables. The DDL is plain and portable.

---

## 5. Can the collectors run from GitHub Actions?

**Yes, safely.** Nothing in the ingestion path is environment-bound.

**What they need, and have:**
- Plain `fetch` — no browser, no Playwright, no Puppeteer (verified).
- PDF parsing via `unpdf`, pure Node.
- Outbound HTTPS and DB writes only.

**Budget.** The repo is **private**, so the free allowance is 2,000 Actions
minutes/month. Four runs a day at ~2–3 minutes is roughly **360 min/month** —
comfortably inside it. (Public repos get unlimited minutes.)

**Three things to handle:**

1. **The fetch cache is ephemeral.** `INGEST_CACHE_DIR` (`./.cache/ingest`)
   holds fetched documents so unchanged sources are not re-downloaded. A
   fresh runner starts empty, so every run re-fetches. Fix with
   `actions/cache` keyed on the collector name — this is a courtesy to the
   source operators, not just a speed concern.

2. **Write round trips.** `writeObservation` does a **SELECT (dedupe check)
   then an INSERT per observation** — 2 round trips per row, plus a
   `tryConvert` rate lookup. A 60-item produce run is ~200 round trips.
   Acceptable for a background job (seconds), but `db.batch()` would make it
   one. Not a blocker; do it opportunistically.

3. **Secrets and concurrency.** `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`
   as repository secrets. Set `concurrency: { group: ingest }` so two
   scheduled runs can never overlap and race the dedupe check.

**Also moves to Actions:** `scripts/migrate.mts` on deploy. Vercel's build step
should *not* run migrations — builds run per-preview and would race.

---

## Execution order

Each phase ends green; nothing is half-migrated across a commit.

**Phase 1 — prove the driver (no app changes)**
Create the Turso DB, add the `lib/db/index.ts` driver behind the existing
export, and confirm the two pragmas and both transactions behave. Verify the
remote-behaviour rows in §4. Note that `data/*.db` is gitignored, so a fresh
remote database is populated by running the collectors, not by copying a
snapshot.

**Phase 2 — aggregation pushdown, still on local SQLite**
Fix §2 and §3 with `better-sqlite3` still in place, so the 67 unit tests and
84 Playwright journeys stay the arbiter. Re-run `scripts/bench-rows.mts`
after each change.
**Target: homepage under 200 rows, no page over 20 round trips.**

**Phase 3 — async conversion**
Mechanical, compiler-guided: convert `lib/db` → `lib/calc` → pages →
scripts. TypeScript surfaces every missing `await`.

**Phase 4 — cut over**
Swap the driver, run the full suite against Turso, deploy to Vercel, move
collectors to Actions, retire `compose.yaml`'s `ingest` service.

**Rollback:** phases 2 and 3 are independently valuable and stay on
better-sqlite3. Only Phase 4 is a point of no return, and it is a one-line
driver swap plus env vars.
