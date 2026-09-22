/**
 * The food basket, priced.
 *
 * Extracted so the budget engine and the older household model share one
 * definition of what a household eats and what it costs. The basket itself
 * lives in `household.ts`, which owns the nutritional model; this module
 * owns pricing it.
 */
import { getPrice, warmPrices } from './prices'
import { FOOD_BASKET, foodEquivalence } from './household'
import type { SourceRef } from './types'
import { genericPrice } from '../db/queries'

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
  /**
   * The staples we could not price, named.
   *
   * The warning string already counted them and named three. A caller
   * that wants to ask somebody to go and check them needs the list, not
   * a sentence about the list.
   */
  missing: string[]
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

  /* One round trip for every candidate in the basket, instead of up to
     forty-eight. Against a network database that was the single largest
     cost of rendering a budget. */
  await warmPrices(FOOD_BASKET.flatMap((e) => e.candidates), { currentEraOnly: true, minConfidence: 0.01 })

  const sources = new Map<string, SourceRef>()
  const missing: string[] = []
  let typical = 0
  let priced = 0
  let observations = 0
  let asOf: string | null = null
  let oldest: string | null = null

  for (const entry of FOOD_BASKET) {
    let hit: Awaited<ReturnType<typeof getPrice>> = null
    for (const id of entry.candidates) {
      /* Accept an old price. `confidence` decays with age, so the default
         floor of 0.15 silently discards every supermarket observation
         older than a few months — which is all of them, the source
         updates that page rarely. Staleness is not the same as
         unreliability: it is reported through `freshness` and graded down
         by the budget engine, which is where the reader can see it. A
         real price from last year beats an empty row. */
      const r = await getPrice(id, { currency, currentEraOnly: true, unit: entry.priceUnit, minConfidence: 0.01 })
      if (r && r.n > 0) { hit = r; break }
    }
    /* No branded slug is priced — usually because the source that
       carried that exact brand went quiet. Ask what the kind of thing
       costs instead: any loaf answers "what does bread cost". Same unit
       only, because a per-packet price multiplied by a quantity in
       kilograms is not a cheaper basket, it is a wrong one.

       Without this the basket dropped bread, sugar, rice, milk and eggs
       while the shelf held a hundred and four loaves, and then the
       budget engine multiplied what survived by 1/coverage to make up
       the difference. That scale-up was the platform inventing a number
       to cover its own gap — the one thing it is not allowed to do. */
    let median = hit?.median ?? null
    if (median == null) {
      const generic = await genericPrice(entry.key, entry.priceUnit)
      if (generic) median = generic.median
    }
    if (median == null) { missing.push(entry.label); continue }

    typical += entry.perAdultMonth * eq * multiplier * median
    priced++
    observations += hit?.n ?? 0
    if (hit) {
      if (!asOf || hit.observedAt > asOf) asOf = hit.observedAt
      if (!oldest || hit.observedAt < oldest) oldest = hit.observedAt
      for (const s of hit.sources) sources.set(s.id, s)
    }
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
    missing,
  }
}
