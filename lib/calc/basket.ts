/**
 * The food basket, priced.
 *
 * Extracted so the budget engine and the older household model share one
 * definition of what a household eats and what it costs. The basket itself
 * lives in `household.ts`, which owns the nutritional model; this module
 * owns pricing it.
 */
import { getPrice } from './prices'
import { FOOD_BASKET, foodEquivalence } from './household'
import type { SourceRef } from './types'

export type BasketCost = {
  /** Cost of the items we could price. */
  typical: number
  /** How many basket entries had a current price. */
  priced: number
  /** How many entries the basket has in total. */
  total: number
  /** Total underlying observations behind the priced entries. */
  observations: number
  asOf: string | null
  sources: SourceRef[]
  warnings: string[]
}

/**
 * Price the basket for a household.
 *
 * Returns what it could price and says how much of the basket that was,
 * so the caller can decide how to present the gap. It never fills a missing
 * staple with a guess.
 */
export async function foodBasketCost(
  adults: number,
  children: number,
  multiplier: number,
  currency = 'USD',
): Promise<BasketCost | null> {
  const eq = foodEquivalence(adults, children)
  const sources = new Map<string, SourceRef>()
  const missing: string[] = []
  let typical = 0
  let priced = 0
  let observations = 0
  let asOf: string | null = null

  for (const entry of FOOD_BASKET) {
    let hit: Awaited<ReturnType<typeof getPrice>> = null
    for (const id of entry.candidates) {
      const r = await getPrice(id, { currency, currentEraOnly: true, unit: entry.priceUnit })
      if (r && r.n > 0) { hit = r; break }
    }
    if (!hit) { missing.push(entry.label); continue }

    typical += entry.perAdultMonth * eq * multiplier * hit.median
    priced++
    observations += hit.n
    if (!asOf || hit.observedAt > asOf) asOf = hit.observedAt
    for (const s of hit.sources) sources.set(s.id, s)
  }

  if (priced === 0) return null

  return {
    typical: Number(typical.toFixed(2)),
    priced,
    total: FOOD_BASKET.length,
    observations,
    asOf,
    sources: [...sources.values()],
    warnings: missing.length
      ? [`No current price for ${missing.length} staples, including ${missing.slice(0, 3).join(', ')}.`]
      : [],
  }
}
