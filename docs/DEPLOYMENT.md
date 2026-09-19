# Deploying Life in Zim

**Architecture:** the whole Next.js app on Vercel, data in Turso, collectors
in GitHub Actions. Everything in it has a free tier, and none of the free
tiers expire.

| Layer | Where | Free tier |
|---|---|---|
| Whole Next.js app | Vercel Hobby | No spin-down, no cold start |
| Database | Turso | 5 GB, 500M row reads/month (we use ~4 MB) |
| Collectors | GitHub Actions | 2,000 min/month private; this uses ~360 |

There is no separate backend. Server Components query the database directly,
server actions handle writes, and `lib/calc/` is imported by the UI, the API
route and the AI tool layer alike — one implementation of every number.

---

## Step 1 — Create the Turso database

Install the CLI and sign in (GitHub account, no card):

```bash
curl -sSfL https://tur.so/install.sh | bash
turso auth signup
```

Create the database. It starts empty — step 3 fills it from the sources:

```bash
turso db create life-in-zim
```

Then get the two values you will need:

```bash
turso db show life-in-zim --url        # → libsql://life-in-zim-you.turso.io
turso db tokens create life-in-zim     # → a long eyJ… token
```

Keep both. They are `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.

---

## Step 2 — Deploy to Vercel

Import the repository at **vercel.com/new**. Next.js is detected
automatically — no build settings to change.

Before the first deploy, add the environment variables under
**Project → Settings → Environment Variables**. Set each for
*Production*, *Preview* and *Development*:

| Variable | Value |
|---|---|
| `TURSO_DATABASE_URL` | `libsql://life-in-zim-you.turso.io` |
| `TURSO_AUTH_TOKEN` | the token from step 1 |
| `SITE_URL` | `https://your-domain.com` (no trailing slash) |

That is everything required. Deploy.

If `TURSO_DATABASE_URL` is missing the app **refuses to start** rather than
falling back to a local file — Vercel's filesystem is read-only and
ephemeral, so a file database would silently discard every contribution and
every collected price.

### Optional: the AI assistant

`/ask` works without any key, on the deterministic engine. To let a model
phrase the answers, add `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`. The model
never produces a number — every figure is checked against a tool result, and
a mismatch falls back to the deterministic engine.

### Optional: a custom domain

**Project → Settings → Domains**. After it resolves, update `SITE_URL` to
match and redeploy, or `sitemap.xml` and the Open Graph tags will keep
advertising the old host.

---

## Step 3 — Fill the database and turn on the collectors

The database is empty until this runs, and the site returns 500 until it has
a schema. The workflows are already in the repository.

In the repository on GitHub: **Settings → Secrets and variables → Actions**

**Secrets** tab → *New repository secret*, four times:

| Secret | Value |
|---|---|
| `TURSO_DATABASE_URL` | same as Vercel |
| `TURSO_AUTH_TOKEN` | same as Vercel |
| `ADMIN_EMAIL` | your email |
| `ADMIN_PASSWORD` | at least 10 characters |

**Variables** tab → *New repository variable*:

| Variable | Value |
|---|---|
| `INGEST_USER_AGENT` | `LifeInZimBot/1.0 (+https://your-domain.com/about)` |

Put a real, reachable URL in that user agent. It is how a source operator
identifies and contacts you, and the whole robots.txt posture rests on it.

Then **Actions → Set up the database → Run workflow**. It applies the
migrations, seeds the reference data, runs every collector and creates the
administrator, then prints what the database ended up holding.

Expect several minutes: it is fetching from ZIMSTAT, ZETDC, ZERA and the
rest, and the fetcher holds itself to one request per second per host.

The repository carries no dataset — `data/*.db` is gitignored — so a fresh
database is filled from the sources themselves rather than from a snapshot
of someone's laptop. Slower, and correct: every row arrives with its own
provenance, fetch record and confidence score.

After this, **Collect prices** runs on its own: fast-moving sources every six
hours, ZIMSTAT and fuel history daily.

## Step 4 — Check the administrator

Step 3 creates it from the `ADMIN_EMAIL` and `ADMIN_PASSWORD` secrets. Sign in
at `https://your-domain.com/admin/login`.

If you skipped those secrets, add them and re-run the workflow with
*Run every collector* unticked — it will create the account and nothing else.
Roles are `admin` (can deactivate sources) and `moderator` (queue only).

## Environment variables in full

Local development needs none of these — an empty environment uses
`./data/life-in-zim.db` and the deterministic assistant.

### Required in production

| Variable | Where to set it | What it does |
|---|---|---|
| `TURSO_DATABASE_URL` | Vercel + GitHub Actions secrets | The database. Without it the app will not start on Vercel. |
| `TURSO_AUTH_TOKEN` | Vercel + GitHub Actions secrets | Authenticates to it. |
| `SITE_URL` | Vercel | Canonical URLs, Open Graph, `sitemap.xml`, `robots.txt`. |

### Optional

| Variable | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | unset | Enables the Anthropic provider on `/ask`. |
| `ANTHROPIC_MODEL` | `claude-sonnet-5` | Model id. |
| `OPENAI_API_KEY` | unset | Enables the OpenAI provider. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model id. |
| `OPENAI_BASE_URL` | unset | Any OpenAI-compatible endpoint. |
| `AI_PROVIDER_ORDER` | `anthropic,openai,deterministic` | Tried in order; deterministic is always the final fallback, so a vendor outage degrades phrasing and nothing else. |
| `AI_RATE_LIMIT_ANON` | `10` | `/api/ask` requests per IP per hour. |
| `AI_DAILY_CEILING` | `2000` | Ceiling across all callers per day. |
| `INGEST_USER_AGENT` | a placeholder | **Set this** as a GitHub Actions *variable*. Identifies your collector to source operators. |
| `INGEST_CACHE_DIR` | `./.cache/ingest` | Cached source documents, so unchanged files are not re-downloaded. |
| `DATABASE_PATH` | `./data/life-in-zim.db` | Local fallback only; ignored when `TURSO_DATABASE_URL` is set. |

There is no `SESSION_SECRET`. Admin sessions are 32 random bytes stored
server-side and referenced by an httpOnly cookie, so there is no signing key
to configure or rotate.

---

## Verifying it worked

```bash
curl -s https://your-domain.com/api/health | jq
```

Health reports whether the *data* is current, not merely whether the process
is alive — stale collection is the real failure mode for a platform whose
claim is that its figures are dated and current. Point an uptime monitor at
it.

Check the other two in the UI: the header rate ticker shows today's
official → cash spread, and `/data/sources` lists a recent fetch per source.

---

## Keeping it healthy

**Backups.** Turso keeps one day of point-in-time restore on the free tier.
For anything longer, dump on a schedule:

```bash
turso db shell life-in-zim .dump > life-in-zim-$(date +%F).sql
```

**Quota.** Free Turso allows 500M row reads a month. The homepage costs about
220 rows per render, so the practical ceiling is in the millions of page
views. `npx tsx scripts/bench-rows.mts` prints the per-page cost if a change
makes you want to check.

**Deploys.** Vercel deploys on every push to the default branch. Migrations
are **not** run at build time — preview builds would race each other. They
run in the collector workflow, and you can run them by hand:

```bash
TURSO_DATABASE_URL=… TURSO_AUTH_TOKEN=… npx tsx scripts/migrate.mts
```

---

## Running it somewhere else

The app is a normal Next.js server plus a libSQL URL, so anything that runs
Node will host it: Cloudflare Workers via OpenNext, Render, Fly, a VPS.
Only two things matter — set the three required variables, and run the
collectors somewhere on a schedule.

For a fully self-hosted deployment with no external services, `compose.yaml`
still runs the app and a collector loop against a local file on a Docker
volume:

```bash
docker compose --profile self-hosted up -d --build
```

That path needs a persistent disk and does not use Turso at all.
