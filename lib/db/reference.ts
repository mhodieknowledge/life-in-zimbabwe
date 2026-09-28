/**
 * Reference-data cache.
 *
 * Categories, locations, retailers, sources and exchange rates are small,
 * slow-moving tables that the rest of the code reads constantly — often to
 * build an id→name `Map` that is thrown away at the end of the request.
 *
 * On a local SQLite file that cost little. Against a remote database every
 * one of those reads is a network round trip, so they are memoised here,
 * along with the derived views built on the price table (the pooled shelf,
 * per-item observations).
 *
 * What is deliberately NOT cached: contributions, sessions and anything a
 * moderator is looking at. Moderation writes that change a price empty the
 * cache, because a stale price is the one thing this product must never
 * show.
 *
 * How long an entry lives.
 *
 * It was thirty seconds, set when nothing told the web process that new
 * data had arrived, so the only way to be current was to keep asking.
 * Now the collector scheduler calls `/api/revalidate` after every run and
 * that empties this cache, so the TTL is only the backstop for writes
 * nothing announced — a manual script, a hand edit. Ten minutes by
 * default, `DATA_CACHE_TTL_MS` to change it.
 *
 * The data changes a few times a day. Re-reading it every thirty seconds
 * cost every page a full set of queries for nothing, and against a hosted
 * database that bills per row scanned it was spending read quota to
 * re-learn what was already known.
 */
import { db, schema, isRemote } from './index'
import { eq } from 'drizzle-orm'
import { envPositiveInt } from '../env'
import { sharedCache } from './snapshot'

/* On a hosted database the heavy lifting is done by the shared cache
   (lib/db/snapshot.ts), which one revalidation clears for every instance;
   this per-instance copy only saves a trip to it, so it is kept short
   enough that no instance trails a collection by more than a minute. */
const TTL_MS = envPositiveInt('DATA_CACHE_TTL_MS', isRemote ? 60_000 : 10 * 60_000)

/** Past this many entries, expired ones are swept and then the oldest go. */
const MAX_ENTRIES = 20_000

type Entry<T> = { value: Promise<T>; at: number; refreshing?: boolean }
const cache = new Map<string, Entry<unknown>>()

/**
 * The promise is stored, not the value, so twenty callers arriving
 * together share one query instead of each starting their own. A failed
 * load is dropped rather than cached, so the next caller tries again.
 *
 * An entry past its TTL is still served, once, while a fresh one is
 * loaded behind it. Nothing told us the data changed — a change we are
 * told about empties the cache outright — so the old value is as good as
 * any, and the reader who happened to arrive at the eleventh minute does
 * not wait a second for the pooled shelf to be rebuilt.
 */
function cached<T>(key: string, ttl: number, load: () => Promise<T> | T): Promise<T> {
  const hit = cache.get(key) as Entry<T> | undefined
  const now = Date.now()
  if (hit && now - hit.at < ttl) return hit.value
  if (hit) {
    if (!hit.refreshing) {
      hit.refreshing = true
      const next = Promise.resolve().then(load)
      next.then(
        () => {
          if (cache.get(key) === hit) cache.set(key, { value: next, at: Date.now() })
        },
        () => {
          hit.refreshing = false
        },
      )
    }
    return hit.value
  }

  const value = Promise.resolve().then(load)
  cache.set(key, { value, at: now })
  value.catch(() => {
    if (cache.get(key)?.value === value) cache.delete(key)
  })
  if (cache.size > MAX_ENTRIES) sweep(now)
  return value
}

function sweep(now: number) {
  for (const [k, e] of cache) if (now - e.at >= TTL_MS) cache.delete(k)
  /* Map iterates in insertion order, so what is left over the cap is
     dropped oldest first. */
  let excess = cache.size - MAX_ENTRIES
  for (const k of cache.keys()) {
    if (excess-- <= 0) break
    cache.delete(k)
  }
}

export async function memo<T>(key: string, load: () => Promise<T> | T): Promise<T> {
  return cached(key, TTL_MS, load)
}

/**
 * Memoise a derived value.
 *
 * Exists for work that is repeated within a single render: four household
 * archetypes on a city page price the same eighteen basket items, and five
 * comparison columns price them again. The inputs are identical each time,
 * so the second through twentieth lookups are pure waste.
 *
 * It shares the reference cache's lifetime and, more to the point, its
 * invalidation: a price is the thing this product must not get wrong, and
 * what keeps it right is that every collector run empties this cache.
 */
export async function memoShort<T>(key: string, load: () => Promise<T> | T): Promise<T> {
  return cached(`s:${key}`, TTL_MS, load)
}

/** Drop everything. Called by `/api/revalidate` after ingestion, by admin writes, and by tests. */
export function clearReferenceCache() {
  cache.clear()
}

const loadCategories = sharedCache('categories', async () => await db.select().from(schema.categories).all())
export async function refCategories() {
  return await memo('categories', loadCategories)
}

export async function refCategoryMap() {
  return await memo('categoryMap', async () => new Map((await refCategories()).map((c) => [c.id, c])))
}

const loadLocations = sharedCache('locations', async () => await db.select().from(schema.locations).all())
export async function refLocations() {
  return await memo('locations', loadLocations)
}

export async function refLocationMap() {
  return await memo('locationMap', async () => new Map((await refLocations()).map((l) => [l.id, l])))
}

const loadRetailers = sharedCache('retailers', async () => await db.select().from(schema.retailers).all())
export async function refRetailers() {
  return await memo('retailers', loadRetailers)
}

export async function refRetailerNames() {
  return await memo('retailerNames', async () => new Map((await refRetailers()).map((r) => [r.id, r.name])))
}

const loadSources = sharedCache('sources', async () => await db.select().from(schema.sources).all())
export async function refSources() {
  return await memo('sources', loadSources)
}

export async function refSourceMap() {
  return await memo('sourceMap', async () => new Map((await refSources()).map((s) => [s.id, s])))
}

/**
 * Every exchange rate we hold. Ten rows today, and conversion needs to scan
 * them by (base, quote, basis, date) — cheaper to hold the table than to
 * issue two scoped queries per conversion, which is what a household cost
 * used to do for every line.
 */
const loadRates = sharedCache('rates', async () =>
  await db.select().from(schema.exchangeRates).orderBy(schema.exchangeRates.observedAt).all(),
)
export async function refRates() {
  return await memo('rates', loadRates)
}

/**
 * One item with its category, for price lookups.
 *
 * Memoised per id rather than loading all 1,400-odd items: a household cost
 * touches eighteen of them, and pulling the whole table to find eighteen
 * rows is the pattern this module exists to end.
 */
export async function refItem(id: string) {
  return await memo(`item:${id}`, async () => {
    const item = await db.select().from(schema.items).where(eq(schema.items.id, id)).get()
    if (!item) return null
    const category = (await refCategoryMap()).get(item.categoryId) ?? null
    return { item, category }
  })
}
