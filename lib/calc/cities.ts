/**
 * Which city is cheaper to live in.
 *
 * The question a person actually arrives with — "where can I afford to
 * live?" — was previously answerable only by reading a provincial
 * inflation chart, which tells you how fast prices are rising, not what
 * anything costs. This ranks the cities we can genuinely price, for one
 * ordinary household, and says plainly which ones we cannot.
 *
 * It runs the same budget engine as the planner, so the ranking and the
 * plan can never disagree.
 */
import { computeBudget, type BudgetProfile } from './budget'
import type { Confidence, Range } from './range'
import { locations } from '../db/queries'
import { memo } from '../db/reference'

export type CityCost = {
  cityId: string
  name: string
  /** Monthly total for the reference household. */
  range: Range
  confidence: Confidence
  /** True when rent could not be priced, which dominates any real total. */
  rentMissing: boolean
  /** The rent line on its own, since it is what differs most by city. */
  rent: Range | null
  /** The handful of lines worth showing under a city, in plain labels. */
  breakdown: { label: string; range: Range }[]
}

/**
 * The household the ranking is built on.
 *
 * Two adults and two children on the essentials. Any comparison has to
 * hold the household constant or it is comparing families rather than
 * cities, and this one is stated on the page so the reader knows whose
 * life is being priced.
 *
 * It used to be the "balanced" tier, which quietly put a geyser in every
 * house — the single largest thing on a Zimbabwean electricity bill —
 * along with 5GB of data and twice the spending money. That is a real
 * life, but it is not the ordinary one, and a front page that opens with
 * a figure most families do not recognise is answering somebody else's
 * question. Anyone whose life is more than the basics can say so in the
 * Simulator, where the tiers still exist.
 */
export const REFERENCE_HOUSEHOLD: Omit<BudgetProfile, 'cityId'> = {
  adults: 2,
  children: 2,
  lifestyle: 'essential',
}

export type CityRanking = {
  /** Cities we can price, cheapest first. */
  ranked: CityCost[]
  /** Cities we hold too little for, named rather than quietly dropped. */
  unpriced: { cityId: string; name: string }[]
}

/** The lines a reader actually weighs when choosing a city. */
const SHOWN: string[] = ['housing', 'food', 'transport', 'electricity']

export async function rankCitiesByCost(
  household: Pick<BudgetProfile, 'adults' | 'children' | 'lifestyle'> = REFERENCE_HOUSEHOLD,
): Promise<CityRanking> {
  const key = `city-ranking:${household.adults}:${household.children}:${household.lifestyle}`
  return memo(key, async () => {
    const cities = (await locations('city')).filter((c) => c.isMajor)

    const ranked: CityCost[] = []
    const unpriced: { cityId: string; name: string }[] = []

    for (const city of cities) {
      const budget = await computeBudget({ ...household, cityId: city.id })
      const housing = budget.categories.find((c) => c.id === 'housing')
      const rentMissing = !housing || housing.missing

      /* Without rent the total is not a cost of living, it is a grocery
         bill. Ranking on it would put the cities we know least about at
         the top, which is exactly backwards. */
      if (rentMissing) {
        unpriced.push({ cityId: city.id, name: city.name })
        continue
      }

      ranked.push({
        cityId: city.id,
        name: city.name,
        range: budget.total,
        confidence: budget.confidence,
        rentMissing: false,
        rent: housing.range,
        breakdown: SHOWN.map((id) => budget.categories.find((c) => c.id === id))
          .filter((c): c is NonNullable<typeof c> => c != null && !c.missing)
          .map((c) => ({ label: c.label, range: c.range })),
      })
    }

    ranked.sort((a, b) => a.range.typical - b.range.typical)
    return { ranked, unpriced }
  })
}
