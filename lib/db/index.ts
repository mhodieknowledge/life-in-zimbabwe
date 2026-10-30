/**
 * Database connection.
 *
 * libSQL rather than better-sqlite3, so the same code runs against a local
 * file in development and a hosted Turso database in production. The only
 * difference is the URL.
 *
 * Everything here is async because the remote protocol is. That is the whole
 * reason the query and calculation layers are async too — not a stylistic
 * choice, a property of talking to a database over a network.
 */
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import * as schema from './schema'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * `TURSO_DATABASE_URL` wins when set. Otherwise fall back to a local file,
 * so a fresh clone runs with no configuration and no account.
 */
function resolveUrl(): string {
  const remote = process.env.TURSO_DATABASE_URL?.trim()
  if (remote) return remote

  /* Building for Cloudflare Workers without the database's address: the
     pages go out as holding pages (lib/build-safe.tsx) and the refresh
     after the deploy rebuilds them. Workers have no filesystem, so a
     local file is never the answer there. */
  if (process.env.CF_BUILD === '1') return 'http://database-not-configured.invalid'

  /*
   * A file URL on a read-only, ephemeral filesystem would appear to work and
   * then quietly lose every contribution and collected price. Better to
   * refuse to start than to serve a database that cannot be written to.
   */
  if (process.env.VERCEL) {
    throw new Error(
      'TURSO_DATABASE_URL is not set. Vercel has no persistent filesystem, so a local SQLite file ' +
        'would discard every write. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in the project settings.',
    )
  }

  const path = process.env.DATABASE_PATH ?? './data/life-in-zim.db'
  mkdirSync(dirname(path), { recursive: true })
  return `file:${path}`
}

const url = resolveUrl()
const isFile = url.startsWith('file:')

export const client = createClient({
  url,
  authToken: process.env.TURSO_AUTH_TOKEN,
  /* A local file is shared with the collector process, which writes while
     the site reads. Without a busy timeout a write that lands mid-query
     fails at once with SQLITE_BUSY instead of waiting a few milliseconds
     for the lock. Remote clients ignore this. */
  ...(isFile ? { timeout: 10_000 } : {}),
})

/*
 * Write-ahead logging, for the same reason: readers never wait on a
 * writer and a writer never waits on readers, so a collector committing a
 * thousand prices does not stall a page render. The setting is stored in
 * the database file, so this only does work the first time. Meaningless
 * for a remote database, which manages its own durability.
 */
if (isFile) {
  client.execute('PRAGMA journal_mode = WAL').catch((e) => {
    console.warn(`[db] could not enable WAL: ${e instanceof Error ? e.message : String(e)}`)
  })

  /*
   * A covering index for the current-price views (a category's shelf, the
   * pooled product list): everything those queries read is in it, so
   * SQLite never visits the table — about three times faster over a year
   * of daily readings.
   *
   * Local files only, which is why it is here and not in the schema. On a
   * hosted database those views are read from pre-computed snapshots
   * (lib/db/snapshot.ts), so the index would cost storage and a write per
   * row for nothing. Before the first migration the table does not exist
   * yet; the next start creates it.
   */
  client
    .execute(
      `CREATE INDEX IF NOT EXISTS idx_obs_current ON price_observations
         (category_id, observed_at, currency, confidence, superseded_by, item_id, retailer_id,
          norm_value_min, norm_value_max, value_min, value_max, norm_unit, raw_unit)`,
    )
    .catch(() => {})
}

/**
 * Query counter, for `scripts/bench-rows.mts`.
 *
 * Off unless BENCH_QUERIES=1. Against a remote database each statement is a
 * round trip and each row is bytes on the wire, so these two numbers are the
 * difference between a page that renders and one that times out — worth
 * being able to measure rather than guess.
 */
export const queryStats = { statements: 0, enabled: process.env.BENCH_QUERIES === '1' }

/* LOG_QUERIES=1 prints every statement — the quickest way to see what a
   page costs against a row-metered database, from the host's own logs. */
const logQueries = process.env.LOG_QUERIES === '1'

export const db = drizzle(client, {
  schema,
  logger: queryStats.enabled || logQueries
    ? {
        logQuery: (query: string) => {
          queryStats.statements++
          if (logQueries) console.log(`[sql] ${query.replace(/\s+/g, ' ').slice(0, 300)}`)
        },
      }
    : undefined,
})
export { schema }

/** True when talking to a hosted database rather than a local file. */
export const isRemote = !isFile
