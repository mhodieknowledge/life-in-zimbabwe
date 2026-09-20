/**
 * Currency and rate basis.
 *
 * The defining mechanic of the platform. On 18 September 2026 one USD was
 * worth 26.65 ZiG officially and 40.00 in cash — a ~50% spread. A figure
 * without a named basis is therefore not a fact, and this module refuses to
 * produce one.
 */
import { refRates } from '../db/reference'


export const RATE_BASES = [
  'official',
  /* The band a bank may actually deal inside, either side of the middle
     rate. The Reserve Bank publishes all three; only the middle one used
     to be collected, so the spread a person meets at a counter was
     invisible. */
  'official_bid',
  'official_ask',
  'interbank_max',
  'informal_low',
  'informal_high',
  'cash',
  'retailer',
] as const

export type RateBasis = (typeof RATE_BASES)[number]

export const BASIS_LABELS: Record<RateBasis, string> = {
  official: 'Official (RBZ)',
  official_bid: 'Official buying rate',
  official_ask: 'Official selling rate',
  interbank_max: 'Maximum business rate',
  informal_low: 'Informal (low)',
  informal_high: 'Informal (high)',
  cash: 'Cash rate',
  retailer: 'Shop till rate',
}

export const BASIS_DESCRIPTIONS: Record<RateBasis, string> = {
  official:
    'The rate published by the Reserve Bank of Zimbabwe. Used for bank transfers and formal-sector salaries.',
  official_bid:
    'What a bank pays you for a US dollar, at the bottom of the official band.',
  official_ask:
    'What a bank charges you for a US dollar, at the top of the official band.',
  interbank_max:
    'The maximum rate businesses may legally apply. Formal retailers price at or below this.',
  informal_low:
    'The lower end of street-market rates. Most households transact somewhere in the informal band.',
  informal_high:
    'The upper end of street-market rates.',
  cash:
    'The premium rate paid for physical USD cash. Typically the furthest from the official rate, and the reality for many informal traders.',
  retailer:
    "An individual retailer's own till rate, which they publish and may change without notice.",
}

export type Money = {
  value: number
  currency: string
  /** Named whenever a conversion occurred. */
  basis?: RateBasis
  /** The rate actually applied, for inspection. */
  rate?: number
  /** Date of the rate used. */
  rateDate?: string
  eraCrossed?: boolean
}

export class RateUnavailableError extends Error {
  constructor(
    public from: string,
    public to: string,
    public basis: RateBasis,
    public at: string,
  ) {
    super(
      `No ${BASIS_LABELS[basis]} rate available for ${from}→${to} on or before ${at}. ` +
        `Refusing to convert rather than substituting a different basis.`,
    )
    this.name = 'RateUnavailableError'
  }
}

/** ZWL→ZiG redenomination, 5 April 2024. */
export const REDENOMINATION = { date: '2024-04-05', zwlPerZig: 2498.72 }

export type RateRow = { rate: number; observedAt: string; basis: string; sourceId: string }

/** Most recent rate on or before `at` for the requested basis. No fallback. */
export async function lookupRate(
  base: string,
  quote: string,
  basis: RateBasis,
  at: string,
  retailerId?: string,
): Promise<RateRow | null> {
  /*
   * Scanned in memory rather than queried. The table is a few dozen rows,
   * and a household cost converts once per line while ingestion converts
   * once per observation — at two scoped queries each (direct then inverse)
   * that was the single largest source of round trips in the app.
   */
  const rows = await refRates()
  let best: RateRow | null = null
  for (const r of rows) {
    if (r.base !== base || r.quote !== quote || r.basis !== basis) continue
    if (r.observedAt > at) continue
    if (retailerId != null && r.retailerId !== retailerId) continue
    // The rate in force on the observation date is the newest at or before it.
    if (!best || r.observedAt > best.observedAt) {
      best = { rate: r.rate, observedAt: r.observedAt, basis: r.basis, sourceId: r.sourceId }
    }
  }
  return best
}


/**
 * Convert between currencies at an explicitly named basis.
 *
 * Rules (methodology B2):
 *  - the basis is always named; there is no hidden default;
 *  - the rate in force on the observation date is used, not today's;
 *  - if no rate exists for that basis on that date, we throw rather than
 *    silently substituting another basis.
 */
export async function convert(
  amount: number,
  from: string,
  to: string,
  basis: RateBasis,
  at: string,
  retailerId?: string,
): Promise<Money> {
  if (from === to) return { value: amount, currency: to }

  // Historical ZWL values convert through the documented redenomination.
  if (from === 'ZWL' && to !== 'ZWL') {
    const inZig = amount / REDENOMINATION.zwlPerZig
    if (to === 'ZWG') {
      return { value: inZig, currency: 'ZWG', eraCrossed: true, rate: 1 / REDENOMINATION.zwlPerZig, rateDate: REDENOMINATION.date }
    }
    const onward = await convert(inZig, 'ZWG', to, basis, at, retailerId)
    return { ...onward, eraCrossed: true }
  }

  const direct = await lookupRate(from, to, basis, at, retailerId)
  if (direct) {
    return { value: amount * direct.rate, currency: to, basis, rate: direct.rate, rateDate: direct.observedAt }
  }

  const inverse = await lookupRate(to, from, basis, at, retailerId)
  if (inverse && inverse.rate !== 0) {
    return { value: amount / inverse.rate, currency: to, basis, rate: 1 / inverse.rate, rateDate: inverse.observedAt }
  }

  throw new RateUnavailableError(from, to, basis, at)
}

/** Non-throwing variant for display paths that must degrade gracefully. */
export async function tryConvert(
  amount: number,
  from: string,
  to: string,
  basis: RateBasis,
  at: string,
  retailerId?: string,
): Promise<Money | null> {
  try {
    return await convert(amount, from, to, basis, at, retailerId)
  } catch {
    return null
  }
}

export function formatMoney(m: Money, opts: { decimals?: number; compact?: boolean } = {}): string {
  const { decimals = 2, compact = false } = opts
  const symbol = m.currency === 'USD' ? 'US$' : m.currency === 'ZWG' ? 'ZiG ' : `${m.currency} `
  const n = compact && Math.abs(m.value) >= 1000
    ? new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(m.value)
    : new Intl.NumberFormat('en', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(m.value)
  return `${symbol}${n}`
}

/**
 * The era a series point belongs to, used by charts to decide where to draw
 * a discontinuity.
 *
 * Era follows the CURRENCY, not the date: the US dollar ran continuously
 * through the 2024 redenomination, so a USD series must not be broken at
 * that date. Only the ZWL to ZiG transition is a real discontinuity.
 */
export function seriesEra(currency: string, date: string): 'ZWL' | 'ZWG' | 'USD' {
  if (currency === 'USD') return 'USD'
  if (currency === 'ZWL') return 'ZWL'
  if (currency === 'ZWG') return 'ZWG'
  return date < REDENOMINATION.date ? 'ZWL' : 'ZWG'
}

/** Era for a date in local-currency terms. */
export function eraFor(date: string): 'ZWL' | 'ZWG' {
  return date < REDENOMINATION.date ? 'ZWL' : 'ZWG'
}

export function crossesEra(from: string, to: string): boolean {
  return from < REDENOMINATION.date && to >= REDENOMINATION.date
}
