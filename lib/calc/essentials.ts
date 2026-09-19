/**
 * Washing and bathroom essentials.
 *
 * Soap, washing powder and toothpaste are not food, but they are bought on
 * the same trip and nobody's month works without them. Leaving them out of
 * a "what does living here cost" figure understates it by a real amount,
 * so they get their own small basket that the planner can switch on.
 *
 * It is deliberately short. These are the items we actually hold current
 * prices for; padding the list with plausible-sounding extras we cannot
 * price would make the total look more complete than the evidence is.
 */
import { getPrice, warmPrices } from './prices'
import type { SourceRef } from './types'

export type EssentialEntry = {
  key: string
  label: string
  candidates: string[]
  /** Unit the price is quoted in. */
  priceUnit: 'kg' | 'l' | 'count'
  /** Fixed amount a household gets through in a month, whatever its size. */
  perHouseholdMonth: number
  /** Extra on top of that, per person. */
  perPersonMonth: number
}

export const ESSENTIALS_BASKET: EssentialEntry[] = [
  {
    key: 'washing-powder',
    label: 'Washing powder',
    candidates: ['washing-powder'],
    priceUnit: 'kg',
    perHouseholdMonth: 1,
    perPersonMonth: 0.5,
  },
  {
    key: 'bath-soap',
    label: 'Bath soap',
    candidates: ['bath-soap-sona', 'bath-soap-jade', 'bath-soap-geisha', 'bath-soap'],
    priceUnit: 'kg',
    // Roughly a 250g bar each per month.
    perHouseholdMonth: 0,
    perPersonMonth: 0.25,
  },
  {
    key: 'toothpaste',
    label: 'Toothpaste',
    candidates: ['toothpaste'],
    priceUnit: 'l',
    // A 100ml tube between two people.
    perHouseholdMonth: 0.05,
    perPersonMonth: 0.05,
  },
]

export type EssentialsCost = {
  typical: number
  priced: number
  total: number
  observations: number
  asOf: string | null
  sources: SourceRef[]
  lines: { label: string; monthly: number }[]
  warnings: string[]
}

/**
 * Price the essentials for a household.
 *
 * Children are counted the same as adults here: a child gets through as
 * much soap as anyone, which is not true of food.
 */
export async function essentialsCost(
  adults: number,
  children: number,
  currency = 'USD',
): Promise<EssentialsCost | null> {
  const people = Math.max(1, adults + children)

  await warmPrices(
    ESSENTIALS_BASKET.flatMap((e) => e.candidates),
    { currentEraOnly: true, minConfidence: 0.01 },
  )

  const sources = new Map<string, SourceRef>()
  const lines: { label: string; monthly: number }[] = []
  const missing: string[] = []
  let typical = 0
  let priced = 0
  let observations = 0
  let asOf: string | null = null

  for (const entry of ESSENTIALS_BASKET) {
    let hit: Awaited<ReturnType<typeof getPrice>> = null
    for (const id of entry.candidates) {
      const r = await getPrice(id, {
        currency,
        currentEraOnly: true,
        unit: entry.priceUnit,
        minConfidence: 0.01,
      })
      if (r && r.n > 0) { hit = r; break }
    }
    if (!hit) { missing.push(entry.label); continue }

    const qty = entry.perHouseholdMonth + entry.perPersonMonth * people
    const monthly = qty * hit.median
    typical += monthly
    priced++
    observations += hit.n
    lines.push({ label: entry.label, monthly: Number(monthly.toFixed(2)) })
    if (!asOf || hit.observedAt > asOf) asOf = hit.observedAt
    for (const s of hit.sources) sources.set(s.id, s)
  }

  if (priced === 0) return null

  return {
    typical: Number(typical.toFixed(2)),
    priced,
    total: ESSENTIALS_BASKET.length,
    observations,
    asOf,
    sources: [...sources.values()],
    lines,
    warnings: missing.length ? [`No current price for ${missing.join(', ')}.`] : [],
  }
}
