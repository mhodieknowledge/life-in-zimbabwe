/**
 * Data quality: confidence scoring, freshness, validation, dedupe.
 * Implements docs/planning/03-methodology.md Part A exactly.
 */
import { createHash } from 'node:crypto'

export type SourceKind = 'official' | 'aggregator' | 'retailer' | 'community' | 'editorial'
export type Volatility = 'high' | 'medium' | 'low' | 'static'
export type Method = 'api' | 'scrape' | 'pdf' | 'survey' | 'community' | 'manual'

export const BASE_CONFIDENCE: Record<SourceKind, number> = {
  official: 0.95,
  retailer: 0.85,
  aggregator: 0.75,
  community: 0.45,
  editorial: 0.4,
}

/** Days. A price never silently rots into apparent certainty. */
export const HALF_LIFE_DAYS: Record<Volatility, number> = {
  high: 14,
  medium: 60,
  low: 180,
  static: 730,
}

const METHOD_FACTOR: Record<Method, number> = {
  api: 1.0,
  pdf: 1.0,
  scrape: 0.95,
  survey: 0.9,
  manual: 0.85,
  community: 0.8,
}

export type QualityFlag = {
  code: string
  severity: 'severe' | 'warning' | 'info'
  message: string
}

export function freshnessFactor(ageDays: number, volatility: Volatility): number {
  const hl = HALF_LIFE_DAYS[volatility]
  return Math.max(0.05, Math.pow(0.5, Math.max(0, ageDays) / hl))
}

export function corroborationFactor(nAgreeing: number): number {
  return Math.min(1, 0.6 + 0.2 * Math.max(0, nAgreeing))
}

export function validationPenalty(flags: QualityFlag[]): number {
  return flags.reduce((acc, f) => {
    if (f.severity === 'severe') return acc * 0.5
    if (f.severity === 'warning') return acc * 0.85
    return acc
  }, 1)
}

export function computeConfidence(args: {
  sourceKind: SourceKind
  ageDays: number
  volatility: Volatility
  method: Method
  nAgreeing?: number
  flags?: QualityFlag[]
}): number {
  const c =
    BASE_CONFIDENCE[args.sourceKind] *
    freshnessFactor(args.ageDays, args.volatility) *
    METHOD_FACTOR[args.method] *
    corroborationFactor(args.nAgreeing ?? 1) *
    validationPenalty(args.flags ?? [])
  return Math.max(0, Math.min(1, Number(c.toFixed(4))))
}

export type FreshnessState = 'live' | 'ageing' | 'stale' | 'historical'

export function freshnessState(ageDays: number, volatility: Volatility): FreshnessState {
  const hl = HALF_LIFE_DAYS[volatility]
  if (ageDays <= hl) return 'live'
  if (ageDays <= hl * 2) return 'ageing'
  if (ageDays <= hl * 4) return 'stale'
  return 'historical'
}

export function ageDays(observedAt: string, now = new Date()): number {
  const t = new Date(observedAt + (observedAt.length === 10 ? 'T00:00:00Z' : '')).getTime()
  if (Number.isNaN(t)) return Number.POSITIVE_INFINITY
  return (now.getTime() - t) / 86_400_000
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

/**
 * Plausible price envelopes per canonical unit, in USD.
 *
 * Envelopes are domain-aware because legitimate unit prices vary by orders
 * of magnitude: a per-second voice tariff of USD 0.0007 is normal, while the
 * same figure for a kilogram of food would be an error.
 */
const ENVELOPES: Record<string, { min: number; max: number }> = {
  kg: { min: 0.05, max: 200 },
  l: { min: 0.05, max: 100 },
  count: { min: 0.01, max: 5000 },
  kwh: { min: 0.005, max: 5 },
  gb: { min: 0.05, max: 100 },
  month: { min: 0.5, max: 10_000 },
}

/** Domains whose unit prices are legitimately sub-cent. */
const MICRO_PRICE_DOMAINS = new Set(['communications', 'financial'])

export type ObservationCandidate = {
  valueMin: number
  valueMax: number
  currency: string
  normValueMin?: number | null
  normValueMax?: number | null
  normUnit?: string | null
  observedAt: string
  usdEquivalentMin?: number | null
  /** Used to pick the right plausibility envelope. */
  domain?: string | null
}

export function validate(o: ObservationCandidate): QualityFlag[] {
  const flags: QualityFlag[] = []

  if (!(o.valueMin > 0) || !(o.valueMax > 0)) {
    flags.push({ code: 'non_positive', severity: 'severe', message: 'Price is zero or negative.' })
  }
  if (o.valueMin > o.valueMax) {
    flags.push({
      code: 'range_inverted',
      severity: 'severe',
      message: `Minimum (${o.valueMin}) exceeds maximum (${o.valueMax}). Recorded as published; not silently corrected.`,
    })
  }
  if (o.valueMax > 1e9) {
    flags.push({ code: 'implausible_magnitude', severity: 'severe', message: 'Value exceeds sane bounds.' })
  }

  // Unit plausibility, only where we have a USD-normalised value to judge.
  if (o.normUnit && o.usdEquivalentMin != null) {
    const base = ENVELOPES[o.normUnit]
    const env =
      base && o.domain && MICRO_PRICE_DOMAINS.has(o.domain)
        ? { min: 0.0001, max: base.max }
        : base
    if (env && (o.usdEquivalentMin < env.min || o.usdEquivalentMin > env.max)) {
      flags.push({
        code: 'outside_envelope',
        severity: 'warning',
        message: `USD ${o.usdEquivalentMin.toFixed(2)}/${o.normUnit} is outside the plausible range ${env.min}–${env.max}.`,
      })
    }
  }

  // Currency era coherence — the April 2024 ZWL→ZiG redenomination.
  const d = o.observedAt.slice(0, 10)
  if (o.currency === 'ZWG' && d < '2024-04-05') {
    flags.push({ code: 'era_mismatch', severity: 'severe', message: 'ZiG (ZWG) did not exist before 5 April 2024.' })
  }
  if (o.currency === 'ZWL' && d > '2024-04-05') {
    flags.push({ code: 'era_mismatch', severity: 'warning', message: 'ZWL was replaced by ZiG on 5 April 2024.' })
  }

  return flags
}

/**
 * Modified z-score for outlier detection. Flags, never deletes.
 *
 * Normally scaled by the median absolute deviation. When more than half the
 * values are identical the MAD is zero and the score is undefined — which
 * would silently let an extreme outlier through — so we fall back to the
 * mean absolute deviation with its own consistency constant.
 */
export function outlierScores(values: number[]): number[] {
  if (values.length < 3) return values.map(() => 0)

  const sorted = [...values].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]

  const deviations = values.map((v) => Math.abs(v - median))
  const sortedDev = [...deviations].sort((a, b) => a - b)
  const mad = sortedDev[Math.floor(sortedDev.length / 2)]

  if (mad > 0) {
    return values.map((v) => (0.6745 * (v - median)) / mad)
  }

  const meanAd = deviations.reduce((a, d) => a + d, 0) / deviations.length
  if (meanAd === 0) return values.map(() => 0) // every value identical
  return values.map((v) => (v - median) / (1.253314 * meanAd))
}

export function dedupeHash(parts: {
  itemId: string
  retailerId?: string | null
  locationId?: string | null
  observedAt: string
  value: number
  currency: string
}): string {
  return createHash('sha256')
    .update(
      [
        parts.itemId,
        parts.retailerId ?? '',
        parts.locationId ?? '',
        parts.observedAt.slice(0, 10),
        parts.value.toFixed(4),
        parts.currency,
      ].join('|'),
    )
    .digest('hex')
}

/**
 * Representative value for a set of observations.
 * Median, not mean: Zimbabwean price distributions are right-skewed and a
 * single outlier retailer would drag a mean badly.
 */
export function representative(values: number[]): {
  median: number
  q1: number
  q3: number
  n: number
  thin: boolean
} {
  const s = [...values].sort((a, b) => a - b)
  const q = (p: number) => {
    if (s.length === 0) return 0
    const idx = (s.length - 1) * p
    const lo = Math.floor(idx)
    const hi = Math.ceil(idx)
    return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (idx - lo)
  }
  return { median: q(0.5), q1: q(0.25), q3: q(0.75), n: s.length, thin: s.length < 3 }
}
