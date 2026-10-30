/**
 * Next's page and data cache, kept in Cloudflare D1.
 *
 * OpenNext ships KV and R2 caches. Neither fits the free plan here: R2
 * cannot be switched on without a card, and KV allows 1,000 writes a day
 * — fewer than one collection run rewrites once the per-item data
 * entries (lib/db/snapshot.ts) are counted. D1 allows 100,000 row writes
 * and five million row reads a day, on the database the tag cache
 * already uses.
 *
 * Keys carry the build id, so a deploy never reads an entry written by
 * older code (the NaN-after-deploy problem described in
 * lib/home-data.ts). The deploy script empties the table, so old builds'
 * rows do not accumulate.
 *
 * Pages rendered during the build are not copied into D1. `npm run
 * cf:build` puts them among the Worker's private static assets, and a
 * key D1 has never seen is read from there. That is how a page that
 * reads files at render time (/research) works on a host without a
 * filesystem, and why a fresh deploy costs no writes.
 *
 * Wrapped in OpenNext's regional cache (open-next.config.ts), so most
 * reads are answered by the Cache API in the visitor's region and never
 * reach D1 at all.
 */
import { getCloudflareContext } from '@opennextjs/cloudflare'
import buildCache from '@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache'
import type { CacheEntryType, CacheValue, IncrementalCache, WithLastModified } from '@opennextjs/aws/types/overrides.js'

export const BINDING_NAME = 'NEXT_TAG_CACHE_D1'

/* D1 refuses a row over 2 MB. A page that large is a bug worth hearing
   about, not something to cache. */
const MAX_BYTES = 1_900_000

const CREATE = 'CREATE TABLE IF NOT EXISTS next_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, last_modified INTEGER NOT NULL)'

function key(k: string, cacheType?: CacheEntryType): string {
  return `${process.env.OPEN_NEXT_BUILD_ID ?? 'no-build-id'}/${cacheType ?? 'cache'}/${k}`
}

/* The part of Workers' D1 binding used here, so the app's type check
   does not need the whole Workers runtime's types. */
interface D1Statement {
  bind(...values: unknown[]): D1Statement
  first<T>(): Promise<T | null>
  run(): Promise<unknown>
}
interface D1Database {
  prepare(sql: string): D1Statement
  exec(sql: string): Promise<unknown>
}

function d1(): D1Database | undefined {
  return (getCloudflareContext().env as Record<string, unknown>)[BINDING_NAME] as D1Database | undefined
}

/* The deploy script creates the table; this covers a database made by
   hand, or emptied with DROP, without taking the site down. */
async function withTable<T>(db: D1Database, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (e) {
    if (!String(e).includes('no such table')) throw e
    await db.exec(CREATE)
    return run()
  }
}

class D1IncrementalCache implements IncrementalCache {
  readonly name = 'zimindex-d1-incremental-cache'

  async get<CacheType extends CacheEntryType = 'cache'>(
    k: string,
    cacheType?: CacheType,
  ): Promise<WithLastModified<CacheValue<CacheType>> | null> {
    const db = d1()
    if (!db) return null
    try {
      const row = await withTable(db, () =>
        db
          .prepare('SELECT value, last_modified FROM next_cache WHERE key = ?')
          .bind(key(k, cacheType))
          .first<{ value: string; last_modified: number }>(),
      )
      if (!row) return cacheType === 'composable' ? null : buildCache.get(k, cacheType)
      return { value: JSON.parse(row.value), lastModified: row.last_modified }
    } catch (e) {
      console.error(`[cache] get ${k}: ${e instanceof Error ? e.message : String(e)}`)
      return null
    }
  }

  async set<CacheType extends CacheEntryType = 'cache'>(
    k: string,
    value: CacheValue<CacheType>,
    cacheType?: CacheType,
  ): Promise<void> {
    const db = d1()
    if (!db) return
    const body = JSON.stringify(value)
    if (body.length > MAX_BYTES) {
      console.warn(`[cache] not caching ${k}: ${body.length} bytes is over D1's row limit`)
      return
    }
    try {
      await withTable(db, () =>
        db
          .prepare('INSERT OR REPLACE INTO next_cache (key, value, last_modified) VALUES (?, ?, ?)')
          // Date.now() on Workers is the time of the last I/O, which is close enough here.
          .bind(key(k, cacheType), body, Date.now())
          .run(),
      )
    } catch (e) {
      console.error(`[cache] set ${k}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  async delete(k: string): Promise<void> {
    const db = d1()
    if (!db) return
    try {
      await db.prepare('DELETE FROM next_cache WHERE key = ?').bind(key(k, 'cache')).run()
    } catch (e) {
      console.error(`[cache] delete ${k}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
}

export default new D1IncrementalCache()
