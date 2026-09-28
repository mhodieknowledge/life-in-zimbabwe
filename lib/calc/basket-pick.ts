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
import { pooledByIds } from '../db/queries'
import { refSources } from '../db/reference'
import { tryConvert } from '../currency'
import { todayISO } from '../today'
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
  /** The product in its pack, `item@pack`, or an older link's item id. */
  itemId: string
  name: string
  aisle: AisleId
  /** How many packs. */
  quantity: number
  /** The base unit the pack is measured in. */
  unit: 'kg' | 'l' | 'count'
  /** The pack, as the shelf label reads: "2 kg", "pack of 4", "" for one of it. */
  pack: string
  /** The price of one pack. */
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
 * Price a chosen basket, by the pack.
 *
 * A basket is bought in packs: a 10 kg bag of mealie-meal, not 12.8 kg
 * of it. Each line is a whole number of the product's pack at what the
 * shops charge for that pack, so the figure is what the till would say.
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
   * How many packs the shopper said, by id.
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

  const [shelf, refs] = await Promise.all([pooledByIds(items.map((i) => i.itemId)), refSources()])
  const refById = new Map(refs.map((s) => [s.id, s]))
  const rate = currency === 'USD' ? 1 : (await tryConvert(1, 'USD', currency, 'official', todayISO()))?.value ?? null
  if (rate == null) return null

  const lines: PickedLine[] = []
  const unpriced: string[] = []
  const sources = new Map<string, SourceRef>()
  let typical = 0
  let observations = 0
  let asOf: string | null = null

  for (const item of items) {
    const p = shelf.get(item.itemId)
    if (!p || !(p.median > 0)) { unpriced.push(item.name); continue }

    const aisle = aisleFor(p.name)
    const unit = unitOf(p.unit)
    const packQty = p.packQty > 0 ? p.packQty : 1

    const per = PER_PERSON[aisle][unit] ?? 1
    const scaleBy = HOUSEHOLD_SHARE[aisle] != null ? people : eaters
    const needed = per * scaleBy + (HOUSEHOLD_SHARE[aisle] ?? 0)
    const derived = Math.max(1, Math.round(needed / packQty))

    const said = quantities[item.itemId]
    const mine = Number.isFinite(said) && said > 0
    const quantity = mine ? Number(said.toFixed(2)) : derived
    const packPrice = p.median * rate
    const monthly = quantity * packPrice

    typical += monthly
    observations += p.sources
    if (p.observedAt && (!asOf || p.observedAt > asOf)) asOf = p.observedAt
    for (const id of p.sourceIds) {
      const s = refById.get(id)
      sources.set(id, s ? { id: s.id, name: s.name, url: s.homepageUrl, kind: s.kind } : { id, name: id, kind: 'unknown' })
    }

    lines.push({
      itemId: item.itemId,
      name: p.name,
      aisle,
      quantity,
      unit,
      pack: p.pack,
      unitPrice: Number(packPrice.toFixed(2)),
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
