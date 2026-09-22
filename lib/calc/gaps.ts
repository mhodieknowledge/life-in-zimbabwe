/**
 * What the platform is actually missing, derived rather than declared.
 *
 * The contribute page used to ask for four things from a hand-written
 * list: rent, supermarket staples, kombi fares, anything outside Harare.
 * Every one of those was true when it was written and a list like that
 * has one guaranteed future — it stops being true and nobody notices,
 * because nothing in the system depends on it. A reader who sends in the
 * Bulawayo rent we have been asking for is thanked by a page still
 * asking for Bulawayo rent.
 *
 * So the asks come from coverage. A city with no observations of its own
 * is a gap because the query says so; an item last priced in a currency
 * that no longer exists is a gap because the dates say so; a category
 * the budget engine declares missing is a gap because the engine says
 * so. When a contribution closes one, the ask disappears on the next
 * revalidation without anybody editing a file.
 */
import { locations, observationCountsByLocation } from '../db/queries'
import { computeBudget } from './budget'
import { foodBasketCost } from './basket'
import { essentialsCost } from './essentials'

export type Gap = {
  id: string
  /** What to ask for, in the words a contributor would use. */
  label: string
  /** Why it matters, stated as a fact about coverage. */
  why: string
  /**
   * How badly it is needed.
   *
   *   blocking — a budget cannot be completed without it.
   *   thin     — we have something, but not enough to stand on.
   */
  severity: 'blocking' | 'thin'
  /**
   * Pre-fills the report form. `item` lands in the "what was it" box and
   * `city` selects the town, so following an ask puts the contributor in
   * front of a form already describing what was asked for.
   */
  href?: string
}

/**
 * Cities we cannot say anything local about.
 *
 * A place with no observations of its own is priced entirely out of
 * national figures, which is exactly the failure the compare page had to
 * start labelling. Naming those cities here is the cheapest route out of
 * it: one person in Gweru with a till slip fixes Gweru.
 */
async function cityGaps(): Promise<Gap[]> {
  const cities = (await locations('city')).filter((c) => c.isMajor)
  const counts = await observationCountsByLocation()

  return cities
    .map((c) => ({ city: c, n: counts.get(c.id) ?? 0 }))
    .filter((x) => x.n < 5)
    .sort((a, b) => a.n - b.n)
    .map(({ city, n }) => ({
      id: `city:${city.id}`,
      label: `Any price at all in ${city.name}`,
      why:
        n === 0
          ? `Not one price has ever been recorded here, so every figure we show for ${city.name} is a national average wearing its name.`
          : `Only ${n} price${n === 1 ? '' : 's'} ${n === 1 ? 'is' : 'are'} recorded here, which is not enough to tell ${city.name} apart from anywhere else.`,
      severity: n === 0 ? ('blocking' as const) : ('thin' as const),
      href: `/contribute?city=${city.id}`,
    }))
}

/**
 * Whole categories no budget can include.
 *
 * Asked of the engine rather than listed, because the engine is what
 * decides whether a category is missing and it already has to be right
 * about that — every total on the site depends on it.
 */
/**
 * A missing category, as a thing somebody could actually go and report.
 *
 * "Water" is a category. "Your municipal water bill" is an errand.
 */
const ASK_FOR: Record<string, string> = {
  water: 'Your municipal water bill',
  internet: 'Your home internet package, per month',
  transport: 'A kombi fare you paid',
  housing: 'Rent on a place you know',
}

async function categoryGaps(): Promise<Gap[]> {
  const budget = await computeBudget({
    cityId: 'harare-city',
    adults: 2,
    children: 2,
    lifestyle: 'balanced',
  })

  return budget.completeness.missing.map((m) => ({
    id: `category:${m.id}`,
    label: ASK_FOR[m.id] ?? m.label,
    why: m.why,
    severity: m.major ? ('blocking' as const) : ('thin' as const),
    href: `/contribute?item=${encodeURIComponent(ASK_FOR[m.id] ?? m.label)}`,
  }))
}

/**
 * Staples a household budget needs and cannot price.
 *
 * Asked of the baskets rather than of the items table. The table's
 * answer to "what is stale" is dominated by things no shopper can
 * report — retired mobile bundles named "1150MB", brand variants nobody
 * recognises — sorted by a date that is null for most of them. The
 * baskets know which entries a real monthly budget tried to price and
 * came up empty on, which is the same question asked usefully.
 */
async function basketGaps(): Promise<Gap[]> {
  const [food, essentials] = await Promise.all([
    foodBasketCost(2, 2, 1),
    essentialsCost(2, 2),
  ])

  const out: Gap[] = []

  for (const label of food?.missing ?? []) {
    out.push({
      id: `staple:${label}`,
      label,
      why: 'In the standard food basket, with no current price. Every food figure on the site is short of it.',
      severity: 'blocking',
      href: `/contribute?item=${encodeURIComponent(label)}`,
    })
  }

  for (const label of essentials?.missing ?? []) {
    out.push({
      id: `essential:${label}`,
      label,
      why: 'In the washing and bathroom basket, with no current price.',
      severity: 'thin',
      href: `/contribute?item=${encodeURIComponent(label)}`,
    })
  }

  return out
}

/**
 * The asks, worst first and trimmed to a readable handful.
 *
 * Nine cities with no prices is nine true statements and one unusable
 * page, so each kind of gap is capped. A contributor needs somewhere to
 * start, not an inventory.
 */
export async function coverageGaps(limit = 8): Promise<Gap[]> {
  const [cats, cities, staples] = await Promise.all([
    categoryGaps(),
    cityGaps(),
    basketGaps(),
  ])

  const rank = (g: Gap) => (g.severity === 'blocking' ? 0 : 1)
  const take = <T,>(xs: T[], n: number) => xs.slice(0, n)

  return [
    ...take(staples.filter((g) => g.severity === 'blocking'), 3),
    ...take(cities, 3),
    ...take(cats, 2),
    ...take(staples.filter((g) => g.severity !== 'blocking'), 2),
  ]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, limit)
}

/**
 * How many cities we can say nothing local about, for the line that
 * explains why the list looks the way it does.
 */
export async function localCoverage(): Promise<{ withPrices: number; total: number }> {
  const cities = (await locations('city')).filter((c) => c.isMajor)
  const counts = await observationCountsByLocation()
  return {
    withPrices: cities.filter((c) => (counts.get(c.id) ?? 0) > 0).length,
    total: cities.length,
  }
}
