/**
 * Reference-data cache.
 *
 * Categories, locations, retailers, sources and exchange rates are small,
 * slow-moving tables that the rest of the code reads constantly — often to
 * build an id→name `Map` that is thrown away at the end of the request.
 *
 * On a local SQLite file that cost nothing. Against a remote database every
 * one of those reads is a network round trip, so they are memoised here with
 * a short TTL.
 *
 * What is deliberately NOT cached: price observations, contributions and
 * anything a moderator can change. Those are read fresh every time, because
 * a stale price is the one thing this product must never show.
 *
 * The TTL is short enough that an ingestion run or a source being
 * deactivated is reflected within half a minute, and long enough that a
 * single page render never pays for the same table twice.
 */
import { db, schema } from './index'
import { eq } from 'drizzle-orm'

const TTL_MS = 30_000

type Entry<T> = { value: T; at: number }
const cache = new Map<string, Entry<unknown>>()

export function memo<T>(key: string, load: () => T): T {
  const hit = cache.get(key)
  const now = Date.now()
  if (hit && now - hit.at < TTL_MS) return hit.value as T
  const value = load()
  cache.set(key, { value, at: now })
  return value
}

/**
 * Memoise a derived value for a few seconds.
 *
 * Exists for work that is repeated within a single render: four household
 * archetypes on a city page price the same eighteen basket items, and five
 * comparison columns price them again. The inputs are identical each time,
 * so the second through twentieth lookups are pure waste.
 *
 * The window is deliberately shorter than the reference TTL — this caches a
 * derived price, and a price is the thing this product must not get wrong.
 */
const SHORT_TTL_MS = 5_000

export function memoShort<T>(key: string, load: () => T): T {
  const hit = cache.get(`s:${key}`)
  const now = Date.now()
  if (hit && now - hit.at < SHORT_TTL_MS) return hit.value as T
  const value = load()
  cache.set(`s:${key}`, { value, at: now })
  return value
}

/** Drop everything. Used by ingestion after a write, and by tests. */
export function clearReferenceCache() {
  cache.clear()
}

export function refCategories() {
  return memo('categories', () => db.select().from(schema.categories).all())
}

export function refCategoryMap() {
  return memo('categoryMap', () => new Map(refCategories().map((c) => [c.id, c])))
}

export function refLocations() {
  return memo('locations', () => db.select().from(schema.locations).all())
}

export function refLocationMap() {
  return memo('locationMap', () => new Map(refLocations().map((l) => [l.id, l])))
}

export function refRetailers() {
  return memo('retailers', () => db.select().from(schema.retailers).all())
}

export function refRetailerNames() {
  return memo('retailerNames', () => new Map(refRetailers().map((r) => [r.id, r.name])))
}

export function refSources() {
  return memo('sources', () => db.select().from(schema.sources).all())
}

export function refSourceMap() {
  return memo('sourceMap', () => new Map(refSources().map((s) => [s.id, s])))
}

/**
 * Every exchange rate we hold. Ten rows today, and conversion needs to scan
 * them by (base, quote, basis, date) — cheaper to hold the table than to
 * issue two scoped queries per conversion, which is what a household cost
 * used to do for every line.
 */
export function refRates() {
  return memo('rates', () =>
    db.select().from(schema.exchangeRates).orderBy(schema.exchangeRates.observedAt).all(),
  )
}

/**
 * One item with its category, for price lookups.
 *
 * Memoised per id rather than loading all 1,400-odd items: a household cost
 * touches eighteen of them, and pulling the whole table to find eighteen
 * rows is the pattern this module exists to end.
 */
export function refItem(id: string) {
  return memo(`item:${id}`, () => {
    const item = db.select().from(schema.items).where(eq(schema.items.id, id)).get()
    if (!item) return null
    const category = refCategoryMap().get(item.categoryId) ?? null
    return { item, category }
  })
}
