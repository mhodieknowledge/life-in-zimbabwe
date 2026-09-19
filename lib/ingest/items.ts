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

const UNIT_KIND: Record<string, string> = {
  kg: 'mass', l: 'volume', count: 'count', kwh: 'energy', gb: 'count', month: 'duration',
}

export type ResolvedItem = { id: string; categoryId: string; canonicalUnit: string }

const cache = new Map<string, ResolvedItem>()

export async function resolveItem(rawName: string, categoryId: string, unitHint?: string): Promise<ResolvedItem> {
  const clean = canonicalise(rawName)
  const slug = slugify(clean || rawName)
  if (!slug) throw new Error(`Cannot resolve item from empty name: ${JSON.stringify(rawName)}`)

  const cacheKey = `${slug}|${categoryId}`
  const hit = cache.get(cacheKey)
  if (hit) return hit

  const existing = await db.select().from(schema.items).where(eq(schema.items.slug, slug)).get()
  if (existing) {
    const r = { id: existing.id, categoryId: existing.categoryId, canonicalUnit: existing.canonicalUnit }
    cache.set(cacheKey, r)
    return r
  }

  const conv = unitHint ? UNIT_CONVERSIONS[unitHint.toLowerCase()] : undefined
  const canonicalUnit = conv?.unit ?? 'count'

  await db.insert(schema.items)
    .values({
      id: slug,
      categoryId,
      canonicalName: clean || rawName,
      slug,
      unitKind: UNIT_KIND[canonicalUnit] ?? 'count',
      canonicalUnit,
      canonicalQuantity: 1,
      notes: clean !== rawName ? `First seen as: ${rawName}` : null,
    })
    .onConflictDoNothing()
    .run()

  const r = { id: slug, categoryId, canonicalUnit }
  cache.set(cacheKey, r)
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
