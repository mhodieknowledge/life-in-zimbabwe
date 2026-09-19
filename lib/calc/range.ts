/**
 * Ranges and confidence.
 *
 * A cost of living is not a number, it is a band. Two households of the
 * same size in the same suburb do not spend the same, and our data is
 * thinner than the arithmetic implies. Reporting "US$743.22" from eight
 * observations of tomatoes claims a precision nothing here supports.
 *
 * So every category produces a low, a typical and a high, plus a confidence
 * grade that says how much the band should be trusted. The grade is
 * computed from the evidence — how many observations, how recent, how
 * consistent, how local — never asserted.
 */

export type Confidence = 'high' | 'moderate' | 'low' | 'none'

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: 'High confidence',
  moderate: 'Moderate confidence',
  low: 'Low confidence',
  none: 'No data',
}

export type Range = {
  low: number
  typical: number
  high: number
}

/** Evidence behind an estimate, from which a grade is derived. */
export type Evidence = {
  /** How many independent observations the figure rests on. */
  observations: number
  /** Most recent observation date, ISO. */
  asOf: string | null
  /**
   * Relative spread of the underlying observations (high − low) / typical.
   * Wide disagreement between sources lowers confidence even when there
   * are many of them.
   */
  spread?: number
  /** Whether the figure is for the place asked about, or a stand-in. */
  localityMatch?: 'exact' | 'city' | 'national' | 'none'
  /** A published tariff or official statistic outranks a scraped listing. */
  sourceKind?: 'tariff' | 'official' | 'observation' | 'community' | 'editorial' | 'research' | 'listing'
}

const DAY = 86_400_000

function ageInDays(asOf: string | null): number {
  if (!asOf) return Number.POSITIVE_INFINITY
  const t = Date.parse(asOf)
  if (!Number.isFinite(t)) return Number.POSITIVE_INFINITY
  return Math.max(0, (Date.now() - t) / DAY)
}

/**
 * Grade the evidence.
 *
 * A published tariff is high confidence on its own — ZETDC's bands are the
 * price, not a sample of it. Everything else has to earn its grade through
 * volume, recency, agreement and locality.
 */
export function gradeConfidence(e: Evidence): Confidence {
  if (e.observations <= 0 && e.sourceKind !== 'tariff' && e.sourceKind !== 'editorial') return 'none'

  const days = ageInDays(e.asOf)

  // A tariff or official statistic is authoritative while it is current.
  if (e.sourceKind === 'tariff' || e.sourceKind === 'official') {
    return days <= 120 ? 'high' : days <= 400 ? 'moderate' : 'low'
  }

  // Editorial reference ranges are a stand-in for data we do not hold.
  if (e.sourceKind === 'editorial') return 'low'

  /* Asking rents read off listings. Real and current, so better than a
     compiled band — but an asking price is not a rent paid, and a handful
     of listings is not a market, so it is capped at moderate. */
  if (e.sourceKind === 'research') {
    return e.observations >= 5 && days <= 120 ? 'moderate' : 'low'
  }

  let score = 0
  score += e.observations >= 12 ? 2 : e.observations >= 4 ? 1 : 0
  score += days <= 45 ? 2 : days <= 180 ? 1 : 0
  if (e.spread != null) score += e.spread <= 0.35 ? 1 : e.spread >= 1 ? -1 : 0
  if (e.localityMatch === 'exact') score += 1
  else if (e.localityMatch === 'national' || e.localityMatch === 'none') score -= 1
  if (e.sourceKind === 'community') score -= 1

  return score >= 4 ? 'high' : score >= 2 ? 'moderate' : 'low'
}

/** The weaker of two grades, for combining categories into a total. */
export function weakest(a: Confidence, b: Confidence): Confidence {
  const order: Confidence[] = ['none', 'low', 'moderate', 'high']
  return order[Math.min(order.indexOf(a), order.indexOf(b))]
}

/**
 * How wide a band to put around a single figure, given its grade.
 *
 * Used where the underlying observations do not themselves supply a
 * spread — one observation of a bundle price is exact for that bundle, but
 * the household's real spend around it is not.
 */
const BAND: Record<Confidence, number> = {
  high: 0.1,
  moderate: 0.2,
  low: 0.35,
  none: 0,
}

export function bandAround(typical: number, confidence: Confidence): Range {
  const w = BAND[confidence]
  return {
    low: typical * (1 - w),
    typical,
    high: typical * (1 + w),
  }
}

export function addRanges(a: Range, b: Range): Range {
  return { low: a.low + b.low, typical: a.typical + b.typical, high: a.high + b.high }
}

export const ZERO_RANGE: Range = { low: 0, typical: 0, high: 0 }

export function sumRanges(rs: Range[]): Range {
  return rs.reduce(addRanges, ZERO_RANGE)
}

export function scaleRange(r: Range, factor: number): Range {
  return { low: r.low * factor, typical: r.typical * factor, high: r.high * factor }
}

/**
 * Round a figure to a precision the evidence can carry.
 *
 * "US$743.218" is three lies of precision; "about US$750" is the same
 * estimate told honestly. The step grows with the number so small figures
 * stay useful — a $12 internet line should not round to $0 or $50.
 */
export function roundSensibly(v: number): number {
  const a = Math.abs(v)
  if (a === 0) return 0
  if (a < 10) return Math.round(v)
  if (a < 100) return Math.round(v / 5) * 5
  if (a < 1000) return Math.round(v / 10) * 10
  return Math.round(v / 50) * 50
}

export function roundRange(r: Range): Range {
  return {
    low: roundSensibly(r.low),
    typical: roundSensibly(r.typical),
    high: roundSensibly(r.high),
  }
}

/**
 * How a range reads to a person.
 *
 * A band whose ends round to the same figure is not a range worth showing,
 * so it collapses to the single number.
 */
export function formatRange(
  r: Range,
  money: (v: number) => string,
  /** The upper bound without a currency symbol: "US$770–1,350". */
  bare: (v: number) => string = money,
): string {
  const lo = roundSensibly(r.low)
  const hi = roundSensibly(r.high)
  return lo === hi ? money(lo) : `${money(lo)}–${bare(hi)}`
}
