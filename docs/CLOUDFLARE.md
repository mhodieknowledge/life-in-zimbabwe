# Running the site on Cloudflare Workers (free plan)

The site runs as one Cloudflare Worker. The database stays on Turso and the
collectors stay on GitHub Actions; Cloudflare only serves the website.

## Why Cloudflare, and what keeps it on the free plan

Render's free plan meters bandwidth (5 GB a month) and suspended the site
when it ran out. Cloudflare does not charge for bandwidth. What the free
Workers plan does limit, and how the site stays inside it:

| Limit (free plan) | How the site stays inside it |
| --- | --- |
| 100,000 Worker requests a day | Product photos, scripts, styles and research files are static assets, served by Cloudflare without running the Worker and not counted. Links prefetch on hover or touch, not on sight. Crawlers are kept off basket and plan URLs (below). |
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

## Crawlers, and the daily request limit

In its first fortnight on Workers the site hit the 100,000-request limit
every day with almost no readers, and showed Cloudflare's "temporarily
rate limited" page (error 1027) until midnight UTC. The cause was
a scraper. Cloudflare's logs for 11 November 2026: 1.37 million requests
to `/products` in a day, 99% of the Worker's requests for
`/products?foodItems=<seven random products>`, from residential and
seedbox proxies all over the world, with a Chrome user agent and a
forged referrer (`https://www.zimindex.co.zw`, no path, which no browser
sends). 83% of them failed on the free plan's CPU limit, and once the
day's allowance was gone the scraper carried on into Cloudflare's 429s. A basket and a plan live in the query string, and every product
tile linked to "this page with one more item" and every remove button to
"this page with one fewer", so the site offered an endless number of
URLs. Crawlers that ignore robots.txt walked them, rendering a page and
writing a budget into the D1 cache for each: the cache filled with
thousands of baskets of the first products on the shelf, in alphabetical
order. On top of that, every link prefetched its page as soon as it
scrolled into view, so one reader on the home page cost dozens of
requests.

What the code does now:

- **No endless links.** Add and remove are small GET forms
  (`components/ui/GoButton.tsx`). They look and behave the same, also
  without JavaScript, but crawlers do not submit forms.
- **Crawlers refused early.** `middleware.ts` (`lib/crawl-guard.ts`)
  answers a robot's request for a basket, plan or search URL with a
  short 403, without rendering or touching Turso or D1. A robot is a
  crawler's user agent, or a forged referrer like the scraper's. People
  and link previews (WhatsApp, Facebook, Telegram…) are never refused.
- **Prefetch on intent.** `components/ui/Link.tsx` prefetches when the
  pointer reaches a link or a finger lands on it, not when it is drawn.
- **robots.txt** disallows every reader-specific URL and asks for ten
  seconds between requests (honoured by Bing, Yandex and others).

A refused request still runs the Worker and still counts. Only Cloudflare's
own security rules act before the Worker. They are built on what any
scraper has to get right, not on one scraper's habits:

| Layer | Where | What it stops |
| --- | --- | --- |
| **Impossible requests** | WAF custom rule, Block | Headers no browser sends (a referrer with no path; a typed-in navigation, `sec-fetch-site: none`, that carries a referrer), scanners' probes (`/wp-`, `.php`, `/.env`, `/.git`), query strings over 8,000 characters, and two proxy networks (AS214483, AS62610) |
| **Not really a browser** | WAF custom rule, Managed Challenge | Anything whose user agent claims Chrome, Firefox or Safari but that sends no `Sec-Fetch-*` headers or speaks HTTP/1.x. Every browser of the last several years sends them over HTTP/2 or 3; HTTP libraries and most scraping tools do not. Verified search engines and link previews are exempt |
| **Reader URLs** | WAF custom rule, Managed Challenge | Baskets, searches and plans in the query string |
| **Filtered pages** | WAF custom rule, Managed Challenge | `/products` and `/trends` with a query string, except verified search engines |
| **Rate limit** | WAF rate limiting rule, Block 10 s | More than 30 page requests in 10 s from one IP (static files excluded) |
| **Bot Fight Mode** | Security → Settings → Bot traffic (Security → Bots on the older dashboard) | Cloudflare's own detection of automated clients across the whole site, from signals no rule can see (TLS fingerprints, behaviour across sites) |
| **Middleware** | `middleware.ts` in the Worker | What the edge misses: crawlers and forged referrers on reader URLs (403), probes (404), oversized baskets and queries (414), all before a page renders |

A Managed Challenge is passed by a person without noticing, usually
without a click, and is not repeated for 30 minutes (Security → Settings
→ Challenge passage to lengthen it). A crawler or script never reaches
the Worker, so it costs nothing against the daily allowance.

**The site's own automation does not go through the site.** The
collectors refresh pages by writing the revalidation into D1 through
Cloudflare's API (`scripts/refresh-site.sh`, with `CLOUDFLARE_API_TOKEN`
and `CLOUDFLARE_ACCOUNT_ID` in GitHub), which is why Bot Fight Mode can
be on: it would challenge a script calling `/api/revalidate`.
`/api/health` and `/api/live` stay reachable for monitors.

Optional: **Block AI bots** (same settings page) stops AI training
crawlers on the whole site; leave it off if you want the site used in AI
answers.

To see where requests come from: **Workers → zimindex → Observability**
(one request in ten is logged, with its URL and user agent) or the zone's
**Analytics → Traffic**.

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
