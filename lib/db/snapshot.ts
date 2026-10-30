/**
 * Pre-computed views, for a hosted database.
 *
 * The heavy views — the pooled shelf, each category's medians, the price
 * movers, the trend candidates, the coverage counts — each read most of the
 * price table. On a local file that is milliseconds. On Turso it is billed
 * per row scanned, and on Vercel every cold instance used to scan it again:
 * that is how a site with modest traffic used up 500 million row reads in
 * under a month and was locked out of its own database.
 *
 * So on a hosted database these views are computed by the collector
 * workflow (scripts/build-snapshots.mts), from its own copy of the data,
 * once per collection, and stored one row per view in `snapshots`. A page
 * reads one row — and through Next's data cache, shared by every instance,
 * usually not even that. `/api/revalidate` (tag `data`) drops the cached
 * copies when a new build lands.
 *
 * A view that has no snapshot yet (a new deploy that changed its shape, the
 * hours before the first build) is computed live, once, and stored, so the
 * next reader is cheap again.
 *
 * On a local file none of this applies: the views are computed directly,
 * which is faster than reading them back. DATA_SNAPSHOTS=1 forces snapshot
 * mode anyway, for measuring it.
 */
import { unstable_cache } from 'next/cache'
import { gunzipSync, gzipSync } from 'node:zlib'
import { eq, sql } from 'drizzle-orm'
import { db, isRemote, schema } from './index'
import { describeError } from '../errors'

export function snapshotsEnabled(): boolean {
  const v = process.env.DATA_SNAPSHOTS?.trim()
  if (v === '1') return true
  if (v === '0') return false
  return isRemote
}

/** Gzipped JSON, base64. The pooled shelf is a few megabytes as JSON and a few hundred kilobytes like this. */
export function encodeSnapshot(value: unknown): string {
  return gzipSync(Buffer.from(JSON.stringify(value))).toString('base64')
}

export function decodeSnapshot<T>(raw: string): T {
  return JSON.parse(gunzipSync(Buffer.from(raw, 'base64')).toString('utf8')) as T
}

class SnapshotMissing extends Error {
  name = 'SnapshotMissing'
}

/** "Not built yet" — no row, or no table before the first migration — as opposed to the database failing. */
function isMissing(e: unknown): boolean {
  if (e instanceof SnapshotMissing || (e as Error | undefined)?.name === 'SnapshotMissing') return true
  return /no such table:?\s*snapshots/i.test(describeError(e, 2000))
}

async function readRow(key: string): Promise<string> {
  const row = await db
    .select({ value: schema.snapshots.value })
    .from(schema.snapshots)
    .where(eq(schema.snapshots.key, key))
    .get()
  /* Thrown rather than returned, because the data cache stores whatever
     is returned: a cached "nothing here" would keep a view on its slow
     path for an hour after the build had written it. */
  if (!row) throw new SnapshotMissing(key)
  return row.value
}

/* Shared by every instance. Six hours is only the backstop; the collector
   workflow revalidates the `data` tag after each build. */
const sharedRead = unstable_cache(readRow, ['v1', 'snapshot'], { revalidate: 21600, tags: ['data'] })

async function read(key: string): Promise<string> {
  try {
    return await sharedRead(key)
  } catch (e) {
    /* Outside a Next server — a script, a test — there is no data cache,
       and unstable_cache says so by throwing. Read the row directly. */
    if (!isMissing(e) && /incrementalCache missing/i.test(String(e))) return readRow(key)
    throw e
  }
}

export async function storeSnapshot(key: string, value: unknown): Promise<void> {
  const encoded = encodeSnapshot(value)
  await db
    .insert(schema.snapshots)
    .values({ key, value: encoded })
    .onConflictDoUpdate({
      target: schema.snapshots.key,
      set: { value: encoded, computedAt: sql`(unixepoch())` },
    })
    .run()
}

/** A view, from its snapshot when there is one; computed (and stored) when there is not. */
export async function fromSnapshot<T>(key: string, compute: () => Promise<T>): Promise<T> {
  if (!snapshotsEnabled()) return compute()

  try {
    return decodeSnapshot<T>(await read(key))
  } catch (e) {
    if (!isMissing(e)) {
      /* Anything but "not there yet" is the database failing; computing
         live would fail the same way, and more expensively. */
      throw e
    }
    console.warn(`[snapshot] ${key} not built yet; computing it live`)
  }

  const value = await compute()
  try {
    await storeSnapshot(key, value)
  } catch (e) {
    /* Before the migration that creates the table, or a write refused:
       the reader still gets the value. */
    console.warn(`[snapshot] could not store ${key}: ${describeError(e)}`)
  }
  return value
}

/**
 * A small table or query result, shared by every instance through Next's
 * data cache on a hosted database (tag `data`, revalidated after each
 * collection), and read directly on a local file. For the reference
 * tables every page leans on — rates, categories, sources — which a cold
 * serverless instance would otherwise read from the database afresh.
 */
export function sharedCache<A extends unknown[], T>(
  name: string,
  load: (...args: A) => Promise<T>,
): (...args: A) => Promise<T> {
  /* The arguments are part of the cache key: one entry per item, say. */
  const cached = unstable_cache(load, ['v1', 'shared', name], { revalidate: 21600, tags: ['data'] })
  return async (...args: A) => {
    if (!snapshotsEnabled()) return load(...args)
    try {
      return await cached(...args)
    } catch (e) {
      if (/incrementalCache missing/i.test(String(e))) return load(...args)
      throw e
    }
  }
}
