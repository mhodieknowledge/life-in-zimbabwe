/**
 * Pricing a basket the shopper chose.
 *
 * The planner used to apply a fixed basket behind the reader's back: it
 * asked how much they spend on food and then priced a list of sixteen
 * staples they never saw. Someone who does not eat kapenta, or who buys
 * far more bread than the model assumes, had no way to say so.
 *
 * So the basket is now a selection, and this prices whatever is in it.
 * Quantities are the part the shopper cannot reasonably be asked for —
 * nobody knows how many kilograms of onions they get through — so they
 * come from the aisle and the unit, and are stated on screen rather than
 * hidden.
 */
import { getPrice, warmPrices } from './prices'
import { aisleFor, type AisleId } from '../taxonomy/aisles'
import type { SourceRef } from './types'

/**
 * How much of a thing one person gets through in a month.
 *
 * Keyed by aisle and then by the unit the price is quoted in, because a
 * kilogram of mealie-meal and a loaf of bread are both "staples" and
 * nothing sensible can be said about them jointly.
 */
const PER_PERSON: Record<AisleId, Partial<Record<'kg' | 'l' | 'count', number>>> = {
  staples: { kg: 4, l: 1, count: 8 },
  meat: { kg: 2, l: 1, count: 1 },
  tinned: { kg: 0.6, l: 0.6, count: 3 },
  dairy: { kg: 0.5, l: 4, count: 1 },
  produce: { kg: 4, l: 1, count: 4 },
  cooking: { kg: 0.5, l: 1, count: 1 },
  drinks: { kg: 0.2, l: 2, count: 2 },
  /* Household goods scale with people far less than food does — a second
     adult does not double the washing powder. */
  cleaning: { kg: 0.5, l: 0.5, count: 0.5 },
  personal: { kg: 0.25, l: 0.05, count: 1 },
  household: { kg: 0.2, l: 0.2, count: 1 },
  other: { kg: 1, l: 1, count: 1 },
}

/** A flat share on top, for the part of a purchase the household shares. */
const HOUSEHOLD_SHARE: Partial<Record<AisleId, number>> = {
  cleaning: 1,
  personal: 0.5,
  household: 1,
}

export type PickedLine = {
  itemId: string
  name: string
  aisle: AisleId
  quantity: number
  unit: 'kg' | 'l' | 'count'
  unitPrice: number
  monthly: number
  /** True when the quantity is the shopper's own rather than derived. */
  mine: boolean
}

export type PickedBasket = {
  typical: number
  lines: PickedLine[]
  /** Chosen items we could not price, named rather than dropped. */
  unpriced: string[]
  observations: number
  asOf: string | null
  sources: SourceRef[]
}

function unitOf(raw: string | null): 'kg' | 'l' | 'count' {
  if (raw === 'kg' || raw === 'l') return raw
  return 'count'
}

/**
 * Price a chosen basket.
 *
 * `items` carries the name and unit alongside the id so the caller does
 * not have to look them up twice — the picker already has them.
 */
export async function pickedBasketCost(
  items: { itemId: string; name: string; unit: string | null }[],
  adults: number,
  children: number,
  currency = 'USD',
  /**
   * Quantities the shopper set themselves, by item id.
   *
   * The derived figure is a decent guess at what a household gets
   * through and a poor one for anybody who buys differently — nobody
   * eats the average amount of anything. Where the reader has said,
   * their number wins and the line says it was theirs.
   */
  quantities: Record<string, number> = {},
): Promise<PickedBasket | null> {
  if (!items.length) return null

  /* Children eat less than adults but use the same soap; the food aisles
     scale on the lower figure and the rest on heads. */
  const eaters = adults + children * 0.6
  const people = adults + children

  await warmPrices(items.map((i) => i.itemId), { currentEraOnly: true, minConfidence: 0.01 })

  const lines: PickedLine[] = []
  const unpriced: string[] = []
  const sources = new Map<string, SourceRef>()
  let typical = 0
  let observations = 0
  let asOf: string | null = null

  for (const item of items) {
    const aisle = aisleFor(item.name)
    const unit = unitOf(item.unit)

    const hit = await getPrice(item.itemId, {
      currency,
      currentEraOnly: true,
      unit,
      minConfidence: 0.01,
    })
    if (!hit || hit.n <= 0) { unpriced.push(item.name); continue }

    const per = PER_PERSON[aisle][unit] ?? 1
    const scaleBy = HOUSEHOLD_SHARE[aisle] != null ? people : eaters
    const derived = Number((per * scaleBy + (HOUSEHOLD_SHARE[aisle] ?? 0)).toFixed(2))
    const chosen = quantities[item.itemId]
    const mine = Number.isFinite(chosen) && chosen > 0
    const quantity = mine ? Number(chosen.toFixed(2)) : derived
    const monthly = quantity * hit.median

    typical += monthly
    observations += hit.n
    if (!asOf || hit.observedAt > asOf) asOf = hit.observedAt
    for (const s of hit.sources) sources.set(s.id, s)

    lines.push({
      itemId: item.itemId,
      name: item.name,
      aisle,
      quantity,
      unit,
      unitPrice: hit.median,
      monthly: Number(monthly.toFixed(2)),
      mine,
    })
  }

  if (!lines.length) return null

  return {
    typical: Number(typical.toFixed(2)),
    lines,
    unpriced,
    observations,
    asOf,
    sources: [...sources.values()],
  }
}
