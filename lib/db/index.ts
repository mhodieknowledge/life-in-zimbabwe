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

export const client = createClient({
  url,
  authToken: process.env.TURSO_AUTH_TOKEN,
})

/**
 * Query counter, for `scripts/bench-rows.mts`.
 *
 * Off unless BENCH_QUERIES=1. Against a remote database each statement is a
 * round trip and each row is bytes on the wire, so these two numbers are the
 * difference between a page that renders and one that times out — worth
 * being able to measure rather than guess.
 */
export const queryStats = { statements: 0, enabled: process.env.BENCH_QUERIES === '1' }

export const db = drizzle(client, {
  schema,
  logger: queryStats.enabled ? { logQuery: () => { queryStats.statements++ } } : undefined,
})
export { schema }

/** True when talking to a hosted database rather than a local file. */
export const isRemote = !url.startsWith('file:')
