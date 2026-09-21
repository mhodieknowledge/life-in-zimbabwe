/**
 * What a price change actually costs a household.
 *
 * "Tomatoes ↓10.7%" is a fact about tomatoes. It is not information
 * about your month, and a front page made of them reads as a ticker
 * rather than a product. The question a reader has is the next one: does
 * that matter to me?
 *
 * For the staples in the food basket it can be answered by arithmetic
 * rather than by adjective. The basket already says how much of each
 * thing a household of a given size eats in a month; the mover already
 * carries the old price and the new one in the same unit. Multiply the
 * two and the answer is a figure in dollars a month, derived entirely
 * from things already computed elsewhere.
 *
 * Where the item is not in the basket — a bottle of gin, a licence fee,
 * a mobile bundle — this returns null and the card says nothing rather
 * than something. An interpretation we cannot derive is not offered.
 */
import { FOOD_BASKET, foodEquivalence } from './household'
import type { Mover } from '../db/queries'

export type BasketImpact = {
  /** Basket entry the mover matched, e.g. "Mealie meal". */
  label: string
  /** How much of it this household buys a month. */
  quantity: number
  /** The unit that quantity is in, as a person would say it. */
  unit: string
  /**
   * Change in monthly spend on this one item, in the mover's currency.
   * Negative means the household pays less than it did.
   */
  monthlyDelta: number
}

/** Basket entry for an item id, if it is one of the staples we price. */
function entryFor(itemId: string) {
  return FOOD_BASKET.find((e) => e.candidates.includes(itemId)) ?? null
}

/**
 * The monthly cost of a move, for one household.
 *
 * `adults` and `children` are whatever the reader has told us, or the
 * reference household when they have told us nothing — the caller decides
 * which, and must label the result accordingly.
 */
export function basketImpact(mover: Mover, adults: number, children: number): BasketImpact | null {
  const entry = entryFor(mover.itemId)
  if (!entry) return null

  /* The mover's prices are per normalised unit; the basket's quantity is
     in the same unit. If the observation was never normalised the two are
     not comparable and no claim is made. */
  if (mover.unit !== entry.priceUnit) return null

  const quantity = entry.perAdultMonth * foodEquivalence(adults, children)
  const delta = (mover.current - mover.previous) * quantity

  /* Under a cent a month is not a change anybody budgets around, and
     rounding it to "US$0.00 a month" makes the platform look broken. */
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.01) return null

  return {
    label: entry.label,
    quantity: Number(quantity.toFixed(1)),
    unit: entry.unit,
    monthlyDelta: Number(delta.toFixed(2)),
  }
}
