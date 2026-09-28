/**
 * Item resolution.
 *
 * Sources name the same thing many ways ("Bread Lobels", "Lobels bread",
 * "Bread - Lobels 700g"). We resolve to a canonical item, creating one when
 * the name is genuinely new, and keep the raw name on the observation so
 * nothing is lost.
 */
import { db, schema } from '../db'
import { eq } from 'drizzle-orm'
import { UNIT_CONVERSIONS } from '../../data/reference'

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80)
}

/** Strip packaging noise so "Bath soap Geisha 225g" and "Geisha bath soap" converge. */
export function canonicalise(raw: string): string {
  return raw
    // Source tables wrap cell text, so names arrive with embedded newlines.
    .replace(/\s+/g, ' ')
    .replace(/\b\d+(\.\d+)?\s*(kg|g|ml|l|litres?|units?|pack|packet|ea)\b/gi, '')
    .replace(/[()]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * Names that are the same thing.
 *
 * Zimbabwe sells two road fuels. The sources between them call those two
 * things five names — "Petrol", "Blend Petrol", "Blend Petrol E10",
 * "Diesel", "Diesel 50" — and each name became its own catalogue entry at
 * an identical price, so the fuel shelf listed five products where a
 * driver has two choices. The blend ratio changes by statutory
 * instrument; it is a specification of the petrol, not a different fuel.
 *
 * Keyed by slug, so it applies however a source capitalises or spaces it.
 */
const ITEM_ALIASES: Record<string, string> = {
  'blend-petrol': 'petrol',
  'blend-petrol-e10': 'petrol',
  'blend-petrol-e20': 'petrol',
  'petrol-blend': 'petrol',
  'unleaded-petrol': 'petrol',
  'diesel-50': 'diesel',
  'low-sulphur-diesel': 'diesel',
  'diesel-500': 'diesel',
}

const UNIT_KIND: Record<string, string> = {
  kg: 'mass', l: 'volume', count: 'count', kwh: 'energy', gb: 'count', month: 'duration',
}

export type ResolvedItem = { id: string; categoryId: string; canonicalUnit: string }

const cache = new Map<string, ResolvedItem>()

/* Every item, by slug, read once per collection run instead of once per
   name: a shop crawl resolves thousands of names, and each lookup was a
   round trip to the database. */
let bySlug: Map<string, ResolvedItem> | null = null

export async function preloadItems(): Promise<number> {
  const rows = await db
    .select({ id: schema.items.id, slug: schema.items.slug, categoryId: schema.items.categoryId, canonicalUnit: schema.items.canonicalUnit })
    .from(schema.items)
    .all()
  bySlug = new Map(rows.map((r) => [r.slug, { id: r.id, categoryId: r.categoryId, canonicalUnit: r.canonicalUnit }]))
  return rows.length
}

/* New items in a bulk collection run (lib/ingest/write.ts). Saving each
   as it is met cost a round trip per product: nothing against a database
   that already knows the catalogue, but filling an empty one took a
   quarter of a second a product, and the ten-thousand-product shop crawl
   ran out of time a tenth of the way through. Queued, they go in a
   hundred at a time, just before the observations that name them. */
let pendingItems: (typeof schema.items.$inferInsert)[] | null = null

export function queueNewItems(on: boolean): void {
  pendingItems = on ? [] : null
}

/** Save the queued items. On failure the unsaved ones are forgotten everywhere, so they are created again rather than assumed to exist. */
export async function flushNewItems(): Promise<void> {
  if (!pendingItems) return
  try {
    while (pendingItems.length) {
      const chunk = pendingItems.slice(0, 100)
      await db.insert(schema.items).values(chunk).onConflictDoNothing().run()
      pendingItems.splice(0, chunk.length)
    }
  } catch (e) {
    for (const item of pendingItems.splice(0)) {
      bySlug?.delete(item.slug)
      for (const key of cache.keys()) if (key.startsWith(`${item.slug}|`)) cache.delete(key)
    }
    throw e
  }
}

export async function resolveItem(rawName: string, categoryId: string, unitHint?: string): Promise<ResolvedItem> {
  const clean = canonicalise(rawName)
  const slug = slugify(clean || rawName)
  if (!slug) throw new Error(`Cannot resolve item from empty name: ${JSON.stringify(rawName)}`)

  /* A name has to be a name. Table scraping produces cells that are a
     dash, a stray "Up to", or a bare "and above" from a wrapped heading,
     and each of those used to become an item in its own right — the
     transport page led with a product called "-" priced at US$210, and a
     tariff band "201-300" sat on the shelf as though it were a thing to
     buy. Requiring at least one letter throws those away where they are
     created, while keeping the short real names — M2, J&B — that a
     stricter rule would have taken with them. */
  if (!/[a-z]/i.test(slug) || slug.replace(/[^a-z0-9]/gi, '').length < 2) {
    throw new Error(`Refusing a meaningless item name: ${JSON.stringify(rawName)}`)
  }

  const canonical = ITEM_ALIASES[slug] ?? slug
  const cacheKey = `${canonical}|${categoryId}`
  const hit = cache.get(cacheKey)
  if (hit) return hit

  const known = bySlug?.get(canonical)
  if (known) {
    cache.set(cacheKey, known)
    return known
  }

  /* Preloaded, and not in it: new, so there is nothing to look up. */
  const existing = bySlug ? undefined : await db.select().from(schema.items).where(eq(schema.items.slug, canonical)).get()
  if (existing) {
    const r = { id: existing.id, categoryId: existing.categoryId, canonicalUnit: existing.canonicalUnit }
    cache.set(cacheKey, r)
    return r
  }

  const conv = unitHint ? UNIT_CONVERSIONS[unitHint.toLowerCase()] : undefined
  const canonicalUnit = conv?.unit ?? 'count'

  /* An aliased name must not create the item it was meant to merge into,
     so the row is written under the canonical slug and wears the
     canonical name — otherwise "Blend Petrol E10" reappears as its own
     product the first time a source uses that spelling. */
  const name = canonical === slug
    ? (clean || rawName)
    : canonical.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')

  const values = {
    id: canonical,
    categoryId,
    canonicalName: name,
    slug: canonical,
    unitKind: UNIT_KIND[canonicalUnit] ?? 'count',
    canonicalUnit,
    canonicalQuantity: 1,
    notes: clean !== rawName || canonical !== slug ? `First seen as: ${rawName}` : null,
  }
  if (pendingItems) pendingItems.push(values)
  else await db.insert(schema.items).values(values).onConflictDoNothing().run()

  const r = { id: canonical, categoryId, canonicalUnit }
  cache.set(cacheKey, r)
  bySlug?.set(canonical, r)
  return r
}

/**
 * Normalise a raw quantity+unit to the item's canonical unit.
 *
 * When the source stated the pack size (`quantityIsCanonical`), that size is
 * authoritative and the fallback conversion factor is not applied as well.
 */
export function normalise(
  value: number,
  rawUnit: string,
  rawQuantity: number,
  canonicalUnit: string,
  quantityIsCanonical = false,
): { value: number; unit: string } | null {
  if (quantityIsCanonical) {
    if (!(rawQuantity > 0)) return null
    return { value: value / rawQuantity, unit: canonicalUnit }
  }

  const conv = UNIT_CONVERSIONS[rawUnit.toLowerCase()]
  if (!conv || conv.unit !== canonicalUnit) {
    if (rawQuantity > 0 && canonicalUnit !== 'count') return { value: value / rawQuantity, unit: canonicalUnit }
    return null
  }
  const totalUnits = conv.factor * (rawQuantity || 1)
  if (totalUnits <= 0) return null
  return { value: value / totalUnits, unit: canonicalUnit }
}
