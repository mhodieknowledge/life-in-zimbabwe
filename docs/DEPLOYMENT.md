# Deploying Life in Zim

## The one constraint that decides everything

The entire dataset is a **single SQLite file** read through `better-sqlite3`,
a native Node addon, and every page is `force-dynamic` because prices and
rates change under them.

That means:

- **It needs a persistent, writable disk.** Not object storage, not a
  temp directory — a real volume that survives a restart.
- **It needs a long-running Node process.** Not an edge runtime, not a
  serverless function.
- **It runs as one instance.** SQLite tolerates many readers but one
  writer; two app containers on separate volumes would silently diverge.

So **Vercel, Netlify, and Cloudflare Pages will not work** without
re-platforming the database. What does work: any Docker host, a VPS,
Fly.io with a volume, Railway or Render with a persistent disk, or a
Raspberry Pi in an office. The app is small — it runs comfortably in
512 MB of RAM.

---

## Option A — Docker Compose (recommended)

This is the shortest path to a running, self-maintaining deployment. The
compose file defines two services: `app` serves the site, and `ingest`
runs the collectors on a loop so a slow source can never block a page
render. They share one named volume.

```bash
git clone <your-repo> life-in-zim
cd life-in-zim

cp .env.example .env
# Edit .env — the only line that matters for a real deployment is SITE_URL.

docker compose up -d --build
```

The `app` service runs migrations and the seed on every boot (both are
idempotent) before starting the server, so a fresh volume comes up
working. The first collector pass starts immediately in the `ingest`
service; the site is usable before it finishes, showing "No data" chips
where prices have not landed yet.

Create an administrator for the moderation queue:

```bash
docker compose exec app npx tsx scripts/create-admin.ts you@example.com 'a-long-password' admin
```

Check it is healthy — this reports whether the *data* is current, not
just whether the process is up:

```bash
curl -s localhost:3000/api/health | jq
```

Then put a reverse proxy in front of it (Caddy is two lines):

```caddy
lifeinzim.co.zw {
    reverse_proxy localhost:3000
}
```

Caddy obtains and renews the TLS certificate automatically. With nginx,
proxy to `http://127.0.0.1:3000` and use certbot.

---

## Option B — a plain VPS, no Docker

Requires Node 22+ and a C toolchain (`better-sqlite3` compiles a native
addon).

```bash
sudo apt install -y build-essential python3

git clone <your-repo> /srv/life-in-zim
cd /srv/life-in-zim
npm ci

cp .env.example .env     # set SITE_URL and DATABASE_PATH

npm run db:migrate       # create the schema
npm run db:seed          # geography, categories, currency eras, sources
npm run ingest           # first collection pass — takes a few minutes
npm run build
npm run start            # listens on :3000
```

Run it under systemd so it survives a reboot:

```ini
# /etc/systemd/system/life-in-zim.service
[Unit]
Description=Life in Zim
After=network.target

[Service]
Type=simple
User=lifeinzim
WorkingDirectory=/srv/life-in-zim
EnvironmentFile=/srv/life-in-zim/.env
Environment=NODE_ENV=production
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Collectors belong in cron, never in the web process:

```cron
# Fast-moving: rates, market prices, the tariff. Every six hours.
0 */6 * * * cd /srv/life-in-zim && npm run ingest -- exchange-rates zpc-prices zesa-tariff >> /var/log/lifeinzim-ingest.log 2>&1

# Slow-moving: official statistics, fuel history. Daily.
30 4 * * * cd /srv/life-in-zim && npm run ingest -- zimstat fuel-history >> /var/log/lifeinzim-ingest.log 2>&1
```

---

## Option C — Fly.io

Fly suits this well because a volume attaches directly to the machine.

```bash
fly launch --no-deploy            # it will detect the Dockerfile
fly volumes create lifeinzim_data --size 1 --region jnb
```

In `fly.toml`:

```toml
[mounts]
  source = "lifeinzim_data"
  destination = "/data"

[env]
  DATABASE_PATH = "/data/life-in-zim.db"
  SITE_URL = "https://your-app.fly.dev"

[http_service]
  internal_port = 3000
  auto_stop_machines = false      # SQLite needs the machine alive
  min_machines_running = 1        # and exactly one writer
```

```bash
fly secrets set ANTHROPIC_API_KEY=sk-ant-...   # optional
fly deploy
fly ssh console -C "npx tsx scripts/create-admin.ts you@example.com 'a-long-password' admin"
```

Set `auto_stop_machines = false`. A stopped machine means a stale
dataset, and scaling past one machine means two divergent databases.

---

## Environment variables

**Nothing is required to boot.** Every variable has a working default.
`SITE_URL` is the only one a real deployment must set.

### Core

| Variable | Default | What it does |
|---|---|---|
| `SITE_URL` | `https://lifeinzim.co.zw` | Public origin, no trailing slash. Canonical URLs, Open Graph tags, `sitemap.xml`, `robots.txt`. **Set this** or those files advertise the wrong host. |
| `DATABASE_PATH` | `./data/life-in-zim.db` | The SQLite file. Point it at your persistent volume. |
| `PORT` | `3000` | Read by Next.js itself. |
| `NODE_ENV` | — | Set to `production` by the Dockerfile, and by `next start` itself. It also decides whether the admin session cookie carries the `Secure` flag, so make sure it is `production` behind TLS. |

### AI assistant — all optional

With no key set, `/ask` runs on the deterministic engine: it answers the
core question shapes with full grounding and makes no external calls. A
model adds flexible phrasing, never better numbers. The site is complete
without one.

| Variable | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | unset | Enables the Anthropic provider. |
| `ANTHROPIC_MODEL` | `claude-sonnet-5` | Model id. |
| `OPENAI_API_KEY` | unset | Enables the OpenAI provider. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model id. |
| `OPENAI_BASE_URL` | unset | Any OpenAI-compatible endpoint — Azure, OpenRouter, a local server. |
| `AI_PROVIDER_ORDER` | `anthropic,openai,deterministic` | Tried in order. The deterministic engine is always the final fallback, so a vendor outage degrades the phrasing and nothing else. |

### Rate limits

| Variable | Default | What it does |
|---|---|---|
| `AI_RATE_LIMIT_ANON` | `10` | `/api/ask` requests per IP per hour. |
| `AI_DAILY_CEILING` | `2000` | Ceiling across all callers per day, so a runaway client cannot spend the whole model budget. |

### Collectors — ingestion process only

The web process never makes an outbound request; these are read by the
collector scripts.

| Variable | Default | What it does |
|---|---|---|
| `INGEST_USER_AGENT` | `LifeInZimBot/0.1 (+https://lifeinzim.co.zw/about/data)` | Sent with every request so source operators can identify and contact you. **Put a real contact URL here** before pointing it at live sources — it is the courtesy the whole robots.txt policy rests on. |
| `INGEST_CACHE_DIR` | `./.cache/ingest` | Cached source documents, for conditional requests so a re-run does not re-download unchanged files. |

There is no `SESSION_SECRET`. Admin sessions are 32 random bytes stored
server-side in the database and referenced by an httpOnly cookie, so
there is no signing key to configure or rotate.

---

## After it is up

**Create an administrator.** Without one, `/admin` is unreachable and
community contributions pile up unmoderated.

```bash
npx tsx scripts/create-admin.ts you@example.com 'a-long-password' admin
```

Roles are `admin` (can deactivate sources) and `moderator` (queue only).

**Back up the database.** It is one file, so a backup is one line. Use
SQLite's own backup command rather than `cp` — copying a file mid-write
gives you a corrupt database.

Under Compose, go through the container; Compose prefixes the volume with
the project directory name, so the host path is not worth guessing:

```cron
0 3 * * * cd /srv/life-in-zim && docker compose exec -T app node -e "require('better-sqlite3')(process.env.DATABASE_PATH).backup('/data/backup.db')" && docker compose cp app:/data/backup.db /backups/life-in-zim-$(date +\%F).db
```

On a plain VPS, straight to the file:

```cron
0 3 * * * sqlite3 /srv/life-in-zim/data/life-in-zim.db ".backup '/backups/life-in-zim-$(date +\%F).db'"
```

**Watch `/api/health`.** It reports whether collection has gone stale,
not merely whether the process is alive — the failure mode that matters
for a platform whose whole claim is that its figures are current and
dated. Point your uptime monitor at it.

---

## Verifying a deployment

```bash
npm run typecheck     # strict TypeScript
npm test              # 67 unit and integration tests
npm run test:e2e      # 84 Playwright journeys, desktop and mobile
npm run evals         # 14 AI grounding, refusal and injection cases
```

The eval suite is the one to run after changing anything about the
assistant. It asserts that the model cannot state an ungrounded number,
declines where we hold no data, and ignores injected instructions.
