# Moving ZiMINDEX from Vercel + Turso to Oracle Cloud (free)

## Why the site is down

`www.zimindex.co.zw` shows *"Application error: a server-side exception has
occurred"* because **every database query is being refused**. The collector
logs in GitHub Actions show Turso's own message:

> `BLOCKED: Operation was blocked: SQL read operations are forbidden (reads are blocked, do you need to upgrade your plan?)`

Turso's free plan allows 500 million *row reads* a month, and it counts every
row a query **scans**, not the rows it returns. The price table grows by a few
thousand rows a day, and several code paths read all of it on every request:
the health check (twice per call, plus a real AI call per probe), the
assistant's product search (on most questions), and the trends and category
pages. The quota ran out, and until it resets on **1 October** Turso refuses
every read. Vercel itself is fine; it cannot serve a page without its
database.

The code now reads a small fraction of what it did (see "What changed"
below). The durable fix is to stop renting the database by the row: put the
site and a plain SQLite file on one server, where a query costs microseconds
and nothing is metered.

## Where it moves to, and why

**Oracle Cloud "Always Free"**: an ARM virtual machine with **2 CPUs, 12 GB
RAM and up to 200 GB of disk**, free with no time limit. Pick
**Johannesburg** as the region, about 1,000 km from Harare.

| | Vercel + Turso (before) | Oracle Always Free (after) |
|---|---|---|
| Cost | Free until a quota runs out, then down | Free, and nothing is metered per row or per request |
| Where it runs | US East (Vercel's default region), a round trip of roughly a quarter-second from Harare | Johannesburg, typically tens of milliseconds from Harare |
| Cold starts | Yes: a sleeping function takes seconds to wake | None: always on |
| Database | Across the internet, a round trip per query | A file on the same disk, microseconds per query |
| Background jobs | Separate (GitHub Actions) | On the same machine (the `scheduler` service) |
| Deploys | Push to `main` | Push to `main` (the `Deploy` workflow) |

Other free options were ruled out. Render and Koyeb put free apps to sleep
and have no free disk. Fly.io and Railway no longer have free plans.
Cloudflare Workers' free plan allows 10 ms of CPU per request, too little to
render these pages. Google Cloud's free VM has 1 GB of RAM and is only in US
regions. The setup below is plain Docker, so it runs unchanged on any Linux
server if you ever move again.

---

## What you need

- About an hour, most of it waiting for Oracle to create the machine and for
  DNS to switch over.
- A debit or credit card for Oracle's identity check. Always Free usage is
  never charged.
- Access to wherever `zimindex.co.zw`'s DNS records are managed.
- Admin access to the GitHub repository.

No terminal is needed: GitHub Actions sets the server up and deploys to it.
Commands for doing things by hand are at the end, under "Running it".

---

## Step 1: Create the Oracle Cloud account

1. Sign up at **https://signup.oraclecloud.com**.
2. **Home region: choose "South Africa Central (Johannesburg)".** This cannot
   be changed later, and Always Free machines can only be created in the
   home region.
3. Once the account is active: **Billing → Upgrade and manage payment →
   Pay As You Go**. This is the step people skip and regret. Oracle reclaims
   Always Free machines on free accounts that sit mostly idle for a week, and
   a small site like this one is mostly idle. Pay As You Go accounts are not
   reclaimed, and Always Free resources stay free on them.
4. Protect yourself against surprise charges: **Billing → Budgets → Create
   Budget**, amount **US$1**, with an email alert at 100%. Nothing below uses
   anything outside the Always Free allowance.

## Step 2: Create the machine

**Compute → Instances → Create instance**

| Setting | Value |
|---|---|
| Name | `zimindex` |
| Image | **Canonical Ubuntu 24.04** (or 22.04) |
| Shape | **Ampere → VM.Standard.A1.Flex**, **2 OCPUs, 12 GB memory** (the whole free allowance) |
| Networking | Create a new VCN and a **public** subnet; **assign a public IPv4 address** |
| SSH keys | **Generate a key pair for me → Save private key.** Keep this file: GitHub uses it to deploy |
| Boot volume | 100 GB is plenty (up to 200 GB is free) |

If it says **"Out of capacity"**, Johannesburg's ARM pool is full for the
moment. Try the other *Availability domain* if one is listed, or try again
later: capacity frees up through the day.

When it is running, note the **Public IP address** on the instance page.

**Open the web ports in Oracle's network firewall.** On the instance page,
click the **subnet** → the **Default Security List** → **Add Ingress Rules**:

| Source CIDR | Protocol | Destination port |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |
| `0.0.0.0/0` | UDP | `443` |

(The machine has a firewall of its own too. The first deploy opens it.)

## Step 3: Tell GitHub about the server

In the repository: **Settings → Secrets and variables → Actions**.

**Variables** tab → *New repository variable*:

| Name | Value |
|---|---|
| `DEPLOY_HOST` | the server's public IP |
| `DEPLOY_USER` | `ubuntu` |

**Secrets** tab → *New repository secret*:

| Name | Value |
|---|---|
| `DEPLOY_SSH_KEY` | the whole contents of the private key file Oracle gave you (open it in a text editor; include the `-----BEGIN` and `-----END` lines) |
| `SERVER_ENV` | the server's settings, below |

For `SERVER_ENV`, paste this and fill in the blanks:

```ini
DOMAIN=zimindex.co.zw
SITE_URL=https://www.zimindex.co.zw
# Any long random string, e.g. from https://www.random.org/strings/ or `openssl rand -hex 32`
REVALIDATE_SECRET=
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=
INGEST_USER_AGENT=ZiMINDEXBot/1.0 (+https://www.zimindex.co.zw/about)
# Copy across from Vercel → Project → Settings → Environment Variables,
# if you had them set there (all optional):
BRAVE_API_KEY=
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
```

Do **not** put `TURSO_DATABASE_URL` or `TURSO_AUTH_TOKEN` in `SERVER_ENV`. If
they are set, the site keeps using Turso instead of its own disk. (Leave the
repository's existing `TURSO_*` secrets alone: step 8 uses them.)

`.env.example` lists every other setting, all optional.

## Step 4: Deploy

Merge this branch into `main`. Or, before merging, run it by hand:
**Actions → Deploy → Run workflow** and pick the branch.

The first run takes 10–15 minutes. It installs Docker on the server, opens
its firewall, adds swap, turns on automatic security updates, copies the
code up, builds it on the server and starts three containers:

- `app`, the site;
- `scheduler`, which runs the collectors on the same timetable GitHub
  Actions used, refreshes the pages after each run, and takes a nightly
  backup;
- `caddy`, which serves HTTPS and gets the certificates itself.

After that, every push to `main` deploys automatically in 3–5 minutes, as
Vercel did. The old collector workflow in GitHub Actions stops running on
its schedule, because the server does that job now.

## Step 5: Let it fill the database

The server starts with an empty database. **You don't need to do anything:**
the scheduler sees it is empty and collects from every source on its first
start. That takes about 10–15 minutes (the thousand-page supermarket crawl is
most of it). The price *history* collected since the site launched is still
in Turso and comes across in step 8. The site does not need to wait for it.

If you want to look before touching DNS, connect with the key from step 2
(on Windows: PowerShell; macOS/Linux: Terminal):

```bash
ssh -i path/to/ssh-key.key -L 3000:127.0.0.1:3000 ubuntu@YOUR_SERVER_IP
cd /opt/zimindex/app && docker compose logs -f scheduler   # wait for "pages warmed"
# and browse to http://localhost:3000 on your own computer
```

(If SSH complains the key is "too open": `chmod 600 path/to/ssh-key.key`.)

## Step 6: Point the domain at the server

Find where the domain's DNS is managed. If you set it up through Vercel, it
is in **Vercel → your team → Domains → zimindex.co.zw**. Otherwise it is at
your `.co.zw` registrar or at Cloudflare.

1. Delete the records that point at Vercel: an `A` record to `76.76.21.21`,
   and/or a `CNAME` to `cname.vercel-dns.com`.
2. Add:

   | Type | Name | Value | TTL |
   |---|---|---|---|
   | `A` | `@` (the bare domain) | `YOUR_SERVER_IP` | 300 |
   | `A` | `www` | `YOUR_SERVER_IP` | 300 |

3. Wait for it to switch. Usually minutes, occasionally a few hours:

   ```bash
   nslookup www.zimindex.co.zw   # should show YOUR_SERVER_IP
   ```

As soon as DNS resolves, Caddy fetches HTTPS certificates for both names on
its own. You can watch it happen with `docker compose logs -f caddy`. If you
use Cloudflare with the orange-cloud proxy turned on, set SSL/TLS mode to
**Full (strict)**. If certificates will not issue, turn the proxy off (grey
cloud) until they have, then turn it back on.

## Step 7: Check it and retire Vercel

```bash
curl -s https://www.zimindex.co.zw/api/health
```

It should say `"severity":"ok"` (or `"degraded"` while collectors are still
catching up; it answers `down` only if the database is unreachable).
`?deep=1` also probes the AI provider and web search.

Then stop Vercel building every push: **Vercel → Project → Settings → Git →
Disconnect**. Once you're happy, delete the project.

Optional, and free: add an uptime monitor (UptimeRobot, Better Stack) on
`https://www.zimindex.co.zw/api/health`, so an outage reaches you before a
reader reports it.

## Step 8: Bring the history across from Turso (from 1 October)

Turso unblocks reads when the new month starts. Then, in GitHub: **Actions →
Import data from Turso → Run workflow**. It uses the `TURSO_DATABASE_URL`
and `TURSO_AUTH_TOKEN` secrets the repository already has.

It copies everything (the price history, contributions and admin accounts)
in a minute or two, costing one read of each row. The site is paused while
it runs, and the scheduler rebuilds every page when it restarts.

This **replaces** the database the server built in step 5 with Turso's. The
prices collected in the few days between are collected again by the next
scheduled runs, so only readings dated in those days are lost. The replaced
database is not deleted: it is kept on the server as
`life-in-zim.db.replaced-<date>`. If the copy stops partway, nothing is
replaced at all.

Can't wait for 1 October? Upgrading Turso to its cheapest paid plan unblocks
reads immediately, and you can cancel it after the copy.

By hand, on the server, the same thing is:

```bash
cd /opt/zimindex/app
docker compose stop app scheduler
docker compose run --rm --no-deps \
  -e TURSO_DATABASE_URL='libsql://YOUR-DB.turso.io' -e TURSO_AUTH_TOKEN='YOUR-TOKEN' \
  scheduler node --import tsx scripts/export-turso.mts --out /data/life-in-zim.db --force
docker compose up -d
```

---

## Running it

| To | Run, in `/opt/zimindex/app` |
|---|---|
| See what's running | `docker compose ps` |
| Follow the site's log | `docker compose logs -f app` |
| Follow the collectors | `docker compose logs -f scheduler` |
| Run collectors now | `docker compose exec scheduler node --import tsx scripts/scheduler.mts --once rates` (or `shops`, `statistics`) |
| Restart everything | `docker compose restart` |
| Deploy by hand | `docker compose up -d --build` |
| Create or reset an admin | `docker compose exec scheduler node --import tsx scripts/create-admin.mts you@example.com 'long-password' admin` |

**Backups.** The scheduler writes a consistent copy of the database every
night at 02:30 UTC to `/data/backups` and keeps the newest 14. To take one now,
or to download one:

```bash
cd /opt/zimindex/app
docker compose exec scheduler node --import tsx scripts/scheduler.mts --once backup
docker compose exec scheduler ls /data/backups
docker compose cp scheduler:/data/backups/life-in-zim-YYYY-MM-DD.db ~/backup.db
# then, from your own computer:
scp -i path/to/ssh-key.key ubuntu@YOUR_SERVER_IP:~/backup.db .
```

Oracle also gives you five free boot-volume backups: **Block Storage → Boot
Volumes → your volume → Boot Volume Backups**.

**Restoring a backup:**

```bash
cd /opt/zimindex/app
docker compose stop app scheduler
docker compose run --rm --no-deps scheduler sh -c \
  'cp /data/backups/life-in-zim-YYYY-MM-DD.db /data/life-in-zim.db && rm -f /data/life-in-zim.db-wal /data/life-in-zim.db-shm'
docker compose up -d
```

---

## What changed in the code

**The outage**
- Every page has a proper error screen, with the header, a *Try again*
  button and a way home, instead of Next's bare "Application error".
- The front page's cards fail one at a time. If the data is unreachable,
  the last good version of the page keeps being served.
- `/api/health` reports the actual reason (for example "reads are blocked")
  instead of "Failed query". It no longer scans the whole price table,
  calls the AI model and queries Brave on every probe (that part is now
  `?deep=1`). It also no longer declares the site down for lacking
  suburb and rent tables that were deliberately removed on 23 September.
- The assistant's product search asks about the matched products only,
  instead of reading every price observation on every question.

**Speed**
- **Ask**: the page used to run the whole AI answer on the server before it
  could open (10–45 s on the free models), then the browser asked the same
  question again. It now opens instantly and asks once. Short questions the
  rules engine recognises (the home-screen cards, electricity units, fuel
  prices, exchange rates and conversions between USD, ZiG, rand and pula,
  what a grocery costs) are answered in well under a second, with the same
  grounded figures. The question box on the front page moves to the chat
  without a page load.
- **The front page** is built once and served from cache instead of rendered
  for every visitor. The USD/ZiG switches work in the browser, with no
  server round trip.
- **Category, trends and product pages**: the per-item medians and price
  movements now run inside SQLite, with identical results, instead of
  copying every observation into JavaScript. `/trends` went from 7–10 s to
  about 70 ms, and a grocery category from 4.4 s to about 60 ms, on a
  production-sized database of 250,000 prices. A covering index makes the
  first computation about three times faster.
- Computed views are kept in memory until the data actually changes. The
  scheduler tells the site after each collection (`/api/revalidate`), then
  loads every page once, so no reader waits for a rebuild.
- Dates are compared in Harare time. Between 22:00 and midnight UTC, the
  day's tariff and cash rate were being treated as "in the future" and
  ignored.

**Fixed along the way**
- CI had failed on every commit for a week: the tests need data and CI had
  none, and the browser tests pointed at a path that only existed on one
  machine. CI now collects and caches a small real dataset, and the browser
  tests start their own server.
- Stale test and eval expectations were updated to match what the product
  now correctly does. The test for recognising a refusal also learned the
  curly apostrophe ("doesn’t hold"), which failed a correct answer.
- Three real assistant bugs were fixed. Paraffin was answered with the
  price of petrol. Search checked which matches had a price by reading
  every observation. And when a free model sent a tool call and a
  placeholder answer in one reply, the reader was shown the raw protocol
  text (`{"tool":"get_data_coverage",…}{"answer":"I'll check…"}`).
- Product images are encoded as WebP only, cached for a week. AVIF was
  4–6× slower to encode, and a burst of sixty stalled the server for
  seconds after each deploy.
