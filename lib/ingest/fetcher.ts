/**
 * Polite HTTP fetcher for collectors.
 *
 * Every request is: robots-checked, rate-limited per host, retried with
 * exponential backoff, content-hashed, disk-cached, and recorded in the
 * `fetches` audit table. A collector cannot bypass this — it is the only
 * network entry point in `lib/ingest`.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { db, schema } from '../db'
import { getRobots, isAllowed, describe } from './robots'

export const COLLECTOR_VERSION = '0.1.0'

/*
 * `??` is not enough here: an unset GitHub Actions variable arrives as an
 * empty string, which would send a blank User-Agent — the opposite of the
 * point, since this header is how a source operator identifies and contacts
 * us.
 */
const USER_AGENT =
  process.env.INGEST_USER_AGENT?.trim() ||
  'ZiMINDEXBot/0.1 (+https://zimindex.co.zw/about/data)'

const CACHE_DIR = process.env.INGEST_CACHE_DIR?.trim() || './.cache/ingest'
const MIN_INTERVAL_MS = 1000 // at most 1 request/second/host

const lastRequest = new Map<string, number>()

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

async function throttle(host: string, minIntervalMs = MIN_INTERVAL_MS) {
  const last = lastRequest.get(host) ?? 0
  const wait = last + minIntervalMs - Date.now()
  if (wait > 0) await sleep(wait)
  lastRequest.set(host, Date.now())
}

export type FetchResult = {
  ok: boolean
  status: number | null
  body: string
  fetchId: number | null
  fromCache: boolean
  contentHash: string | null
  error?: string
  robotsAllowed: boolean
}

export type FetchOptions = {
  /** Serve from disk cache if younger than this. 0 disables the cache. */
  maxAgeMs?: number
  /** Skip the robots check only for our own first-party endpoints. */
  skipRobots?: boolean
  timeoutMs?: number
  retries?: number
  /**
   * Seconds between requests to this host, where one per second is too
   * slow to be useful. A shop catalogue that serves ten rows a page needs
   * a thousand requests, which at the default rate is twenty minutes and
   * blows the whole run's budget. A JSON endpoint built to be called by a
   * shopfront tolerates a faster, still modest, cadence.
   */
  minIntervalMs?: number
}

function cachePath(url: string) {
  const key = createHash('sha256').update(url).digest('hex')
  return join(CACHE_DIR, `${key}.json`)
}

export async function politeFetch(
  sourceId: string,
  url: string,
  opts: FetchOptions = {},
): Promise<FetchResult> {
  const { maxAgeMs = 60 * 60 * 1000, skipRobots = false, timeoutMs = 45_000, retries = 3 } = opts
  const u = new URL(url)
  mkdirSync(CACHE_DIR, { recursive: true })

  // 1. Disk cache
  const cp = cachePath(url)
  if (maxAgeMs > 0 && existsSync(cp)) {
    try {
      const cached = JSON.parse(readFileSync(cp, 'utf8')) as { at: number; body: string; status: number; hash: string }
      if (Date.now() - cached.at < maxAgeMs) {
        return { ok: true, status: cached.status, body: cached.body, fetchId: null, fromCache: true, contentHash: cached.hash, robotsAllowed: true }
      }
    } catch {
      /* corrupt cache entry — fall through and refetch */
    }
  }

  // 2. Robots
  let robotsAllowed = true
  if (!skipRobots) {
    const policy = await getRobots(u.origin, USER_AGENT)
    robotsAllowed = isAllowed(policy, u.pathname)
    if (!robotsAllowed) {
      const row = await db.insert(schema.fetches).values({
        sourceId, url, httpStatus: null, robotsAllowed: false,
        collectorVersion: COLLECTOR_VERSION,
        error: `Blocked by robots.txt — ${describe(policy)}`,
      }).returning({ id: schema.fetches.id }).get()
      return { ok: false, status: null, body: '', fetchId: row.id, fromCache: false, contentHash: null, robotsAllowed: false, error: 'robots.txt disallows this path' }
    }
  }

  // 3. Fetch with backoff
  let lastError = ''
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(2 ** attempt * 1000)
    await throttle(u.host, opts?.minIntervalMs)
    const started = Date.now()
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, accept: '*/*', 'accept-language': 'en' },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      })
      const body = await res.text()
      const duration = Date.now() - started
      const hash = createHash('sha256').update(body).digest('hex')

      const row = await db.insert(schema.fetches).values({
        sourceId, url, httpStatus: res.status, durationMs: duration,
        contentHash: hash, bytes: body.length, robotsAllowed: true,
        collectorVersion: COLLECTOR_VERSION,
        error: res.ok ? null : `HTTP ${res.status}`,
      }).returning({ id: schema.fetches.id }).get()

      if (!res.ok) {
        lastError = `HTTP ${res.status}`
        // 4xx other than 429 will not improve on retry.
        if (res.status < 500 && res.status !== 429) {
          return { ok: false, status: res.status, body, fetchId: row.id, fromCache: false, contentHash: hash, robotsAllowed: true, error: lastError }
        }
        continue
      }

      if (maxAgeMs > 0) {
        writeFileSync(cp, JSON.stringify({ at: Date.now(), body, status: res.status, hash }))
      }
      return { ok: true, status: res.status, body, fetchId: row.id, fromCache: false, contentHash: hash, robotsAllowed: true }
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e)
    }
  }

  const row = await db.insert(schema.fetches).values({
    sourceId, url, httpStatus: null, robotsAllowed: true,
    collectorVersion: COLLECTOR_VERSION, error: lastError,
  }).returning({ id: schema.fetches.id }).get()

  return { ok: false, status: null, body: '', fetchId: row.id, fromCache: false, contentHash: null, robotsAllowed: true, error: lastError }
}

export async function fetchJson<T>(sourceId: string, url: string, opts?: FetchOptions): Promise<{ data: T | null; fetchId: number | null; error?: string }> {
  const res = await politeFetch(sourceId, url, opts)
  if (!res.ok) return { data: null, fetchId: res.fetchId, error: res.error }
  try {
    return { data: JSON.parse(res.body) as T, fetchId: res.fetchId }
  } catch (e) {
    return { data: null, fetchId: res.fetchId, error: `JSON parse failed: ${e instanceof Error ? e.message : e}` }
  }
}

/**
 * The same polite fetch, for a document rather than a page.
 *
 * A PDF has to arrive as bytes: decoding it as text first, the way
 * `politeFetch` does, corrupts every byte above 0x7F and leaves the
 * parser a file it cannot open. The ZIMSTAT collector used to work
 * around this by fetching each release twice — once politely for the
 * audit row, and once raw for the bytes — which doubled the load on
 * their server and let the second request skip the robots check.
 *
 * Robots, throttling, retries, the audit row and the disk cache all
 * behave exactly as they do for text.
 */
export async function politeFetchBytes(
  sourceId: string,
  url: string,
  opts: FetchOptions = {},
): Promise<{ ok: boolean; status: number | null; bytes: Uint8Array | null; fetchId: number | null; fromCache: boolean; error?: string }> {
  const { maxAgeMs = 7 * 24 * 60 * 60 * 1000, skipRobots = false, timeoutMs = 90_000, retries = 2 } = opts
  const u = new URL(url)
  mkdirSync(CACHE_DIR, { recursive: true })

  const cp = cachePath(url).replace(/\.json$/, '.bin')
  const meta = cp + '.meta'
  if (maxAgeMs > 0 && existsSync(cp) && existsSync(meta)) {
    try {
      const m = JSON.parse(readFileSync(meta, 'utf8')) as { at: number; status: number }
      if (Date.now() - m.at < maxAgeMs) {
        return { ok: true, status: m.status, bytes: new Uint8Array(readFileSync(cp)), fetchId: null, fromCache: true }
      }
    } catch {
      /* fall through */
    }
  }

  if (!skipRobots) {
    const policy = await getRobots(u.origin, USER_AGENT)
    if (!isAllowed(policy, u.pathname)) {
      const row = await db.insert(schema.fetches).values({
        sourceId, url, httpStatus: null, robotsAllowed: false,
        collectorVersion: COLLECTOR_VERSION,
        error: `Blocked by robots.txt — ${describe(policy)}`,
      }).returning({ id: schema.fetches.id }).get()
      return { ok: false, status: null, bytes: null, fetchId: row.id, fromCache: false, error: 'robots.txt disallows this path' }
    }
  }

  let lastError = ''
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(2 ** attempt * 1000)
    await throttle(u.host, opts.minIntervalMs)
    const started = Date.now()
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, accept: '*/*' },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      })
      const bytes = new Uint8Array(await res.arrayBuffer())
      const hash = createHash('sha256').update(bytes).digest('hex')
      const row = await db.insert(schema.fetches).values({
        sourceId, url, httpStatus: res.status, durationMs: Date.now() - started,
        contentHash: hash, bytes: bytes.length, robotsAllowed: true,
        collectorVersion: COLLECTOR_VERSION,
        error: res.ok ? null : `HTTP ${res.status}`,
      }).returning({ id: schema.fetches.id }).get()

      if (!res.ok) {
        lastError = `HTTP ${res.status}`
        if (res.status < 500 && res.status !== 429) {
          return { ok: false, status: res.status, bytes: null, fetchId: row.id, fromCache: false, error: lastError }
        }
        continue
      }
      if (maxAgeMs > 0) {
        writeFileSync(cp, bytes)
        writeFileSync(meta, JSON.stringify({ at: Date.now(), status: res.status }))
      }
      return { ok: true, status: res.status, bytes, fetchId: row.id, fromCache: false }
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e)
    }
  }

  const row = await db.insert(schema.fetches).values({
    sourceId, url, httpStatus: null, robotsAllowed: true,
    collectorVersion: COLLECTOR_VERSION, error: lastError,
  }).returning({ id: schema.fetches.id }).get()
  return { ok: false, status: null, bytes: null, fetchId: row.id, fromCache: false, error: lastError }
}
