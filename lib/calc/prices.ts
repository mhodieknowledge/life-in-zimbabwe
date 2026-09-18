/**
 * Representative price lookup.
 *
 * Aggregation rule (methodology A4): median of the most recent observation
 * per distinct (retailer, location) inside the freshness window. Median,
 * not mean — Zimbabwean price distributions are right-skewed and one
 * outlier retailer would drag a mean badly.
 */
import { db, schema } from '../db'
import { and, desc, eq, gte, isNull } from 'drizzle-orm'
import { freshnessState, representative, type FreshnessState, type Volatility } from '../quality'
import { tryConvert, REDENOMINATION, type RateBasis } from '../currency'
import type { SourceRef } from './types'

export type PriceLookup = {
  itemId: string
  itemName: string
  categoryId: string
  median: number
  q1: number
  q3: number
  min: number
  max: number
  n: number
  thin: boolean
  currency: string
  unit: string | null
  observedAt: string
  freshness: FreshnessState
  confidence: number
  sources: SourceRef[]
  warnings: string[]
}

const sourceCache = new Map<string, SourceRef>()
function sourceRef(id: string): SourceRef {
  const hit = sourceCache.get(id)
  if (hit) return hit
  const s = db.select().from(schema.sources).where(eq(schema.sources.id, id)).get()
  const ref: SourceRef = s
    ? { id: s.id, name: s.name, url: s.homepageUrl, kind: s.kind }
    : { id, name: id, kind: 'unknown' }
  sourceCache.set(id, ref)
  return ref
}

/**
 * Look up a representative price.
 *
 * `minConfidence` excludes rows the quality layer has penalised, which is
 * how severely-flagged observations stay in the record but out of headline
 * figures.
 */
export function getPrice(
  itemId: string,
  opts: {
    locationId?: string
    currency?: string
    basis?: RateBasis
    at?: string
    minConfidence?: number
    /**
     * Restrict to the current currency era. Household "what does life cost
     * now" figures must set this: a 2021 ZWL price converted forward is a
     * valid historical data point but says nothing about today.
     */
    currentEraOnly?: boolean
    /** Ignore observations older than this many days. */
    maxAgeDays?: number
    /**
     * Required normalised unit. Produce is genuinely sold both by mass and
     * by count (tomatoes per kg, cabbage per head), so a median taken across
     * both is meaningless. When omitted we use the most-observed unit.
     */
    unit?: string
  } = {},
): PriceLookup | null {
  const at = opts.at ?? new Date().toISOString().slice(0, 10)
  const minConfidence = opts.minConfidence ?? 0.15

  const item = db.select().from(schema.items).where(eq(schema.items.id, itemId)).get()
  if (!item) return null

  const category = db.select().from(schema.categories).where(eq(schema.categories.id, item.categoryId)).get()
  const volatility = (category?.volatility ?? 'medium') as Volatility

  const rows = db
    .select()
    .from(schema.priceObservations)
    .where(and(eq(schema.priceObservations.itemId, itemId), isNull(schema.priceObservations.supersededBy)))
    .orderBy(desc(schema.priceObservations.observedAt))
    .all()
    .filter((r) => r.observedAt <= at && r.confidence >= minConfidence)
    .filter((r) => (opts.locationId ? r.locationId === opts.locationId || r.locationId == null : true))
    .filter((r) => (opts.currentEraOnly ? r.observedAt >= REDENOMINATION.date && r.currency !== 'ZWL' : true))
    .filter((r) => {
      if (opts.maxAgeDays == null) return true
      const age = (new Date(at).getTime() - new Date(r.observedAt).getTime()) / 86_400_000
      return age <= opts.maxAgeDays
    })

  if (!rows.length) return null

  // Most recent observation per (retailer, location).
  const latest = new Map<string, (typeof rows)[number]>()
  for (const r of rows) {
    const key = `${r.retailerId ?? '-'}|${r.locationId ?? '-'}`
    const prev = latest.get(key)
    if (!prev || r.observedAt > prev.observedAt) latest.set(key, r)
  }
  const chosen: typeof rows = [...latest.values()]

  // Group by normalised unit and keep one unit's worth of observations.
  const unitCounts = new Map<string, number>()
  for (const r of chosen) {
    const u = r.normUnit ?? r.rawUnit
    unitCounts.set(u, (unitCounts.get(u) ?? 0) + 1)
  }
  const dominantUnit =
    opts.unit && unitCounts.has(opts.unit)
      ? opts.unit
      : [...unitCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]

  // An explicit unit request that we cannot satisfy is a miss, not a
  // silent substitution of a different unit's price.
  if (opts.unit && dominantUnit !== opts.unit) return null

  const unitFiltered = chosen.filter((r) => (r.normUnit ?? r.rawUnit) === dominantUnit)
  if (!unitFiltered.length) return null
  chosen.length = 0
  chosen.push(...unitFiltered)

  const newest = chosen.reduce((a, b) => (a.observedAt > b.observedAt ? a : b))
  const ageDays = (new Date(at).getTime() - new Date(newest.observedAt).getTime()) / 86_400_000
  const fresh = freshnessState(ageDays, volatility)

  const targetCurrency = opts.currency ?? newest.currency
  const basis = opts.basis ?? 'official'
  const warnings: string[] = []

  // Prefer the normalised per-canonical-unit value. The raw value is a pack
  // price ("US$32.50 per 20kg crate"); multiplying that by a kilogram
  // quantity would overstate the cost by the pack size.
  const useNormalised = chosen.every((r) => r.normValueMin != null && r.normValueMax != null)
  const unitLabel = useNormalised ? (newest.normUnit ?? item.canonicalUnit) : `${newest.rawUnit} (as sold)`

  const values: number[] = []
  for (const r of chosen) {
    const raw = useNormalised
      ? ((r.normValueMin ?? 0) + (r.normValueMax ?? 0)) / 2
      : (r.valueMin + r.valueMax) / 2
    if (r.currency === targetCurrency) {
      values.push(raw)
      continue
    }
    const c = tryConvert(raw, r.currency, targetCurrency, basis, r.observedAt)
    if (c) {
      values.push(c.value)
      if (c.eraCrossed) warnings.push(`Some observations were converted across the ${r.currency} era boundary.`)
    }
  }

  if (!values.length) {
    return {
      itemId, itemName: item.canonicalName, categoryId: item.categoryId,
      median: 0, q1: 0, q3: 0, min: 0, max: 0, n: 0, thin: true,
      currency: targetCurrency, unit: unitLabel,
      observedAt: newest.observedAt, freshness: fresh, confidence: 0,
      sources: [...new Set(chosen.map((r) => r.sourceId))].map(sourceRef),
      warnings: [
        ...warnings,
        `No ${basis} exchange rate is available to express this price in ${targetCurrency}. We do not substitute a different rate basis.`,
      ],
    }
  }

  const rep = representative(values)
  const confidence = chosen.reduce((a, r) => a + r.confidence, 0) / chosen.length

  if (rep.thin) warnings.push(`Thin data: based on ${rep.n} observation${rep.n === 1 ? '' : 's'}.`)
  if (fresh === 'stale' || fresh === 'historical') {
    warnings.push(`Most recent observation is ${Math.round(ageDays)} days old (${fresh}).`)
  }

  return {
    itemId,
    itemName: item.canonicalName,
    categoryId: item.categoryId,
    median: rep.median,
    q1: rep.q1,
    q3: rep.q3,
    min: Math.min(...values),
    max: Math.max(...values),
    n: rep.n,
    thin: rep.thin,
    currency: targetCurrency,
    unit: unitLabel,
    observedAt: newest.observedAt,
    freshness: fresh,
    confidence: Number(confidence.toFixed(4)),
    sources: [...new Set(chosen.map((r) => r.sourceId))].map(sourceRef),
    warnings: [...new Set(warnings)],
  }
}

/**
 * Time series for an item, grouped by currency era so charts break rather
 * than interpolate.
 *
 * Unlike a current-price lookup, a trend must NOT filter on confidence:
 * confidence decays with age by design, so a freshness threshold would
 * quietly delete exactly the history the chart exists to show. We exclude
 * only observations with a severe validation flag — data that is wrong,
 * rather than merely old.
 */
export function getSeries(
  itemId: string,
  opts: { from?: string; to?: string; includeFlagged?: boolean } = {},
): { period: string; value: number; currency: string; n: number }[] {
  const rows = db
    .select()
    .from(schema.priceObservations)
    .where(and(eq(schema.priceObservations.itemId, itemId), isNull(schema.priceObservations.supersededBy)))
    .all()
    .filter((r) => {
      if (opts.includeFlagged || !r.qualityFlags) return true
      try {
        const flags = JSON.parse(r.qualityFlags) as { severity: string }[]
        return !flags.some((f) => f.severity === 'severe')
      } catch {
        return true
      }
    })
    .filter((r) => (opts.from ? r.observedAt >= opts.from : true))
    .filter((r) => (opts.to ? r.observedAt <= opts.to : true))

  const buckets = new Map<string, { values: number[]; currency: string }>()
  for (const r of rows) {
    const period = r.observedAt.slice(0, 7)
    const key = `${period}|${r.currency}`
    const b = buckets.get(key) ?? { values: [], currency: r.currency }
    // Prefer the normalised per-unit value where the row has one, so a
    // pack price and a per-kg price are not averaged together.
    const useNorm = r.normValueMin != null && r.normValueMax != null
    b.values.push(useNorm ? ((r.normValueMin ?? 0) + (r.normValueMax ?? 0)) / 2 : (r.valueMin + r.valueMax) / 2)
    buckets.set(key, b)
  }

  return [...buckets.entries()]
    .map(([key, b]) => ({
      period: key.split('|')[0],
      value: representative(b.values).median,
      currency: b.currency,
      n: b.values.length,
    }))
    .sort((a, b) => a.period.localeCompare(b.period))
}
