/**
 * Representative price lookup.
 *
 * Aggregation rule (methodology A4): median of the most recent observation
 * per distinct (retailer, location) inside the freshness window. Median,
 * not mean — Zimbabwean price distributions are right-skewed and one
 * outlier retailer would drag a mean badly.
 */
import { db, schema } from '../db'
import { memoShort, refItem } from '../db/reference'
import { sharedCache } from '../db/snapshot'
import { and, desc, eq, gte, inArray, isNull, lte, ne } from 'drizzle-orm'
import { freshnessState, representative, type FreshnessState, type Volatility } from '../quality'
import { tryConvert, REDENOMINATION, type RateBasis } from '../currency'
import type { SourceRef } from './types'
import { todayISO } from '../today'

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
async function sourceRef(id: string): Promise<SourceRef> {
  const hit = sourceCache.get(id)
  if (hit) return hit
  const s = await db.select().from(schema.sources).where(eq(schema.sources.id, id)).get()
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
/**
 * The oldest reading allowed to stand for today's price.
 *
 * A price is only a price while the shop still charges it. The aggregator
 * we started with stopped refreshing its supermarket tables — the grocery
 * page in January 2025, the chicken page in September 2024 — but kept
 * serving them under a headline that renders today's date, so stale rows
 * looked current and a two-year-old loaf sat beside this morning's.
 *
 * Nothing is deleted: history is what the trend charts are made of. The
 * rows simply stop being offered as the current price, and stop being
 * offered the moment they fall behind, without anyone having to notice a
 * source has gone quiet.
 */
export const LIVE_PRICE_FLOOR = process.env.LIVE_PRICE_FLOOR?.trim() || `${new Date().getUTCFullYear()}-01-01`

export async function getPrice(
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
): Promise<PriceLookup | null> {
  return await memoShort(`price:${itemId}:${JSON.stringify(opts)}`, () => priceLookup(itemId, opts))
}

async function priceLookup(
  itemId: string,
  opts: Parameters<typeof getPrice>[1] = {},
): Promise<PriceLookup | null> {
  const at = opts.at ?? todayISO()
  const minConfidence = opts.minConfidence ?? 0.15

  // Item and category are reference data — cached, so a household cost that
  // prices eighteen basket entries does not pay thirty-six round trips for
  // metadata that changes when a collector runs.
  const meta = await refItem(itemId)
  if (!meta) return null
  const { item, category } = meta
  const volatility = (category?.volatility ?? 'medium') as Volatility

  const rows = (await observationsFor(itemId, {
    at,
    minConfidence,
    currentEraOnly: opts.currentEraOnly,
    maxAgeDays: opts.maxAgeDays,
  }))
    // A location-scoped request still accepts national rows, so this one
    // stays in JS rather than becoming an OR that defeats the index.
    .filter((r) => (opts.locationId ? r.locationId === opts.locationId || r.locationId == null : true))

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
    const c = await tryConvert(raw, r.currency, targetCurrency, basis, r.observedAt)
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
      sources: await Promise.all([...new Set(chosen.map((r) => r.sourceId))].map(sourceRef)),
      warnings: [
        ...warnings,
        `No ${basis} exchange rate is available to express this price in ${targetCurrency}. We do not substitute a different rate basis.`,
      ],
    }
  }

  const rep = representative(values)
  const confidence = chosen.reduce((a, r) => a + r.confidence, 0) / chosen.length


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
    sources: await Promise.all([...new Set(chosen.map((r) => r.sourceId))].map(sourceRef)),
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
/**
 * One item's price over time, in ONE currency and ONE unit.
 *
 * Bucketing by period and currency alone was not enough. A pack price
 * and a per-kilogram price are both normalised, but they are normalised
 * into DIFFERENT units — so milk quoted per litre and milk quoted per
 * packet landed in the same monthly bucket and were medianed together.
 * The chart then showed a price movement that was really a change in
 * what was being measured. On this dataset 38 of the 40 trendable items
 * mix units or currency eras, so this was close to universal.
 *
 * A series is now keyed by currency AND unit, and only the best-covered
 * pair is returned — the one with the most months behind it, then the
 * most observations. What was left out is reported rather than silently
 * dropped, so the page can say "also held in ZWL per packet" instead of
 * quietly blending it in.
 */
export type SeriesPoint = { period: string; value: number; currency: string; unit: string | null; n: number }

export type Series = {
  points: SeriesPoint[]
  currency: string | null
  unit: string | null
  /** Other (currency, unit) pairs held for this item, not plotted. */
  otherBases: { currency: string; unit: string | null; months: number }[]
}

/**
 * An item's whole monthly series, as the pages chart it: shared by every
 * instance and dropped when a collection lands, like the views. Uncached,
 * each visit to a category page or /trends read every observation of the
 * item it charts, the one database read left on those pages.
 */
export const getSeriesShared = sharedCache('series', (itemId: string) => getSeries(itemId))

export async function getSeries(
  itemId: string,
  opts: { from?: string; to?: string; includeFlagged?: boolean } = {},
): Promise<Series> {
  const rows = (await db
    .select()
    .from(schema.priceObservations)
    .where(and(eq(schema.priceObservations.itemId, itemId), isNull(schema.priceObservations.supersededBy)))
    .all())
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

  /* Keyed by what is being measured as well as when: currency, unit and
     period. Two rows only share a bucket when they are the same kind of
     figure. */
  type Bucket = { values: number[]; currency: string; unit: string | null }
  const buckets = new Map<string, Bucket>()
  for (const r of rows) {
    const period = r.observedAt.slice(0, 7)
    // Prefer the normalised per-unit value where the row has one, so a
    // pack price and a per-kg price are not averaged together.
    const useNorm = r.normValueMin != null && r.normValueMax != null
    const unit = useNorm ? r.normUnit ?? null : null
    const key = `${period}|${r.currency}|${unit ?? ''}`
    const b = buckets.get(key) ?? { values: [], currency: r.currency, unit }
    b.values.push(useNorm ? ((r.normValueMin ?? 0) + (r.normValueMax ?? 0)) / 2 : (r.valueMin + r.valueMax) / 2)
    buckets.set(key, b)
  }

  const all: SeriesPoint[] = [...buckets.entries()]
    .map(([key, b]) => ({
      period: key.split('|')[0],
      value: representative(b.values).median,
      currency: b.currency,
      unit: b.unit,
      n: b.values.length,
    }))
    .sort((a, b) => a.period.localeCompare(b.period))

  if (!all.length) return { points: [], currency: null, unit: null, otherBases: [] }

  /* Group into (currency, unit) bases and plot the best-covered one.
     Months first, because a long run of one measure is more informative
     than a dense cluster of another. */
  const bases = new Map<string, SeriesPoint[]>()
  for (const pt of all) {
    const k = `${pt.currency}|${pt.unit ?? ''}`
    bases.set(k, [...(bases.get(k) ?? []), pt])
  }

  const ranked = [...bases.entries()].sort((a, b) => {
    const months = b[1].length - a[1].length
    if (months !== 0) return months
    return b[1].reduce((s, p) => s + p.n, 0) - a[1].reduce((s, p) => s + p.n, 0)
  })

  const [chosenKey, points] = ranked[0]
  const [currency, unitRaw] = chosenKey.split('|')

  return {
    points,
    currency,
    unit: unitRaw || null,
    otherBases: ranked.slice(1).map(([k, pts]) => ({
      currency: k.split('|')[0],
      unit: k.split('|')[1] || null,
      months: pts.length,
    })),
  }
}


/**
 * The observations behind a price lookup.
 *
 * Separate from `getPrice` because the rows do not depend on the currency,
 * the rate basis or the requested unit — only on the item and the time and
 * confidence window. A comparison page prices the same basket at five rate
 * bases, and without this split that is five identical reads per item.
 *
 * Every predicate here used to run in JavaScript over the item's entire
 * history, which for a staple with years of ZWL observations meant dragging
 * hundreds of unusable rows across the wire to discard them.
 */
/**
 * Warm the observation cache for many items in one round trip.
 *
 * The basket prices sixteen entries, each with up to three candidate
 * items — up to forty-eight lookups, and against a network database that
 * is forty-eight round trips for one page. This fetches them together and
 * seeds the per-item cache, so the `getPrice` calls that follow are
 * served from memory.
 *
 * It is a cache warmer, not a new code path: the pricing logic, the unit
 * handling and the confidence floor all stay exactly where they were.
 */
export async function warmPrices(
  itemIds: string[],
  key: { at?: string; minConfidence?: number; currentEraOnly?: boolean; maxAgeDays?: number } = {},
): Promise<void> {
  const ids = [...new Set(itemIds)].filter(Boolean)
  if (!ids.length) return

  const at = key.at ?? todayISO()
  const minConfidence = key.minConfidence ?? 0.15

  const where = [
    inArray(schema.priceObservations.itemId, ids),
    isNull(schema.priceObservations.supersededBy),
    lte(schema.priceObservations.observedAt, at),
    gte(schema.priceObservations.confidence, minConfidence),
    gte(schema.priceObservations.observedAt, LIVE_PRICE_FLOOR),
  ]
  if (key.currentEraOnly) {
    where.push(gte(schema.priceObservations.observedAt, REDENOMINATION.date))
    where.push(ne(schema.priceObservations.currency, 'ZWL'))
  }
  if (key.maxAgeDays != null) {
    const floor = new Date(new Date(at).getTime() - key.maxAgeDays * 86_400_000).toISOString().slice(0, 10)
    where.push(gte(schema.priceObservations.observedAt, floor))
  }

  const rows = await db
    .select()
    .from(schema.priceObservations)
    .where(and(...where))
    .orderBy(desc(schema.priceObservations.observedAt))
    .all()

  const byItem = new Map<string, typeof rows>()
  for (const id of ids) byItem.set(id, [])
  for (const r of rows) byItem.get(r.itemId)?.push(r)

  const cacheKey = (id: string) =>
    `obs:${id}:${at}:${minConfidence}:${key.currentEraOnly ?? ''}:${key.maxAgeDays ?? ''}`

  for (const [id, list] of byItem) {
    // An item with no rows is cached too, so a miss does not re-query.
    await memoShort(cacheKey(id), async () => list)
  }
}

async function observationsFor(
  itemId: string,
  key: { at: string; minConfidence: number; currentEraOnly?: boolean; maxAgeDays?: number },
) {
  return await memoShort(`obs:${itemId}:${key.at}:${key.minConfidence}:${key.currentEraOnly ?? ''}:${key.maxAgeDays ?? ''}`, async () => {
    const where = [
      eq(schema.priceObservations.itemId, itemId),
      isNull(schema.priceObservations.supersededBy),
      lte(schema.priceObservations.observedAt, key.at),
      gte(schema.priceObservations.confidence, key.minConfidence),
      /* Today's price, not whatever was last published. */
      gte(schema.priceObservations.observedAt, LIVE_PRICE_FLOOR),
    ]

    if (key.currentEraOnly) {
      where.push(gte(schema.priceObservations.observedAt, REDENOMINATION.date))
      where.push(ne(schema.priceObservations.currency, 'ZWL'))
    }

    if (key.maxAgeDays != null) {
      const floor = new Date(new Date(key.at).getTime() - key.maxAgeDays * 86_400_000)
        .toISOString()
        .slice(0, 10)
      where.push(gte(schema.priceObservations.observedAt, floor))
    }

    return await db
      .select()
      .from(schema.priceObservations)
      .where(and(...where))
      .orderBy(desc(schema.priceObservations.observedAt))
      .all()
  })
}
