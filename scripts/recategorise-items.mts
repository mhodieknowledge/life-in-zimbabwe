/**
 * Put items in the category they belong in.
 *
 * The supermarket collector filed every product under whichever category
 * its source table happened to sit in, so `food-staples` ended up holding
 * bleach, nappies, shoe polish and candles alongside the mealie-meal.
 * That is invisible until you try to show someone a shop, at which point
 * it is one undivided list of eighty-one things.
 *
 * Two signals decide the right category, in this order:
 *
 *  1. The aisle rules, when they match the product name confidently.
 *     These are the same rules the interface groups by, so the stored
 *     category and the shelf a shopper sees cannot drift apart.
 *
 *  2. Failing that, the most specific category any observation of the
 *     item carries. Collectors tag each row as they read it, and the
 *     produce collector tags produce correctly; `food-staples` is the
 *     catch-all the supermarket tables fall back to, so it only wins
 *     when nothing else is on offer.
 *
 * An item the rules cannot place is left exactly where it is. An earlier
 * version sent those to the catch-all instead, which swept three hundred
 * vegetables into staples — the precise failure this script exists to
 * undo.
 *
 * Safe to re-run: it writes only where the category actually changes.
 */
import { db, schema } from '../lib/db'
import { eq, sql } from 'drizzle-orm'
import { aisleFor, AISLE_MAP } from '../lib/taxonomy/aisles'

/** The category collectors fall back to when they have nothing better. */
const CATCH_ALL = 'food-staples'

/** Only the grocery categories were conflated; the rest are correct. */
const IN_SCOPE = new Set([
  'food-staples', 'food-protein', 'food-dairy', 'food-produce',
  'personal-care', 'household-goods',
])

const items = await db
  .select({ id: schema.items.id, name: schema.items.canonicalName, categoryId: schema.items.categoryId })
  .from(schema.items)
  .all()

/* What each item's own observations say it is. */
const observed = await db
  .select({
    itemId: schema.priceObservations.itemId,
    categoryId: schema.priceObservations.categoryId,
    n: sql<number>`count(*)`,
  })
  .from(schema.priceObservations)
  .groupBy(schema.priceObservations.itemId, schema.priceObservations.categoryId)
  .all()

const byItem = new Map<string, { categoryId: string; n: number }[]>()
for (const row of observed) {
  const list = byItem.get(row.itemId)
  const entry = { categoryId: row.categoryId, n: Number(row.n) }
  if (list) list.push(entry)
  else byItem.set(row.itemId, [entry])
}

function fromObservations(itemId: string): string | null {
  const rows = byItem.get(itemId)
  if (!rows?.length) return null
  const specific = rows.filter((r) => r.categoryId && r.categoryId !== CATCH_ALL)
  const pool = specific.length ? specific : rows
  return pool.reduce((a, b) => (b.n > a.n ? b : a)).categoryId ?? null
}

let moved = 0
const summary = new Map<string, number>()

for (const item of items) {
  if (!IN_SCOPE.has(item.categoryId)) continue

  const aisle = AISLE_MAP.get(aisleFor(item.name))
  const target =
    aisle && aisle.id !== 'other'
      ? aisle.categoryId
      : fromObservations(item.id)

  if (!target || target === item.categoryId) continue

  await db.update(schema.items).set({ categoryId: target }).where(eq(schema.items.id, item.id)).run()
  moved++
  const key = `${item.categoryId} → ${target}`
  summary.set(key, (summary.get(key) ?? 0) + 1)
}

for (const [move, n] of [...summary].sort((a, b) => b[1] - a[1])) console.log(`  ${move}: ${n}`)
console.log(`${moved} items recategorised`)
process.exit(0)
