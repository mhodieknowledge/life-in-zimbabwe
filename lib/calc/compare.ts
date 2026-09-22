/**
 * Two cities, one household, side by side.
 *
 * The page this replaces ranked every city cheapest-first for a fixed
 * household. That answers "where is it cheapest", which is a different
 * question from the one people actually arrive with — "should I move
 * from here to there" — and it answers it in the most confident
 * available format, a league table, on top of the platform's least
 * certain data. Rent is roughly two-thirds of any such total and every
 * Zimbabwean rent figure here is a compiled band.
 *
 * So: the reader picks both places, the same household and lifestyle are
 * priced into each, each city runs the whole engine independently, and
 * every line carries two verdicts the reader needs and no ranking ever
 * gave them —
 *
 *   whether the two sides can honestly be set against each other, and
 *   whether the line can differ between cities at all.
 *
 * The second one matters more than it sounds. Most of what this platform
 * holds is national: one electricity tariff, one fuel price, one grocery
 * median. Those lines come out identical in every city, and an identical
 * figure looks exactly like a measured finding of "no difference" unless
 * something says otherwise. Here, something says otherwise.
 */
import { computeBudget, type Budget, type BudgetCategory, type BudgetCategoryId, type CategoryScope, type Lifestyle, type Tenure } from './budget'
import { comparabilityOf, comparabilityReason, overallComparability, type Comparability } from './comparability'
import type { Range } from './range'
import { locations } from '../db/queries'

export type CompareHousehold = {
  adults: number
  children: number
  lifestyle: Lifestyle
  /**
   * How the reader holds their home, applied to BOTH cities.
   *
   * Someone who owns outright or lives with family does not become a
   * tenant by moving, and comparing them on two compiled rental bands
   * answers a question they did not ask. With tenure carried across,
   * the comparison drops the line that cannot differ for them and says
   * so, rather than inventing a difference out of rent neither city
   * would charge them.
   */
  tenure?: Tenure
  /** Rent or bond the reader says they would pay, applied to BOTH. */
  housingMonthly?: number
}

export type CompareLine = {
  id: BudgetCategoryId
  label: string
  a: BudgetCategory | undefined
  b: BudgetCategory | undefined
  major: boolean
  verdict: Comparability
  reason: string
  /**
   * Whether this line can differ between the two cities at all, given
   * what is held. `local` means at least one side was priced for its own
   * city; `national` means both sides are the same figure held once for
   * the whole country; `yours` means the reader supplied it and it
   * travels with them.
   */
  scope: 'local' | 'national' | 'yours'
  /**
   * b − a, at the typical figure. Null whenever the line is not
   * comparable: subtracting a number from a missing one produces a
   * difference that looks like evidence and is not.
   */
  difference: number | null
}

export type CityComparison = {
  a: { cityId: string; name: string; budget: Budget }
  b: { cityId: string; name: string; budget: Budget }
  household: CompareHousehold
  lines: CompareLine[]
  /** Overall, decided by the major lines and softened by the minor ones. */
  verdict: Comparability
  /**
   * Difference in the monthly total, and whether it can be trusted.
   * `null` when any major line is incomparable — a total built from a
   * hole is not a total.
   */
  totalDifference: number | null
  /** Lines excluded from the total difference, named. */
  excluded: string[]
  /** Lines that are the same national figure on both sides, named. */
  national: string[]
  /** Lines that were actually priced city by city, named. */
  local: string[]
  /**
   * How big a monthly gap the underlying bands could produce on their
   * own, from the lines that can actually differ. A difference smaller
   * than this is inside the noise.
   */
  noiseBand: number
  /**
   * Whether the headline difference survives that noise. False means the
   * two cities are not distinguishable on what we hold — which is a real
   * answer, and a different one from "they cost the same".
   */
  decisive: boolean
}

/** The lines worth setting side by side, in the order a month is lived. */
const SHOWN: BudgetCategoryId[] = [
  'housing', 'food', 'transport', 'electricity', 'water', 'internet', 'mobile', 'other',
]

/**
 * One scope for a pair of categories.
 *
 * If either side was priced for its own city the line can move, so it is
 * local even when the other side fell back. A figure the reader entered
 * is theirs in both places and is neither evidence of a difference nor a
 * gap in our data.
 */
function scopeOf(a: BudgetCategory | undefined, b: BudgetCategory | undefined): CompareLine['scope'] {
  const scopes = [a?.scope, b?.scope].filter(Boolean) as CategoryScope[]
  if (scopes.includes('city')) return 'local'
  if (scopes.length && scopes.every((s) => s === 'yours')) return 'yours'
  return 'national'
}

export async function compareCities(
  cityIdA: string,
  cityIdB: string,
  household: CompareHousehold,
): Promise<CityComparison | null> {
  if (cityIdA === cityIdB) return null

  const cities = await locations('city')
  const nameOf = (id: string) => cities.find((c) => c.id === id)?.name
  const nameA = nameOf(cityIdA)
  const nameB = nameOf(cityIdB)
  if (!nameA || !nameB) return null

  /* Identical profile but for the city, so a difference between the two
     results is a difference between the two places and nothing else. */
  const profile = {
    adults: household.adults,
    children: household.children,
    lifestyle: household.lifestyle,
    ...(household.tenure ? { tenure: household.tenure } : {}),
    ...(household.housingMonthly != null ? { housingMonthly: household.housingMonthly } : {}),
  }

  const [budgetA, budgetB] = await Promise.all([
    computeBudget({ ...profile, cityId: cityIdA }),
    computeBudget({ ...profile, cityId: cityIdB }),
  ])

  const lines: CompareLine[] = SHOWN.map((id) => {
    const a = budgetA.categories.find((c) => c.id === id)
    const b = budgetB.categories.find((c) => c.id === id)
    const label = a?.label ?? b?.label ?? id
    const verdict = comparabilityOf(a, b)
    const scope = scopeOf(a, b)
    return {
      id,
      label,
      a,
      b,
      major: a?.major ?? b?.major ?? false,
      verdict,
      scope,
      reason: lineReason(verdict, scope, label, a, b, [nameA, nameB]),
      difference:
        verdict === 'incomparable' || !a || !b
          ? null
          : Number((b.range.typical - a.range.typical).toFixed(2)),
    }
  })

  /* Only lines both cities actually have contribute to the headline
     difference, and the ones left out are named. */
  const usable = lines.filter((l) => l.difference != null)
  const present = lines.filter((l) => l.a || l.b)
  const excluded = lines.filter((l) => l.difference == null).map((l) => l.label)
  const majorHole = lines.some((l) => l.difference == null && l.major)

  const totalDifference = majorHole
    ? null
    : Number(usable.reduce((s, l) => s + (l.difference ?? 0), 0).toFixed(2))

  /* How much of the gap could be the bands rather than the cities.
   *
   * Only the lines that can differ contribute — a national figure is
   * identical on both sides, so whatever uncertainty it carries cancels
   * rather than adding. For each of the rest, half the narrower band:
   * that is roughly how far the typical figure could sit from where we
   * put it before the two stop overlapping.
   *
   * Without this the page needs a made-up cut-off ("within $25 is close
   * enough"), which is a judgement about money rather than about
   * evidence, and it would call two cities apart on a gap of forty
   * dollars built out of rent bands three hundred dollars wide. */
  const noiseBand = Number(
    lines
      .filter((l) => l.scope === 'local' && l.difference != null && l.a && l.b)
      .reduce((s, l) => {
        const wa = l.a!.range.high - l.a!.range.low
        const wb = l.b!.range.high - l.b!.range.low
        return s + Math.min(wa, wb) / 2
      }, 0)
      .toFixed(2),
  )

  return {
    a: { cityId: cityIdA, name: nameA, budget: budgetA },
    b: { cityId: cityIdB, name: nameB, budget: budgetB },
    household,
    lines,
    verdict: overallComparability(present.map((l) => ({ verdict: l.verdict, major: l.major }))),
    totalDifference,
    noiseBand,
    decisive: totalDifference != null && Math.abs(totalDifference) > noiseBand,
    excluded,
    national: present.filter((l) => l.scope === 'national' && l.difference != null).map((l) => l.label),
    local: present.filter((l) => l.scope === 'local').map((l) => l.label),
  }
}

/**
 * Why a line reads the way it does.
 *
 * Scope is the more useful thing to say when there is one, because the
 * reader is looking at two identical numbers and wants to know whether
 * that is a finding.
 */
function lineReason(
  verdict: Comparability,
  scope: CompareLine['scope'],
  label: string,
  a: BudgetCategory | undefined,
  b: BudgetCategory | undefined,
  places: [string, string],
): string {
  if (verdict !== 'incomparable' && scope === 'national') {
    return `One national figure is held for ${label.toLowerCase()}, so it is the same on both sides. That is what we hold, not a finding that the two cities charge alike.`
  }
  if (verdict !== 'incomparable' && scope === 'yours') {
    return `This is your own figure, so it travels with you and does not differ between the two.`
  }
  return comparabilityReason(verdict, label, a, b, places)
}

/** A range as a plain difference, for the "and the band?" question. */
export function rangeGap(a: Range, b: Range): { low: number; high: number } {
  return { low: Number((b.low - a.high).toFixed(2)), high: Number((b.high - a.low).toFixed(2)) }
}
