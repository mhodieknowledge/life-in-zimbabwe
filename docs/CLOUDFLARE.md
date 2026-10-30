# Running the site on Cloudflare Workers (free plan)

The site runs as one Cloudflare Worker. The database stays on Turso and the
collectors stay on GitHub Actions; Cloudflare only serves the website.

## Why Cloudflare, and what keeps it on the free plan

Render's free plan meters bandwidth (5 GB a month) and suspended the site
when it ran out. Cloudflare does not charge for bandwidth. What the free
Workers plan does limit, and how the site stays inside it:

| Limit (free plan) | How the site stays inside it |
| --- | --- |
| 100,000 Worker requests a day | Product photos, scripts, styles and research files are static assets, served by Cloudflare without running the Worker and not counted. |
| 10 ms CPU per request | Pages are cached (below), so most requests return a stored page instead of rendering one. |
| 3 MiB Worker, compressed | The Worker is about 1.7 MiB. |
| D1: 100,000 row writes, 5 M row reads a day | Pages and data are cached in D1 with the Cache API in front, and cache timers are six hours; the collectors refresh pages when data actually changes. |

**Page cache.** Pages and data are stored in D1
(`lib/cloudflare/d1-incremental-cache.ts`). KV allows only 1,000 writes a
day, and R2 needs a card on file even for its free tier. Pages rendered
during the build are served from the Worker's private static assets until
they are first refreshed.

**Pages that render on every request** (`/products`, `/trends`, `/plan`,
`/cost-of-living/…`, the calculators) take filters in the URL, so they
cannot be stored. Their data is cached, but the render itself costs CPU. Watch
**Workers → zimindex → Metrics → CPU time**. If requests start failing with
error 1102 (CPU limit), Workers Paid ($5 a month: 30 s CPU, 10 M
requests) removes the limit without any code change.

## One-time setup

1. **Put the domain on Cloudflare.** Dashboard → Add a domain →
   `zimindex.co.zw`, Free plan, then change the nameservers at the `.co.zw`
   registrar to the two Cloudflare gives you. Wait until the domain shows
   *Active*. Delete any old `www`, apex or `research` DNS records that point
   at Render; the Worker adds its own.
2. **Create an API token.** My Profile → API Tokens → Create Token →
   *Edit Cloudflare Workers* template, then add **Account → D1 → Edit**.
   Note your **Account ID** (on the account home page).
3. **First deploy** (from a machine with the repository):

   ```sh
   npm ci
   export CLOUDFLARE_API_TOKEN=…  CLOUDFLARE_ACCOUNT_ID=…
   npm run cf:deploy
   ```

   Wrangler creates the Worker and the `zimindex-cache` D1 database, and
   attaches `www.zimindex.co.zw`, `zimindex.co.zw` (which redirects to
   www) and `research.zimindex.co.zw`.
4. **Upload the secrets** — once; Cloudflare keeps them across deploys:

   ```sh
   set -a; . ./my-secrets.env; set +a   # a KEY=value file, never committed
   npm run cf:secrets
   ```

   It sends whichever of these are set: `TURSO_DATABASE_URL`,
   `TURSO_AUTH_TOKEN`, `REVALIDATE_SECRET`, `OPENAI_API_KEY`,
   `BRAVE_API_KEY`, `ANTHROPIC_API_KEY`, `GREY_API_URL`. The non-secret
   settings (`SITE_URL`, `OPENAI_BASE_URL`, `OPENAI_MODEL`,
   `IMAGES_UNOPTIMIZED`, `NEXT_TELEMETRY_DISABLED`) are in `wrangler.jsonc`.
   You can also add secrets by hand: Workers → zimindex → Settings →
   Variables and Secrets.
5. **Refresh the pages** so they are rebuilt from the database:

   ```sh
   SITE_URL=https://www.zimindex.co.zw REVALIDATE_SECRET=… bash scripts/refresh-site.sh
   ```

6. **Deploy on every push** (optional): in GitHub, Settings → Secrets and
   variables → Actions, add the variable `CLOUDFLARE_ACCOUNT_ID` and the
   secrets `CLOUDFLARE_API_TOKEN`, `REVALIDATE_SECRET` and, for real data in
   pre-rendered pages, `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
   `.github/workflows/cloudflare.yml` then deploys each push to `main`.

The collectors (`.github/workflows/ingest.yml`) need no change: they
already call `SITE_URL/api/revalidate` with `REVALIDATE_SECRET`.

7. **Retire Render.** Once `https://www.zimindex.co.zw/api/health` answers
   from Cloudflare, delete the Render service so it does not redeploy if
   the workspace is reactivated.

## Trying it locally

```sh
npm run cf:build
npx wrangler d1 execute zimindex-cache --local --command "CREATE TABLE IF NOT EXISTS revalidations (tag TEXT NOT NULL, revalidatedAt INTEGER NOT NULL, stale INTEGER, expire INTEGER DEFAULT NULL, UNIQUE(tag) ON CONFLICT REPLACE);"
npx wrangler dev        # secrets from .dev.vars (ignored by git)
```

`npm run dev` and `npm run build` are unchanged and still work with a local
SQLite file.
