# Deploying ZiMINDEX

> **The site now runs on Render ([RENDER.md](RENDER.md)).** In September
> 2026 the Vercel Hobby team was paused after using three times its 4
> CPU-hours in two weeks, most likely crawlers walking the endless basket
> URLs (since blocked). Render's free plan has no CPU-hours meter, so
> heavy traffic slows the site instead of switching it off. The database
> (Turso) and the collectors (GitHub Actions) are unchanged. The Vercel
> notes below are kept for reference.

**Architecture:** the site on **Vercel** (Hobby, free), the database on
**Turso** (free), the collectors on **GitHub Actions**.

| Layer | Where | What it costs, and the limit that matters |
|---|---|---|
| The site | Vercel Hobby | Free. 1M function calls, 4 CPU-hours a month; pages are served from Vercel's CDN, which has edges in southern Africa |
| Database | Turso free | Free. **500 million rows read a month**, counted as rows *scanned*. Over it, every query fails until the 1st |
| Collectors | GitHub Actions | Free: 2,000 minutes a month for a private repository. This uses about 15 a day |

## Why Vercel, and not Render or Cloudflare

All three have a free tier. Only Vercel's can run this site properly.

- **Render (free):** one instance with 0.1 of a CPU and 512 MB of memory. It
  sleeps after 15 minutes, and waking takes about a minute. It has no disk,
  so it would still need Turso. Pinging keeps it awake, but a tenth of a CPU
  rendering these pages is slow for every visitor.
- **Cloudflare Workers (free):** 10 ms of CPU per request and a 3 MB limit on
  the compressed code. A Next.js app this size does not fit, and rendering
  a page takes longer than 10 ms. The paid plan lifts both limits.
- **Vercel (Hobby):** built for Next.js. Most pages are pre-built and served
  from its CDN without running any code, and the rest run on demand with
  no sleeping. It was never the cause of the outage.

Vercel's Hobby plan is for personal, non-commercial projects. If ZiMINDEX
starts earning money, Vercel's terms require the Pro plan.

## What took the site down, and what stops it happening again

In September 2026 Turso's free plan ran out of reads, and from then on it
refused every query. Vercel was fine; it had nothing to serve pages from.
Four things ate the quota. All four are fixed:

1. **A bug stored the exchange-rate history again on every run.** The
   unique index included a column that is empty for most rates, and SQLite
   treats empty values as all different. Four runs a day added about 5,400
   duplicate rows, and every cold Vercel instance read the whole table,
   every 30 seconds. Migration `0003` removes the duplicates and fixes the
   index.
2. **Heavy views were computed on Vercel, from Turso.** The shelf, the
   category medians and the price movers each scan most of the price
   table, and each cold instance did it again. They are now computed once
   per collection, in GitHub Actions, from a copy of the data
   (`scripts/build-snapshots.mts`). They are stored one row per view
   (`snapshots`), and pages read them through Vercel's shared cache.
3. **The health check scanned the whole price table twice per probe.** It
   now reads the pre-computed view. The AI and web-search probes run only
   with `?deep=1`.
4. **The assistant's product search read every observation** to learn which
   matches had a price. It now asks about the matches only.

For scale: the same page renders went from scanning hundreds of thousands
of rows to a handful. The estimate at today's data size is **30–40 million
rows read a month, against the 500 million quota**. It grows slowly with
the price table, mostly through the daily view build (one read of each
row).

## Setting it up

Vercel and Turso are already configured if the site has been running. What
this version adds is one shared secret, so each collection can refresh the
site immediately.

1. **Make up a secret:** any long random string (for example from
   https://www.random.org/strings/, or `openssl rand -hex 32`).
2. **Vercel → Project → Settings → Environment Variables:** add
   `REVALIDATE_SECRET` with that value, for Production. Keep
   `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` and `SITE_URL` as they are.
   Then redeploy (Deployments → ⋯ → Redeploy) so the site picks it up.
3. **GitHub → Settings → Secrets and variables → Actions:**
   - Secrets: `REVALIDATE_SECRET` (the same value). `TURSO_DATABASE_URL` and
     `TURSO_AUTH_TOKEN` should already be there.
   - Variables: `SITE_URL` = `https://www.zimindex.co.zw` (the default if
     unset), and `INGEST_USER_AGENT` if it is not already set.
4. **Run it once:** **Actions → Collect prices → Run workflow**, with the
   collectors box empty. It applies the migrations (the snapshots table, the
   exchange-rate clean-up), collects from every source, builds the views,
   and refreshes the site.

Without `REVALIDATE_SECRET` everything still works, but pages pick up new
data on their hourly timers instead of within minutes of a collection.

**Region.** In Vercel → Project → Settings → Functions, set the function
region to the one nearest your Turso database (`turso db show <name>` shows
its location), so each query is a short hop. Visitors are served from the
CDN edge nearest them either way.

## How it runs

- **Every push to `main`** deploys on Vercel. When the deploy is live,
  **Refresh after deploy** (`.github/workflows/after-deploy.yml`) rebuilds
  the data pages. If the database was down during the build, those pages
  were built as holding notices (`lib/build-safe.tsx`), so a database
  outage can no longer block a deploy.
- **Collect prices** (`.github/workflows/ingest.yml`):
  - exchange rates and the ZESA tariff, four times a day;
  - the shops and daily prices, every morning;
  - official statistics, fees and fares, every Monday.

  After a run that wrote prices it builds the views; after every run it
  refreshes the site.

  Run by hand, it has two extra switches. **Full catalogue** reads all of
  TM Pick n Pay rather than the daily third. **Re-read the shops** clears
  the online shops' stored prices first and then reads them all again,
  so that a change to how till names are read (`lib/ingest/till-names.ts`:
  "4s" is a pack of four, "6X1L" is six litres) applies to the whole
  shelf at once instead of leaving yesterday's reading beside today's.
  It costs the shops' price history, so use it only when there is none
  worth keeping, such as the day a database is moved. Collectors write in bulk (`lib/ingest/write.ts`),
  about eleven times fewer database calls than before, with identical
  results.
- **Pages:** the front page, `/ask`, `/data`, `/baskets`,
  `/cost-of-living`, `/calculators` and the sitemap are pre-built and
  served from Vercel's CDN. The browser prefetches them, so taps land
  instantly. The rest render on demand, from cached views, in tens of
  milliseconds. A failed rebuild keeps the last good page.

## Checking it

```bash
curl -s https://www.zimindex.co.zw/api/health
```

It answers `503` only if the database or its reference data is
unavailable. The error text says why, including Turso's own "reads are
blocked". `?deep=1` also probes the AI provider and web search. Point a
free uptime monitor (UptimeRobot, Better Stack) at the plain URL; each
probe costs a few dozen row reads.

Keep an eye on usage: **Turso → your database → Usage** (row reads), and
**GitHub → Settings → Billing → Actions minutes**. To see exactly what a
page reads, set `LOG_QUERIES=1` in Vercel for a moment: every statement
appears in the function logs.

## Environment variables

`.env.example` documents each one.

| Variable | Where | What it does |
|---|---|---|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Vercel + GitHub secrets | The database |
| `SITE_URL` | Vercel + GitHub variable | Canonical origin: links, Open Graph, sitemap, the refresh target |
| `REVALIDATE_SECRET` | Vercel + GitHub secret | Lets collections and deploys refresh pages at once |
| `INGEST_USER_AGENT` | GitHub variable | Identifies the collectors to source operators; use a real contact URL |
| `BRAVE_API_KEY` | Vercel (and GitHub, for fares) | Live web search for the assistant |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | Vercel | Paid model providers, better than the free default |
| `AI_FAST_PATH` | Vercel | `0` sends every question to the model, even ones the rules engine answers instantly |
| `DATA_CACHE_TTL_MS` | Vercel | Per-instance cache lifetime (default 60 s on a hosted database) |
| `LOG_QUERIES` | Vercel | `1` logs every database statement |
| `COLLECT_IN_ACTIONS` | GitHub variable | `false` stops the collector timetable (only for self-hosting) |

## If Turso blocks reads again

The site keeps serving every pre-built page as it last was. Pages that
need the database show an error page with a retry button. Deploys still
go through. The quota resets on the 1st. To unblock sooner, upgrade the
Turso plan for a month. Then run **Collect prices** by hand to catch up.

### Or move to a new database the same day

A locked database refuses queries, but it can usually still be pulled
whole as a replica, which is a different path. **Move to a new database**
(`.github/workflows/move-database.yml`) does that:

1. **Create the new database.** Turso → Create Database, in the region
   nearest your Vercel functions. Copy its URL (`libsql://…`), then
   Create Token, with read and write access and no expiry.
2. **GitHub → Settings → Secrets and variables → Actions:** add them as
   `NEW_TURSO_DATABASE_URL` and `NEW_TURSO_AUTH_TOKEN`. Leave the
   `TURSO_*` secrets alone; that is where it copies from.
3. **Actions → Move to a new database → Run workflow.** It copies every
   table into the new database (minutes) and builds the site's views. If
   the old database will not give up its data, it fills the new one from
   the sources instead (most of an hour): today's prices, rates and
   statistics, without the old history, which stays in the old database
   until it unlocks.
4. **Switch over**, as the run's summary lists: set `TURSO_DATABASE_URL`
   and `TURSO_AUTH_TOKEN` to the new values in Vercel, then Redeploy; set
   them in GitHub too; then delete the two `NEW_` secrets.

The old database is only ever read. Running it again is safe: rows
already copied are skipped.

## Running it somewhere else

The same code runs on any server with a disk, with the database as a local
file and no quotas at all. [SELF-HOSTING.md](SELF-HOSTING.md) covers that:
Docker, HTTPS, a collector scheduler, backups, and copying the Turso data
across.
