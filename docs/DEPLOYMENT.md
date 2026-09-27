# Deploying ZiMINDEX

**Architecture:** one server running three containers from `compose.yaml`,
with the database as a SQLite file on the server's own disk.

| Container | What it does |
|---|---|
| `app` | The Next.js site (`next start`) |
| `scheduler` | Collectors on a timetable, a page refresh after each run, nightly backups (`scripts/scheduler.mts`) |
| `caddy` | HTTPS on ports 80/443, certificates from Let's Encrypt, `www` as the canonical host |

The recommended host is **Oracle Cloud Always Free** in Johannesburg: an ARM
machine with 2 CPUs and 12 GB of RAM, free with no time limit, close to
Zimbabwe, always on, and with nothing metered per row or per request.
**[MIGRATION.md](MIGRATION.md) is the step-by-step guide**, from creating the
account to pointing the domain at it. Anything else that runs Docker works
the same way.

There is no separate backend. Server Components query the database
directly, server actions handle writes, and `lib/calc/` is imported by the
UI, the API route and the AI tool layer alike: one implementation of every
number.

## How a deploy works

`.github/workflows/deploy.yml` runs on every push to `main`. It copies the
code to `/opt/zimindex/app` on the server over SSH and runs
`docker compose up -d --build` there. On a new server, its first run also
installs Docker and opens the firewall (`deploy/setup-server.sh`).

On start:

1. `app` applies any new migrations, then serves.
2. `scheduler` applies migrations and the seed, creates the administrator
   from `ADMIN_EMAIL`/`ADMIN_PASSWORD`, collects from every source if the
   database is empty, then calls `/api/revalidate` and loads every page in
   the sitemap once. The pages in the image were built against an empty
   database (the real one only exists at run time), so this rebuilds them
   from real data before readers arrive.

After that the scheduler runs the collectors on the timetable
`.github/workflows/ingest.yml` used, and repeats the refresh after each run.

## Why the pages are fast

- **Pre-built pages.** `/`, `/ask`, `/data`, `/statistics`, `/cost-of-living`,
  `/calculators`, `/about` and the sitemap are built once and served from
  cache. The browser prefetches them, so a tap lands instantly. A failed
  rebuild leaves the last good page in place.
- **The database is local.** A query is a function call, not a network
  round trip.
- **Computed views are cached until the data changes**
  (`lib/db/reference.ts`). The shelf, each category's medians and the price
  movers are computed once per collection, not once per visitor.
  `/api/revalidate` empties the cache; past its TTL an entry is served once
  more while it reloads in the background.
- **Aggregation runs in SQLite.** Per-item medians and monthly movers use
  window functions over a covering index, instead of copying every
  observation into JavaScript.

## Environment variables

Everything goes in `.env` beside `compose.yaml` (or in the `SERVER_ENV`
secret, which the deploy writes there). `.env.example` documents each one.

| Variable | Needed | What it does |
|---|---|---|
| `DOMAIN` | yes | The bare domain; Caddy serves it and `www.` with HTTPS |
| `SITE_URL` | yes | Canonical origin for links, Open Graph, sitemap and robots.txt |
| `REVALIDATE_SECRET` | yes | Lets the scheduler refresh pages the moment new data lands |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | recommended | The administrator the scheduler keeps in place |
| `INGEST_USER_AGENT` | recommended | Identifies the collectors to source operators; use a real contact URL |
| `BRAVE_API_KEY` | optional | Live web search for the assistant |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | optional | Paid model providers, better than the free default |
| `AI_FAST_PATH` | optional | `0` sends every question to the model, even ones the rules engine answers instantly |
| `DATA_CACHE_TTL_MS` | optional | Backstop lifetime of computed views (default 10 minutes) |
| `BACKUP_KEEP` | optional | Nightly backups to keep (default 14) |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | **leave empty** | Set, the site uses Turso instead of its own disk |

## Verifying it

```bash
curl -s https://www.zimindex.co.zw/api/health
```

Health reports whether the *data* is current, not merely whether the process
is up: stale collection is the real failure mode for a platform whose claim
is that its figures are dated and current. It answers 503 only when the
database or its reference data is unavailable. Add `?deep=1` to also probe
the AI provider and web search. `?live=1` is the cheap liveness check the
containers use. Point an uptime monitor at the plain URL.

## Keeping it healthy

- **Backups:** nightly at 02:30 UTC into `/data/backups`, newest 14 kept.
  `docker compose exec scheduler node --import tsx scripts/scheduler.mts --once backup`
  takes one now. MIGRATION.md covers downloading and restoring.
- **Logs:** `docker compose logs -f app` / `scheduler` / `caddy`.
- **Migrations** run automatically on every start. `npm run db:generate`
  creates one from a schema change.
- **Updates:** push to `main`. The server's OS applies security updates
  itself.

---

## Alternative: Vercel + Turso

This is how the site ran until September 2026, and the code still supports
it: set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, and the same code talks
to Turso instead of a file. Know what took it down first. Turso's free plan
allows 500 million *row reads* a month, counted as rows **scanned**, not
returned. When they run out, every query fails with `BLOCKED` until the 1st
of the next month, and the site shows only "Application error". The price
table grows by thousands of rows a day. The queries are far leaner now,
but the quota is a ceiling a growing dataset will eventually meet again.

If you do use it:

1. Create the database (`turso db create`), and put the URL and a token in
   Vercel's environment variables and in the repository's Actions secrets.
2. Run **Actions → Set up the database** once, to migrate, seed and collect.
3. Set the repository variable `COLLECT_IN_ACTIONS=true`, so
   **Collect prices** runs on its timetable. On a self-hosted server it is
   off, because the scheduler does that job.
4. Set the `SITE_URL` variable and the `REVALIDATE_SECRET` secret in the
   repository, and `REVALIDATE_SECRET` in Vercel, so each collection
   refreshes the site.

`scripts/export-turso.mts` copies a Turso database into a local file.
`scripts/import-to-remote.mts` goes the other way.
