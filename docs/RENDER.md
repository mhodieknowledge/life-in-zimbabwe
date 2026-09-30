# Running ZiMINDEX on Render

The website runs on a free Render web service. Nothing else moves: the
database stays on **Turso**, and the collectors stay on **GitHub Actions**,
writing to Turso and telling the site when its data changed.

Everything Render needs is in the repository: `render.yaml` (the Blueprint:
build, start, health check, settings), the `start:render` script and the
`/api/live` endpoint.

## What the free plan gives, and its limits

| | Free web service |
|---|---|
| Memory | 512 MB. The site uses about 260–280 MB. |
| CPU | A small share of one CPU: pages render more slowly than on Vercel. |
| Sleeping | After 15 minutes with no visitors it sleeps; waking takes about a minute. A free uptime monitor (step 7) keeps it awake. |
| Hours | 750 a month per workspace: enough for this one service all month, and no more. Don't create a second free service. |
| Builds | 500 build minutes a month. A deploy takes roughly 5 minutes, so about 100 deploys. Every push to `main` deploys. |
| Custom domains | 2: `www.zimindex.co.zw` and `zimindex.co.zw`. `research.zimindex.co.zw` is a Cloudflare redirect instead (step 8). |

There is no CPU-hours meter like Vercel's, so heavy traffic makes the site
slower rather than switching it off.

---

## Step 1: Find the database's region

In the **Turso dashboard**, open the database. Its URL looks like
`libsql://NAME-ORG.aws-eu-west-1.turso.io`; the part after the dot is the region.

| Turso region contains | Render region |
|---|---|
| `eu-` | `frankfurt` (already set) |
| `us-east` | `virginia` |
| `us-west` | `oregon` |
| `ap-` | `singapore` |

If it isn't Europe, change `region:` in `render.yaml` on GitHub before step 4.
The region cannot be changed once the service exists.

## Step 2: Have three values ready

| Name | Where to get it |
|---|---|
| `TURSO_DATABASE_URL` | Turso dashboard → the database → its URL (starts `libsql://`) |
| `TURSO_AUTH_TOKEN` | Turso dashboard → the database → **Create token** (read and write). Or copy it from the old Vercel project's Environment Variables if it is visible there. |
| `REVALIDATE_SECRET` | The same value as the GitHub Actions secret of that name (the old Vercel project has it too). It must match, or collections won't refresh the site. |

Paste these only into Render. Never into a chat, an issue or a file.

## Step 3: Create the Render account

Sign up at **https://render.com** with **GitHub**. When asked, give Render
access to the `life-in-zimbabwe` repository (or all repositories).

## Step 4: Create the service from the Blueprint

**Dashboard → New → Blueprint** → choose `life-in-zimbabwe` → Render reads
`render.yaml` and shows one web service, `zimindex`, on the Free plan.
Fill in the three values from step 2 → **Apply**.

The first build takes 5–10 minutes. When it says **Live**, open the address
Render shows (like `https://zimindex.onrender.com`; the name may have a
suffix if taken) and check:

- the home page and **/products** load;
- **/api/health** answers with `"status":"ok"` (or `"degraded"` with a
  reason, which still means the site works).

## Step 5: Add the domain in Render

The service → **Settings → Custom Domains → Add** → `www.zimindex.co.zw`.
Render adds `zimindex.co.zw` itself, redirecting to `www`. Leave this page
open; it shows the address to point the DNS at (the `…onrender.com` name).

Add **`www.zimindex.co.zw`, not `zimindex.co.zw`**. Whichever one you add
becomes the main address and the other redirects to it. The site's links,
sitemap and the collectors' refresh call all use `www`; if the bare domain
is the main one, `https://www.zimindex.co.zw/api/revalidate` answers with a
redirect, the refresh does not go through, and pages only pick up new
prices on their six-hour timer. To fix it: delete `zimindex.co.zw` (and the
`www` entry Render added with it), then add `www.zimindex.co.zw`.

## Step 6: Point the DNS at Render (Cloudflare)

**dash.cloudflare.com → zimindex.co.zw → DNS → Records.**

Delete the old Vercel records:
- the **A** records for `zimindex.co.zw` (`64.29.17.1`, `216.198.79.1`);
- the **CNAME** `www` → `…vercel-dns…`;
- any **AAAA** records for `zimindex.co.zw` or `www`.

Add:

| Type | Name | Target | Proxy status |
|---|---|---|---|
| CNAME | `@` | `zimindex.onrender.com` (your service's address) | **DNS only** (grey cloud) |
| CNAME | `www` | `zimindex.onrender.com` | **DNS only** (grey cloud) |

Then **SSL/TLS → Overview → Full**.

Back in Render, press **Verify** next to each domain. Within a few minutes
both show a certificate, and https://www.zimindex.co.zw is served by Render.

## Step 7: Keep it awake

Create a free account at **https://uptimerobot.com** → **New monitor** →
type **HTTP(s)**, URL `https://www.zimindex.co.zw/api/live`, interval
**5 minutes**. The ping keeps the service from sleeping, and you get an
email if the site goes down. `/api/live` touches nothing (not even the database),
so the pings cost nothing.

## Step 8 (optional): research.zimindex.co.zw

Render's two free domains are taken by the site, so the research address
becomes a redirect in Cloudflare, which is free:

1. **DNS → Add record:** type **AAAA**, name `research`, IPv6 `100::`,
   **Proxied** (orange cloud). The address is a placeholder: Cloudflare
   answers every request itself.
2. **Rules → Redirect Rules → Create rule:** when **Hostname** equals
   `research.zimindex.co.zw`, **Static** redirect to
   `https://www.zimindex.co.zw/research`, status **301**, tick
   **Preserve query string** (so links to a file, `?p=…`, still work).

## Step 9 (optional, later): Cloudflare's bot blocking

Once Render shows valid certificates for both domains, you may switch the
`@` and `www` records to **Proxied** (orange cloud). Then **Security →
Bots** can turn on Cloudflare's free blocking of AI crawlers and bad bots,
which ignore robots.txt. Keep SSL/TLS on **Full**.

## Step 10: Vercel

Nothing is needed: once the DNS points at Render, Vercel receives no
traffic. Later you can delete the old project, or disconnect it from
GitHub, so pushes stop starting Vercel builds.

---

## Optional settings

The Blueprint sets what the site needs to run. These add features; set
them under the service → **Environment**, all at once (each save redeploys,
about 5 build minutes). Copy the values from the old Vercel project
(**Settings → Environment Variables**), or create new keys with the
provider if Vercel hides them.

| Name | What it adds | Without it |
|---|---|---|
| `BRAVE_API_KEY` | Brave web search for the assistant's live lookups | Falls back to DuckDuckGo |
| `ANTHROPIC_API_KEY` (`ANTHROPIC_MODEL`) | Claude as a second model provider | Grey alone |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` | Any OpenAI-compatible provider as a second model, e.g. z.ai (below) | Grey alone |
| `AI_PROVIDER_ORDER` | Which model provider is tried first | Built-in order |
| `AI_FAST_PATH`, `AI_DAILY_CEILING`, `AI_RATE_LIMIT_ANON`, `AI_TOOL_ROUNDS`, `AI_TRACE` | Assistant limits and tracing | Sensible defaults |
| `DATA_CACHE_TTL_MS`, `LOG_QUERIES`, `LIVE_PRICE_FLOOR` | Tuning and debugging | Defaults |

The assistant's default model provider is **grey-api**, which needs no
key and needs no setting: it works as soon as the site does. Any
provider added here is tried after grey (the order is `grey`,
`anthropic`, `openai`), so it answers when grey is down or slow; set
`AI_PROVIDER_ORDER=openai,grey` to try it first instead.

**z.ai's free models** (a free account at https://z.ai, then an API key):

| Name | Value |
|---|---|
| `OPENAI_BASE_URL` | `https://api.z.ai/api/paas/v4` |
| `OPENAI_MODEL` | `glm-4.7-flash` (or `glm-4.5-flash`) |
| `OPENAI_API_KEY` | your z.ai API key |

After the redeploy, `/api/health?deep=1` lists `openai` under
`assistant.configured` and shows whether it answered.

The site turns z.ai's "thinking" off by itself: GLM-4.7 models reason at
length before answering unless told not to, which made every call time
out at 30 seconds. `OPENAI_EXTRA_BODY` (a JSON object added to every
request, e.g. `{"thinking":{"type":"enabled"}}`) overrides that, and serves
any other provider that needs extra fields.

Keep grey first (leave `AI_PROVIDER_ORDER` unset) unless the health check
shows z.ai answering faster than grey: providers are tried one after
another, so a slow first provider makes every answer wait for it.

Not needed on Render: `INGEST_*`, `INASI_RATES_URL`, `SPAR_*`, `TM_*` (the
collectors' settings, which live in GitHub), and anything starting
`VERCEL`. `/api/health?deep=1` shows which search and model providers the
site is using.

## How it runs

- **Every push to `main`** builds and deploys on Render (about 5 minutes).
  The old page keeps serving until the new build is healthy.
- **Collectors** run on GitHub Actions as before and call
  `https://www.zimindex.co.zw/api/revalidate`; `SITE_URL` in GitHub stays
  `https://www.zimindex.co.zw`.
- **Logs:** the service → **Logs**. **Restart:** **Manual Deploy → Deploy
  latest commit**.
- **Which commit is live:** `/api/health` shows it under `commit`.
