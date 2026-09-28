/**
 * The collector scheduler, for a self-hosted server.
 *
 * On Vercel the collectors run in GitHub Actions against Turso. On a
 * server with the database on its own disk they run here instead, beside
 * the site, on the timetable the workflow used before it was trimmed to
 * fit GitHub's free minutes (a server has no such limit):
 *
 *   every 6 hours at :17   exchange rates and the ZESA tariff
 *   daily 03:10 UTC        the shops (the thousand-page crawl)
 *   daily 04:43 UTC        statistics, fuel history, fees, fares
 *
 * and does three things Actions could not:
 *
 *   - tells the site new data has landed (`/api/revalidate`), then loads
 *     the main pages once so the rebuilt versions are ready before the
 *     next reader arrives — nobody waits on a render after a collection;
 *   - takes a nightly copy of the database (`VACUUM INTO`), keeping two
 *     weeks of them;
 *   - fills an empty database from the sources on first boot, so a new
 *     server needs no separate setup step.
 *
 * Runs never overlap, for the reason the workflow's concurrency group
 * existed: writeObservation checks for a duplicate and then inserts, and
 * two runs would race that gap. Each collector run is a child process, so
 * a hung fetch dies with its run rather than wedging the scheduler.
 *
 * Usage: node --import tsx scripts/scheduler.mts
 *        node --import tsx scripts/scheduler.mts --once backup   (or rates,
 *        shops, statistics: run that job now, then exit)
 */
import { spawn } from 'node:child_process'
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const APP_URL = (process.env.APP_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '')
const SECRET = process.env.REVALIDATE_SECRET?.trim() ?? ''
const DB_PATH = resolve(process.env.DATABASE_PATH ?? './data/life-in-zim.db')
const BACKUP_DIR = resolve(process.env.BACKUP_DIR ?? join(dirname(DB_PATH), 'backups'))
const BACKUP_KEEP = Math.max(1, Number(process.env.BACKUP_KEEP ?? 14) || 14)

/* The same groups and times as the workflow, in UTC. */
type Job = { name: string; hours: number[]; minute: number; run: () => Promise<void> }

const JOBS: Job[] = [
  {
    name: 'rates',
    hours: [0, 6, 12, 18],
    minute: 17,
    run: () => collect(['exchange-rates', 'zesa-tariff']),
  },
  {
    name: 'shops',
    hours: [3],
    minute: 10,
    run: () => collect(['tm-picknpay', 'greens', 'spar']),
  },
  {
    name: 'statistics',
    hours: [4],
    minute: 43,
    run: () =>
      collect(['zimstat', 'zimstat-history', 'fx-archive', 'fuel-history', 'zpc-prices', 'zpc-tables', 'gov-bills', 'fares']),
  },
  { name: 'backup', hours: [2], minute: 30, run: backup },
]

/**
 * Pages loaded after every refresh, so the first reader gets a built page.
 * Everything in the sitemap is added to these at warm-up time, which is
 * what covers each category page without a list here to keep in step.
 */
const WARM = ['/', '/products', '/data', '/data/currency', '/statistics', '/trends', '/cost-of-living', '/calculators', '/plan', '/ask']

const log = (s: string) => console.log(`${new Date().toISOString()} [scheduler] ${s}`)

/* ------------------------------------------------------------------ */
/* Running things                                                      */
/* ------------------------------------------------------------------ */

function node(script: string, args: string[] = []): Promise<number> {
  return new Promise((done) => {
    const child = spawn(process.execPath, ['--import', 'tsx', script, ...args], {
      stdio: 'inherit',
      env: process.env,
    })
    child.on('exit', (code) => done(code ?? 1))
    child.on('error', (e) => {
      log(`${script} could not start: ${e.message}`)
      done(1)
    })
  })
}

async function prepare() {
  /* Idempotent, and cheap: the migrator skips what it has applied and the
     seed upserts. Run before every collection, as the workflow did, so a
     deploy that adds a migration is applied before anything writes. */
  if ((await node('scripts/migrate.mts')) !== 0) throw new Error('migrations failed')
  if ((await node('scripts/seed.ts')) !== 0) throw new Error('seed failed')
}

async function collect(collectors: string[]) {
  await prepare()
  const code = await node('scripts/ingest.ts', collectors)
  /* A partial run still wrote rows worth showing, so refresh either way. */
  log(`collectors ${collectors.join(' ')} exited ${code}`)
  await refreshSite()
}

/* ------------------------------------------------------------------ */
/* Telling the site                                                    */
/* ------------------------------------------------------------------ */

async function refreshSite() {
  if (!SECRET) {
    log('REVALIDATE_SECRET is not set; pages will refresh on their own timers instead of now')
  } else {
    try {
      const r = await fetch(`${APP_URL}/api/revalidate`, {
        method: 'POST',
        headers: { authorization: `Bearer ${SECRET}` },
        signal: AbortSignal.timeout(15_000),
      })
      log(`revalidate: HTTP ${r.status}`)
    } catch (e) {
      log(`revalidate failed: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  await warm()
}

/**
 * Load each page twice. After a revalidation the first request is served
 * the old page while the new one is built; the second collects the new
 * one, which proves it built.
 */
async function warmList(): Promise<string[]> {
  const paths = new Set(WARM)
  try {
    const xml = await (await fetch(`${APP_URL}/sitemap.xml`, { signal: AbortSignal.timeout(30_000) })).text()
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      try {
        paths.add(new URL(m[1]).pathname)
      } catch {
        /* not a URL; skip */
      }
    }
  } catch (e) {
    log(`sitemap unavailable for warm-up: ${e instanceof Error ? e.message : String(e)}`)
  }
  return [...paths]
}

async function warm() {
  const paths = await warmList()
  for (let pass = 0; pass < 2; pass++) {
    for (const path of paths) {
      try {
        const r = await fetch(`${APP_URL}${path}`, { signal: AbortSignal.timeout(60_000) })
        await r.arrayBuffer()
        if (pass === 1 && !r.ok) log(`warm ${path}: HTTP ${r.status}`)
      } catch (e) {
        log(`warm ${path} failed: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
  }
  log(`${paths.length} pages warmed`)
}

async function waitForApp() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${APP_URL}/api/health?live=1`, { signal: AbortSignal.timeout(5_000) })
      if (r.ok) return true
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 2_000))
  }
  log(`the site at ${APP_URL} did not come up within four minutes; carrying on`)
  return false
}

/* ------------------------------------------------------------------ */
/* Backups                                                             */
/* ------------------------------------------------------------------ */

async function backup() {
  if (process.env.TURSO_DATABASE_URL?.trim()) {
    log('backup skipped: the database is hosted (TURSO_DATABASE_URL is set), not a file on this server')
    return
  }
  mkdirSync(BACKUP_DIR, { recursive: true })
  const file = join(BACKUP_DIR, `life-in-zim-${new Date().toISOString().slice(0, 10)}.db`)
  rmSync(file, { force: true })

  /* VACUUM INTO writes a consistent, compacted copy while the site keeps
     reading — a plain file copy of a live WAL database can tear. */
  const { client } = await import('../lib/db')
  await client.execute({ sql: 'VACUUM INTO ?', args: [file] })
  log(`backup written: ${file} (${Math.round(statSync(file).size / 1024)} KB)`)

  const old = readdirSync(BACKUP_DIR)
    .filter((f) => /^life-in-zim-\d{4}-\d{2}-\d{2}\.db$/.test(f))
    .sort()
    .reverse()
    .slice(BACKUP_KEEP)
  for (const f of old) {
    rmSync(join(BACKUP_DIR, f), { force: true })
    log(`backup removed: ${f}`)
  }
}

/* ------------------------------------------------------------------ */
/* First boot                                                          */
/* ------------------------------------------------------------------ */

async function isEmpty(): Promise<boolean> {
  const { client } = await import('../lib/db')
  try {
    const r = await client.execute('SELECT count(*) AS n FROM (SELECT 1 FROM price_observations LIMIT 1)')
    return Number(r.rows[0]?.n ?? 0) === 0
  } catch {
    return true
  }
}

async function startup() {
  log(`database ${DB_PATH}, site ${APP_URL}`)
  await prepare()

  const email = process.env.ADMIN_EMAIL?.trim()
  const password = process.env.ADMIN_PASSWORD?.trim()
  if (email && password) await node('scripts/create-admin.mts', [email, password, 'admin'])

  if (process.env.BOOTSTRAP_IF_EMPTY !== '0' && (await isEmpty())) {
    log('the database holds no prices yet; collecting from every source (this takes a while)')
    await node('scripts/ingest.ts')
  }

  /* A deploy replaces the container and with it the pages built into the
     image, which were built against an empty database. Rebuild them now
     rather than leave the first readers to find them empty. */
  await waitForApp()
  await refreshSite()
}

/* ------------------------------------------------------------------ */
/* The clock                                                           */
/* ------------------------------------------------------------------ */

const queue: Job[] = []
let busy = false
const lastSlot = new Map<string, string>()

async function drain() {
  if (busy) return
  busy = true
  try {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const started = Date.now()
      log(`${job.name}: starting`)
      try {
        await job.run()
        log(`${job.name}: done in ${Math.round((Date.now() - started) / 1000)}s`)
      } catch (e) {
        log(`${job.name}: failed — ${e instanceof Error ? e.message : String(e)}`)
      }
    }
  } finally {
    busy = false
  }
}

function tick() {
  const now = new Date()
  const slot = now.toISOString().slice(0, 16)
  for (const job of JOBS) {
    if (!job.hours.includes(now.getUTCHours()) || now.getUTCMinutes() !== job.minute) continue
    if (lastSlot.get(job.name) === slot) continue
    lastSlot.set(job.name, slot)
    if (!queue.includes(job)) queue.push(job)
  }
  void drain()
}

process.on('SIGTERM', () => {
  log('stopping')
  process.exit(0)
})

/* A job by hand — a backup before something risky, a collection now
   rather than at the next slot — without starting the timetable. */
const onceAt = process.argv.indexOf('--once')
if (onceAt >= 0) {
  const name = process.argv[onceAt + 1]
  const job = JOBS.find((j) => j.name === name)
  if (!job) {
    console.error(`Unknown job "${name ?? ''}". Jobs: ${JOBS.map((j) => j.name).join(', ')}`)
    process.exit(1)
  }
  try {
    await job.run()
    log(`${job.name}: done`)
    process.exit(0)
  } catch (e) {
    log(`${job.name}: failed — ${e instanceof Error ? e.message : String(e)}`)
    process.exit(1)
  }
}

try {
  await startup()
} catch (e) {
  log(`startup failed: ${e instanceof Error ? e.message : String(e)}`)
}

log(`scheduled: ${JOBS.map((j) => `${j.name} ${j.hours.map((h) => `${String(h).padStart(2, '0')}:${String(j.minute).padStart(2, '0')}`).join(',')}`).join(' · ')} (UTC)`)
tick()
setInterval(tick, 20_000)
