/**
 * Read queries for the site. Server-side only.
 *
 * These are the shared aggregation path: the UI and the AI tool layer both
 * call them, so the two can never disagree about a number.
 */
import { db, schema } from './index'
import { and, desc, eq, gte, inArray, isNull, ne, sql } from 'drizzle-orm'
import { memo, refCategories, refLocations, refRates, refRetailerNames, refSources } from './reference'
import { REDENOMINATION, type RateBasis } from '../currency'
import { freshnessState, type Volatility } from '../quality'
import { aisleFor, type AisleId } from '../taxonomy/aisles'
import { productKeyFor } from '../taxonomy/product-images'

export type RateSnapshot = {
  basis: string
  label: string
  rate: number
  retailerId: string | null
  retailerName?: string
  observedAt: string
  sourceId: string
  flags: { code: string; severity: string; message: string }[]
}

export async function latestRates(): Promise<RateSnapshot[]> {
  const rows = [...(await refRates())].sort((a, b) => b.observedAt.localeCompare(a.observedAt))
  const retailers = (await refRetailerNames())

  const seen = new Map<string, RateSnapshot>()
  for (const r of rows) {
    const key = `${r.basis}|${r.retailerId ?? ''}`
    if (seen.has(key)) continue
    seen.set(key, {
      basis: r.basis,
      label: r.basis,
      rate: r.rate,
      retailerId: r.retailerId,
      retailerName: r.retailerId ? retailers.get(r.retailerId) : undefined,
      observedAt: r.observedAt,
      sourceId: r.sourceId,
      flags: r.qualityFlags ? JSON.parse(r.qualityFlags) : [],
    })
  }
  return [...seen.values()]
}

export async function rateFor(basis: RateBasis, retailerId?: string): Promise<RateSnapshot | null> {
  return (await latestRates()).find((r) => r.basis === basis && (retailerId ? r.retailerId === retailerId : !r.retailerId)) ?? null
}

/** The official / cash spread — the platform's central fact. */
export async function rateSpread(): Promise<{ official: number; cash: number; spreadPct: number; observedAt: string } | null> {
  const rates = (await latestRates())
  const official = rates.find((r) => r.basis === 'official')
  const cash = rates.find((r) => r.basis === 'cash')
  if (!official || !cash) return null
  return {
    official: official.rate,
    cash: cash.rate,
    spreadPct: (cash.rate / official.rate - 1) * 100,
    observedAt: official.observedAt,
  }
}

export type StatRow = {
  series: string
  geographyId: string | null
  period: string
  measure: string
  value: number
  currency: string | null
  documentUrl: string | null
  note: string | null
}

export async function latestStats(series: string[], measure?: string): Promise<StatRow[]> {
  const rows = await db.select().from(schema.officialStatistics).orderBy(desc(schema.officialStatistics.period)).all()
  const out: StatRow[] = []
  const seen = new Set<string>()
  for (const r of rows) {
    if (!series.includes(r.series)) continue
    if (measure && r.measure !== measure) continue
    const key = `${r.series}|${r.geographyId}|${r.measure}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(r as StatRow)
  }
  return out
}

export async function headlineInflation(): Promise<{ series: string; label: string; yoy: number | null; mom: number | null; period: string }[]> {
  const defs = [
    { series: 'cpi_zwg', label: 'ZiG (ZWG)' },
    { series: 'cpi_usd', label: 'US dollar' },
    { series: 'cpi_weighted', label: 'Weighted' },
  ]
  const rows = await latestStats(defs.map((d) => d.series))
  return defs.map((d) => {
    const yoy = rows.find((r) => r.series === d.series && r.measure === 'yoy_pct' && r.geographyId === 'zw')
    const mom = rows.find((r) => r.series === d.series && r.measure === 'mom_pct' && r.geographyId === 'zw')
    return { series: d.series, label: d.label, yoy: yoy?.value ?? null, mom: mom?.value ?? null, period: yoy?.period ?? mom?.period ?? '' }
  })
}

export async function provincialInflation(currency: 'ZWG' | 'USD'): Promise<{ locationId: string; name: string; yoy: number; mom: number }[]> {
  const series = currency === 'ZWG' ? 'cpi_zwg_provincial' : 'cpi_usd_provincial'
  const rows = await latestStats([series])
  const locations = new Map((await db.select().from(schema.locations).all()).map((l) => [l.id, l.name]))

  const byLoc = new Map<string, { yoy?: number; mom?: number }>()
  for (const r of rows) {
    if (!r.geographyId) continue
    const e = byLoc.get(r.geographyId) ?? {}
    if (r.measure === 'yoy_pct') e.yoy = r.value
    if (r.measure === 'mom_pct') e.mom = r.value
    byLoc.set(r.geographyId, e)
  }

  return [...byLoc.entries()]
    .filter(([, v]) => v.yoy != null && v.mom != null)
    .map(([id, v]) => ({ locationId: id, name: locations.get(id) ?? id, yoy: v.yoy!, mom: v.mom! }))
    .sort((a, b) => b.yoy - a.yoy)
}

export type CategorySummary = {
  id: string
  name: string
  slug: string
  domain: string
  isEssential: boolean
  volatility: Volatility
  description: string | null
  currentCount: number
  totalCount: number
  latestObserved: string | null
  freshness: ReturnType<typeof freshnessState> | null
}

export async function categorySummaries(): Promise<CategorySummary[]> {
  const cats = await db.select().from(schema.categories).orderBy(schema.categories.sortOrder).all()

  const counts = await db
    .select({
      categoryId: schema.priceObservations.categoryId,
      total: sql<number>`count(*)`,
      current: sql<number>`sum(case when ${schema.priceObservations.observedAt} >= ${REDENOMINATION.date} and ${schema.priceObservations.currency} != 'ZWL' then 1 else 0 end)`,
      latest: sql<string | null>`max(case when ${schema.priceObservations.observedAt} >= ${REDENOMINATION.date} and ${schema.priceObservations.currency} != 'ZWL' then ${schema.priceObservations.observedAt} end)`,
    })
    .from(schema.priceObservations)
    .groupBy(schema.priceObservations.categoryId)
    .all()

  const byCat = new Map(counts.map((c) => [c.categoryId, c]))

  // Roll child category counts up into their parent.
  const rollup = new Map<string, { total: number; current: number; latest: string | null }>()
  for (const c of cats) {
    const own = byCat.get(c.id)
    const entry = rollup.get(c.id) ?? { total: 0, current: 0, latest: null }
    entry.total += own?.total ?? 0
    entry.current += own?.current ?? 0
    if (own?.latest && (!entry.latest || own.latest > entry.latest)) entry.latest = own.latest
    rollup.set(c.id, entry)

    if (c.parentId) {
      const p = rollup.get(c.parentId) ?? { total: 0, current: 0, latest: null }
      p.total += own?.total ?? 0
      p.current += own?.current ?? 0
      if (own?.latest && (!p.latest || own.latest > p.latest)) p.latest = own.latest
      rollup.set(c.parentId, p)
    }
  }

  return cats.map((c) => {
    const r = rollup.get(c.id) ?? { total: 0, current: 0, latest: null }
    const vol = c.volatility as Volatility
    const age = r.latest ? (Date.now() - new Date(r.latest).getTime()) / 86_400_000 : null
    return {
      id: c.id, name: c.name, slug: c.slug, domain: c.domain,
      isEssential: c.isEssential, volatility: vol, description: c.description,
      currentCount: Number(r.current ?? 0), totalCount: Number(r.total ?? 0),
      latestObserved: r.latest,
      freshness: age != null ? freshnessState(age, vol) : null,
    }
  })
}

export async function categoryBySlug(slug: string) {
  return await db.select().from(schema.categories).where(eq(schema.categories.slug, slug)).get()
}

export type ItemSummary = {
  id: string
  name: string
  categoryId: string
  unit: string | null
  median: number
  min: number
  max: number
  currency: string
  n: number
  observedAt: string
  retailers: number
}

/**
 * Build item summaries from an already-filtered set of observations.
 *
 * The filtering belongs in SQL; the per-item maths stays here because the
 * median rule, the normalised-unit decision and the "newest row wins" choice
 * for unit and currency are product decisions with tests behind them, not
 * incidental arithmetic.
 */
type ObsRow = typeof schema.priceObservations.$inferSelect

function summariseByItem(
  rows: (ObsRow & { itemName: string | null })[],
  limit: number,
): ItemSummary[] {
  const grouped = new Map<string, (ObsRow & { itemName: string | null })[]>()
  for (const r of rows) {
    const g = grouped.get(r.itemId) ?? []
    g.push(r)
    grouped.set(r.itemId, g)
  }

  const out: ItemSummary[] = []
  for (const [itemId, obs] of grouped) {
    const name = obs.find((o) => o.itemName)?.itemName
    if (!name) continue
    const useNorm = obs.every((o) => o.normValueMin != null)
    const vals = obs.map((o) =>
      useNorm ? ((o.normValueMin ?? 0) + (o.normValueMax ?? 0)) / 2 : (o.valueMin + o.valueMax) / 2,
    )
    const sorted = [...vals].sort((a, b) => a - b)
    const newest = obs.reduce((a, b) => (a.observedAt > b.observedAt ? a : b))
    out.push({
      id: itemId,
      name,
      categoryId: newest.categoryId,
      unit: useNorm ? newest.normUnit : `${newest.rawUnit} (as sold)`,
      median: sorted[Math.floor(sorted.length / 2)],
      min: sorted[0],
      max: sorted[sorted.length - 1],
      currency: newest.currency,
      n: obs.length,
      observedAt: newest.observedAt,
      retailers: new Set(obs.map((o) => o.retailerId).filter(Boolean)).size,
    })
  }

  return out.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, limit)
}

/**
 * The oldest reading allowed to stand for today's price.
 *
 * Mirrors LIVE_PRICE_FLOOR in the pricing engine. It lives here as its own
 * constant so the SQL views and the engine cannot drift apart, and so a
 * source that quietly stops refreshing drops out of every price surface at
 * once rather than one page at a time.
 */
export const LIVE_FLOOR = process.env.LIVE_PRICE_FLOOR?.trim() || `${new Date().getUTCFullYear()}-01-01`

/** The current-era, usable-confidence predicate every price view shares. */
const CURRENT_ERA = and(
  gte(schema.priceObservations.observedAt, LIVE_FLOOR),
  isNull(schema.priceObservations.supersededBy),
  ne(schema.priceObservations.currency, 'ZWL'),
  gte(schema.priceObservations.confidence, 0.15),
)

/** Current-era items in a category, with representative prices. */
export async function itemsInCategory(categoryId: string, limit = 60): Promise<ItemSummary[]> {
  const ids = [categoryId, ...(await refCategories()).filter((c) => c.parentId === categoryId).map((c) => c.id)]

  const rows = (await db
    .select({
      obs: schema.priceObservations,
      itemName: schema.items.canonicalName,
    })
    .from(schema.priceObservations)
    .innerJoin(schema.items, eq(schema.items.id, schema.priceObservations.itemId))
    .where(and(CURRENT_ERA, inArray(schema.priceObservations.categoryId, ids)))
    .all())
    .map((r) => ({ ...r.obs, itemName: r.itemName }))

  return summariseByItem(rows, limit)
}

/**
 * Food and household items a person can add to their own basket.
 *
 * Matches are returned whether or not we can currently price them. Rice,
 * bread and cooking oil are the first things anyone searches for, and all
 * three have only pre-2024 ZWL observations — returning nothing would read
 * as a broken search rather than as the data gap it is. Unpriceable rows
 * come back with `median: null` so the caller can say why.
 */
export type GroceryHit = {
  id: string
  name: string
  unit: string | null
  median: number | null
  currency: string | null
}

export async function searchGroceryItems(query: string, limit = 12): Promise<GroceryHit[]> {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []

  const ids = ['food', 'food-produce', 'food-staples', 'food-protein', 'food-dairy', 'household-goods', 'personal-care']

  /* Every word, in any order.
   *
   * A single LIKE on the whole phrase means "dried beans" finds nothing
   * while "Beans, dried" sits in the catalogue — the shelf labels things
   * noun-first and people type them adjective-first. Requiring each word
   * separately costs nothing and matches how the query is meant. */
  const words = q.split(/\s+/).filter((w) => w.length >= 2).slice(0, 4)
  if (!words.length) return []

  const matches = await db
    .select({ id: schema.items.id, name: schema.items.canonicalName, unit: schema.items.canonicalUnit })
    .from(schema.items)
    .where(
      and(
        inArray(schema.items.categoryId, ids),
        ...words.map((w) => sql`lower(${schema.items.canonicalName}) LIKE ${'%' + w + '%'}`),
      ),
    )
    .limit(limit)
    .all()

  if (!matches.length) return []

  const priced = await groceryItemsByIds(matches.map((m) => m.id))
  const byId = new Map(priced.map((p) => [p.id, p]))

  return matches.map((m) => {
    const p = byId.get(m.id)
    return {
      id: m.id,
      name: m.name,
      unit: p?.unit ?? m.unit ?? null,
      median: p ? p.median : null,
      currency: p ? p.currency : null,
    }
  })
}

/** The named items, for rendering a basket someone has already built. */
export async function groceryItemsByIds(itemIds: string[]): Promise<ItemSummary[]> {
  if (!itemIds.length) return []
  const rows = (await db
    .select({ obs: schema.priceObservations, itemName: schema.items.canonicalName })
    .from(schema.priceObservations)
    .innerJoin(schema.items, eq(schema.items.id, schema.priceObservations.itemId))
    .where(and(CURRENT_ERA, inArray(schema.priceObservations.itemId, itemIds)))
    .all())
    .map((r) => ({ ...r.obs, itemName: r.itemName }))

  return summariseByItem(rows, itemIds.length)
}

export async function dataCoverage() {
  const obs = await db.select({
    total: sql<number>`count(*)`,
    current: sql<number>`sum(case when ${schema.priceObservations.observedAt} >= ${REDENOMINATION.date} and ${schema.priceObservations.currency} != 'ZWL' then 1 else 0 end)`,
    items: sql<number>`count(distinct ${schema.priceObservations.itemId})`,
    earliest: sql<string>`min(${schema.priceObservations.observedAt})`,
    latest: sql<string>`max(${schema.priceObservations.observedAt})`,
  }).from(schema.priceObservations).get()

  const stats = await db.select({ n: sql<number>`count(*)` }).from(schema.officialStatistics).get()
  const rates = await db.select({ n: sql<number>`count(*)` }).from(schema.exchangeRates).get()
  const sources = await db.select().from(schema.sources).where(eq(schema.sources.isActive, true)).all()
  const runs = await db.select().from(schema.ingestionRuns).orderBy(desc(schema.ingestionRuns.startedAt)).limit(12).all()

  return {
    observations: Number(obs?.total ?? 0),
    currentObservations: Number(obs?.current ?? 0),
    items: Number(obs?.items ?? 0),
    earliest: obs?.earliest ?? null,
    latest: obs?.latest ?? null,
    officialStatistics: Number(stats?.n ?? 0),
    exchangeRates: Number(rates?.n ?? 0),
    sources,
    runs,
  }
}

export async function sourceCatalogue() {
  const sources = await db.select().from(schema.sources).all()
  const counts = await db
    .select({ sourceId: schema.priceObservations.sourceId, n: sql<number>`count(*)`, latest: sql<string>`max(${schema.priceObservations.observedAt})` })
    .from(schema.priceObservations)
    .groupBy(schema.priceObservations.sourceId)
    .all()
  const statCounts = await db
    .select({ sourceId: schema.officialStatistics.sourceId, n: sql<number>`count(*)` })
    .from(schema.officialStatistics)
    .groupBy(schema.officialStatistics.sourceId)
    .all()
  const fetchStats = await db
    .select({ sourceId: schema.fetches.sourceId, n: sql<number>`count(*)`, last: sql<number>`max(${schema.fetches.requestedAt})` })
    .from(schema.fetches)
    .groupBy(schema.fetches.sourceId)
    .all()

  return sources.map((s) => ({
    ...s,
    observations: Number(counts.find((c) => c.sourceId === s.id)?.n ?? 0),
    latestObserved: counts.find((c) => c.sourceId === s.id)?.latest ?? null,
    statistics: Number(statCounts.find((c) => c.sourceId === s.id)?.n ?? 0),
    fetches: Number(fetchStats.find((c) => c.sourceId === s.id)?.n ?? 0),
    lastFetch: fetchStats.find((c) => c.sourceId === s.id)?.last ?? null,
  }))
}

export async function locations(kind?: string) {
  const all = (await refLocations())
  return kind ? all.filter((l) => l.kind === kind) : all
}

/* ------------------------------------------------------------------ */
/* Movement — only where real history supports it                      */
/* ------------------------------------------------------------------ */

export type Mover = {
  itemId: string
  name: string
  categoryId: string
  current: number
  previous: number
  changePct: number
  currency: string
  unit: string | null
  observedAt: string
  series: number[]
  /**
   * Where the newest price came from.
   *
   * A percentage on its own is a rumour. "Mealie meal, down 6%" tells the
   * reader nothing they can check — down where, since when, priced by
   * whom? These three carry the provenance of the most recent observation
   * so the card can say it, and are null when we genuinely do not hold it
   * rather than filled with a plausible shop name.
   */
  retailer: string | null
  place: string | null
  /** The source's display name, and its kind: official, retailer, community... */
  source: { name: string; kind: string } | null
  /** Month the previous figure came from, so "since when" is answerable. */
  previousPeriod: string
  /** How many separate prices the current period's median rests on. */
  currentObservations: number
  /**
   * Whether this is something a household has to buy.
   *
   * Taken from the category's own `isEssential` flag rather than guessed
   * from the name. It is what separates "mealie meal moved" from "a
   * novelty mug moved" without an ad-hoc denylist, and it is why fuel —
   * which no name-matching heuristic recognises as groceries — stays in.
   */
  essential: boolean
}

/**
 * Items whose price has actually moved between two observed periods.
 *
 * A trend is only reported where two distinct periods exist in the same
 * currency. Items with a single observation return nothing rather than a
 * fabricated zero, and cross-era pairs are excluded because a ZWL value and
 * a ZiG value are not comparable.
 */
export async function priceMovers(limit = 6): Promise<Mover[]> {
  /*
   * Narrow to candidate items in SQL first. An item can only be a mover if
   * it has two distinct months in a single currency that is not ZWL — the
   * same three guards the loop below used to apply after loading every
   * observation we hold. Applying them here turns a full-table read into a
   * read of the handful of items that can possibly qualify.
   */
  const candidates = await db
    .select({
      itemId: schema.priceObservations.itemId,
      currencies: sql<number>`count(distinct ${schema.priceObservations.currency})`,
      currency: sql<string>`min(${schema.priceObservations.currency})`,
      periods: sql<number>`count(distinct substr(${schema.priceObservations.observedAt}, 1, 7))`,
    })
    .from(schema.priceObservations)
    .where(isNull(schema.priceObservations.supersededBy))
    .groupBy(schema.priceObservations.itemId)
    .having(
      sql`count(distinct ${schema.priceObservations.currency}) = 1
          and min(${schema.priceObservations.currency}) != 'ZWL'
          and count(distinct substr(${schema.priceObservations.observedAt}, 1, 7)) >= 2`,
    )
    .all()

  if (!candidates.length) return []

  const rows = await db
    .select({
      obs: schema.priceObservations,
      itemName: schema.items.canonicalName,
    })
    .from(schema.priceObservations)
    .innerJoin(schema.items, eq(schema.items.id, schema.priceObservations.itemId))
    .where(
      and(
        isNull(schema.priceObservations.supersededBy),
        inArray(schema.priceObservations.itemId, candidates.map((c) => c.itemId)),
      ),
    )
    .all()

  /* Reference tables, memoised, so naming the shop and the town costs no
     extra round trip however many movers come back. */
  const retailerName = await refRetailerNames()
  const locationName = new Map((await refLocations()).map((l) => [l.id, l.name]))
  const sourceById = new Map((await refSources()).map((x) => [x.id, x]))
  const essentialCategory = new Set((await refCategories()).filter((c) => c.isEssential).map((c) => c.id))

  const byItem = new Map<string, typeof rows>()
  for (const r of rows) {
    const g = byItem.get(r.obs.itemId) ?? []
    g.push(r)
    byItem.set(r.obs.itemId, g)
  }

  const out: Mover[] = []

  for (const [itemId, group] of byItem) {
    const obs = group.map((g) => g.obs)
    const name = group.find((g) => g.itemName)?.itemName
    if (!name) continue

    const currency = obs[0].currency

    // Median per period, so a single odd seller cannot create a "movement".
    const byPeriod = new Map<string, number[]>()
    for (const o of obs) {
      const p = o.observedAt.slice(0, 7)
      const useNorm = o.normValueMin != null && o.normValueMax != null
      const v = useNorm
        ? ((o.normValueMin ?? 0) + (o.normValueMax ?? 0)) / 2
        : (o.valueMin + o.valueMax) / 2
      byPeriod.set(p, [...(byPeriod.get(p) ?? []), v])
    }
    if (byPeriod.size < 2) continue

    const periods = [...byPeriod.entries()]
      .map(([p, vals]) => {
        const srt = [...vals].sort((a, b) => a - b)
        return { period: p, value: srt[Math.floor(srt.length / 2)] }
      })
      .sort((a, b) => a.period.localeCompare(b.period))

    const current = periods[periods.length - 1]
    const previous = periods[periods.length - 2]
    if (!previous.value) continue

    const changePct = ((current.value - previous.value) / previous.value) * 100
    if (!Number.isFinite(changePct) || Math.abs(changePct) < 0.5) continue

    const newest = obs.reduce((a, b) => (a.observedAt > b.observedAt ? a : b))
    const src = newest.sourceId ? sourceById.get(newest.sourceId) : undefined

    out.push({
      itemId,
      name,
      categoryId: newest.categoryId,
      current: current.value,
      previous: previous.value,
      changePct,
      currency,
      unit: newest.normUnit,
      observedAt: newest.observedAt,
      series: periods.slice(-12).map((p) => p.value),
      retailer: newest.retailerId ? retailerName.get(newest.retailerId) ?? null : null,
      place: newest.locationId ? locationName.get(newest.locationId) ?? null : null,
      source: src ? { name: src.name, kind: src.kind } : null,
      previousPeriod: previous.period,
      currentObservations: byPeriod.get(current.period)?.length ?? 0,
      essential: essentialCategory.has(newest.categoryId),
    })
  }

  return out.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct)).slice(0, limit)
}

/** Aggregate current-era observation counts for a set of category ids. */
export async function countForCategories(categoryIds: string[]): Promise<{ count: number; latest: string | null }> {
  if (!categoryIds.length) return { count: 0, latest: null }

  const row = await db
    .select({
      items: sql<number>`count(distinct ${schema.priceObservations.itemId})`,
      latest: sql<string | null>`max(${schema.priceObservations.observedAt})`,
    })
    .from(schema.priceObservations)
    .where(and(CURRENT_ERA, inArray(schema.priceObservations.categoryId, categoryIds)))
    .get()

  const count = Number(row?.items ?? 0)
  return { count, latest: count > 0 ? (row?.latest ?? null) : null }
}

/**
 * Items priced at a specific place.
 *
 * `itemsInCategory` is national. A city page that shows national produce
 * prices under a local heading is a lie by placement, so the city view uses
 * this instead: observations whose locationId is the city or one of its
 * markets, and nothing else.
 */
export async function itemsAtLocation(locationIds: string[], limit = 24): Promise<ItemSummary[]> {
  if (!locationIds.length) return []

  const rows = (await db
    .select({
      obs: schema.priceObservations,
      itemName: schema.items.canonicalName,
    })
    .from(schema.priceObservations)
    .innerJoin(schema.items, eq(schema.items.id, schema.priceObservations.itemId))
    .where(and(CURRENT_ERA, inArray(schema.priceObservations.locationId, locationIds)))
    .all())
    .map((r) => ({ ...r.obs, itemName: r.itemName }))

  return summariseByItem(rows, limit)
}

/** Observation counts per location, with market counts rolled into their city. */
export async function observationCountsByLocation(): Promise<Map<string, number>> {
  const rows = await db
    .select({
      locationId: schema.priceObservations.locationId,
      n: sql<number>`count(*)`,
    })
    .from(schema.priceObservations)
    .where(sql`${schema.priceObservations.locationId} is not null`)
    .groupBy(schema.priceObservations.locationId)
    .all()

  const byLoc = new Map<string, number>()
  for (const r of rows) if (r.locationId) byLoc.set(r.locationId, Number(r.n))

  // A price recorded at Mbare Musika is a Harare price.
  for (const l of (await refLocations())) {
    if (l.kind === 'market' && l.parentId && byLoc.has(l.id)) {
      byLoc.set(l.parentId, (byLoc.get(l.parentId) ?? 0) + byLoc.get(l.id)!)
    }
  }
  return byLoc
}

/** Items with enough distinct months to draw a trend line. */
export async function trendCandidates(minMonths = 4): Promise<{ id: string; name: string; months: number }[]> {
  return (await db
    .select({
      id: schema.priceObservations.itemId,
      name: schema.items.canonicalName,
      months: sql<number>`count(distinct substr(${schema.priceObservations.observedAt}, 1, 7))`,
    })
    .from(schema.priceObservations)
    .innerJoin(schema.items, eq(schema.items.id, schema.priceObservations.itemId))
    .groupBy(schema.priceObservations.itemId, schema.items.canonicalName)
    .having(sql`count(distinct substr(${schema.priceObservations.observedAt}, 1, 7)) >= ${minMonths}`)
    .all())
    .map((r) => ({ id: r.id, name: r.name, months: Number(r.months) }))
    .sort((a, b) => b.months - a.months)
}

/** Canonical names for a set of item ids. */
export async function itemNames(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const rows = await db
    .select({ id: schema.items.id, name: schema.items.canonicalName })
    .from(schema.items)
    .where(inArray(schema.items.id, ids))
    .all()
  return new Map(rows.map((r) => [r.id, r.name]))
}

/* ------------------------------------------------------------------ */
/* Stores                                                              */
/* ------------------------------------------------------------------ */

export type StoreSummary = {
  id: string
  name: string
  items: number
  latest: string | null
  currencies: string[]
}

/**
 * Supermarkets we hold current shelf prices for.
 *
 * Only current-era observations count. A 2021 ZWL price for bread is a
 * valid historical record and useless to somebody deciding where to shop,
 * and a store listed with nothing current behind it is worse than a store
 * not listed at all.
 */
export async function storesWithPrices(): Promise<StoreSummary[]> {
  return memo('stores-with-prices', async () => {
    const rows = await db
      .select({
        id: schema.retailers.id,
        name: schema.retailers.name,
        items: sql<number>`count(distinct ${schema.priceObservations.itemId})`,
        latest: sql<string>`max(${schema.priceObservations.observedAt})`,
        currencies: sql<string>`group_concat(distinct ${schema.priceObservations.currency})`,
      })
      .from(schema.retailers)
      .innerJoin(schema.priceObservations, eq(schema.priceObservations.retailerId, schema.retailers.id))
      .where(
        and(
          eq(schema.retailers.kind, 'supermarket'),
          gte(schema.priceObservations.observedAt, LIVE_FLOOR),
        ),
      )
      .groupBy(schema.retailers.id)
      .orderBy(desc(sql`count(distinct ${schema.priceObservations.itemId})`))
      .all()

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      items: Number(r.items ?? 0),
      latest: r.latest ?? null,
      currencies: (r.currencies ?? '').split(',').filter(Boolean).sort(),
    }))
  })
}

export type ShelfItem = {
  itemId: string
  name: string
  categoryId: string
  unit: string | null
  price: number
  currency: string
  observedAt: string
}

/**
 * What a given store's shelf looks like.
 *
 * One row per item and currency: a store that posts both a US dollar and
 * a ZiG price for the same tin is recording two real prices, not one
 * converted, and showing both is the point — the gap between them is
 * exactly what a shopper is trying to see.
 */
export async function shelfFor(retailerId: string, limit = 200): Promise<ShelfItem[]> {
  const rows = await db
    .select({
      itemId: schema.items.id,
      name: schema.items.canonicalName,
      categoryId: schema.items.categoryId,
      unit: schema.priceObservations.normUnit,
      price: sql<number>`avg(${schema.priceObservations.normValueMin})`,
      currency: schema.priceObservations.currency,
      observedAt: sql<string>`max(${schema.priceObservations.observedAt})`,
    })
    .from(schema.priceObservations)
    .innerJoin(schema.items, eq(schema.items.id, schema.priceObservations.itemId))
    .where(
      and(
        eq(schema.priceObservations.retailerId, retailerId),
        gte(schema.priceObservations.observedAt, LIVE_FLOOR),
      ),
    )
    .groupBy(schema.items.id, schema.priceObservations.currency)
    .orderBy(schema.items.canonicalName)
    .limit(limit)
    .all()

  return rows.map((r) => ({
    itemId: r.itemId,
    name: r.name,
    categoryId: r.categoryId,
    unit: r.unit,
    price: Number(r.price),
    currency: r.currency,
    observedAt: r.observedAt,
  }))
}

/* ------------------------------------------------------------------ */
/* Shoppable groceries                                                 */
/* ------------------------------------------------------------------ */

export type ShoppableItem = {
  itemId: string
  name: string
  categoryId: string
  unit: string | null
  /** Typical current price, for showing beside the name. */
  price: number
  currency: string
}

/**
 * Everything a household could actually put in a basket.
 *
 * Restricted to items we hold a current price for: offering someone a
 * product and then not being able to cost it wastes the tap and makes the
 * total quietly wrong.
 */
export async function shoppableItems(limit = 300): Promise<ShoppableItem[]> {
  return memo(`shoppable:${limit}`, async () => {
    const rows = await db
      .select({
        itemId: schema.items.id,
        name: schema.items.canonicalName,
        categoryId: schema.items.categoryId,
        unit: schema.priceObservations.normUnit,
        price: sql<number>`avg(${schema.priceObservations.normValueMin})`,
        currency: schema.priceObservations.currency,
        n: sql<number>`count(*)`,
      })
      .from(schema.priceObservations)
      .innerJoin(schema.items, eq(schema.items.id, schema.priceObservations.itemId))
      .where(
        and(
          inArray(schema.items.categoryId, [
            'food-staples', 'food-protein', 'food-dairy', 'food-produce',
            'personal-care', 'household-goods',
          ]),
          eq(schema.priceObservations.currency, 'USD'),
          gte(schema.priceObservations.observedAt, LIVE_FLOOR),
        ),
      )
      .groupBy(schema.items.id)
      .orderBy(schema.items.canonicalName)
      .limit(limit)
      .all()

    return rows
      .filter((r) => Number(r.price) > 0)
      .map((r) => ({
        itemId: r.itemId,
        name: r.name,
        categoryId: r.categoryId,
        unit: r.unit,
        price: Number(r.price),
        currency: r.currency,
      }))
  })
}

/* ------------------------------------------------------------------ */
/* The product explorer                                                */
/* ------------------------------------------------------------------ */

export type PooledProduct = {
  id: string
  name: string
  categoryId: string
  unit: string | null
  /** The middle of every current reading, whoever took it. */
  median: number
  low: number
  high: number
  currency: string
  /**
   * How many shops priced it.
   *
   * It decided the range and was never shown, which left a figure from
   * one shop and a figure from nine looking identical. A median of one
   * is not a median.
   */
  sources: number
  /** The most recent of those readings. */
  observedAt: string | null
}

export type PooledPage = {
  products: PooledProduct[]
  total: number
  page: number
  pages: number
}

/**
 * Every product we hold a current price for, with no shop attached.
 *
 * A price here is the middle of what several shops charge, not any one
 * shop's shelf price. That is both the honest number — no reader cares
 * what a single branch asked on a Tuesday — and the reason no shop name
 * appears anywhere in the result.
 *
 * The median is taken over the most recent reading per shop, so a shop
 * that lists a product four times in four sizes cannot outvote the rest.
 */
export async function pooledProducts(opts: {
  aisle?: AisleId | 'all'
  query?: string
  page?: number
  pageSize?: number
} = {}): Promise<PooledPage> {
  const pageSize = opts.pageSize ?? 60
  const page = Math.max(1, opts.page ?? 1)
  const query = (opts.query ?? '').trim().toLowerCase()

  const key = `pooled:${opts.aisle ?? 'all'}:${query}:${page}:${pageSize}`
  return memo(key, async () => {
    const rows = await db
      .select({
        id: schema.items.id,
        name: schema.items.canonicalName,
        categoryId: schema.items.categoryId,
        unit: schema.priceObservations.normUnit,
        currency: schema.priceObservations.currency,
        retailerId: schema.priceObservations.retailerId,
        value: sql<number>`max(${schema.priceObservations.normValueMin})`,
        observedAt: sql<string>`max(${schema.priceObservations.observedAt})`,
      })
      .from(schema.priceObservations)
      .innerJoin(schema.items, eq(schema.items.id, schema.priceObservations.itemId))
      .where(and(eq(schema.priceObservations.currency, 'USD'), CURRENT_ERA))
      /* One row per shop per product: the shop's own latest reading. */
      .groupBy(schema.items.id, schema.priceObservations.retailerId)
      .all()

    const byItem = new Map<string, typeof rows>()
    for (const r of rows) {
      if (!(Number(r.value) > 0)) continue
      const list = byItem.get(r.id)
      if (list) list.push(r)
      else byItem.set(r.id, [r])
    }

    const all: PooledProduct[] = []
    for (const [id, list] of byItem) {
      const values = list.map((r) => Number(r.value)).sort((a, b) => a - b)
      const mid = Math.floor(values.length / 2)
      /* Median, not mean: one tuckshop reading well below the supermarkets
         should not drag the number everybody sees. */
      const median = values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
      const first = list[0]
      all.push({
        id,
        name: first.name,
        categoryId: first.categoryId,
        unit: first.unit,
        median,
        low: values[0],
        high: values[values.length - 1],
        currency: 'USD',
        sources: values.length,
        observedAt: list.reduce<string | null>(
          (a, r) => (r.observedAt && (!a || r.observedAt > a) ? r.observedAt : a),
          null,
        ),
      })
    }

    const filtered = all
      /* A till line that lost its name to the pack-size split leaves a
         stub like "-" behind. It is not a product. */
      .filter((p) => (p.name.match(/[a-z]/gi)?.length ?? 0) >= 3)
      .filter((p) => (opts.aisle && opts.aisle !== 'all' ? aisleFor(p.name) === opts.aisle : true))
      .filter((p) => (query ? p.name.toLowerCase().includes(query) : true))
      /* Alphabetical order opens a cost-of-living shelf on party
         balloons and cut roses, because their names begin with digits.
         Things we recognise as food, cleaning or toiletries — the things
         a household budget is made of — come first, and the rest of the
         shop's inventory follows behind them. */
      .sort((a, b) => {
        const ra = productKeyFor(a.name) === 'groceries' ? 1 : 0
        const rb = productKeyFor(b.name) === 'groceries' ? 1 : 0
        return ra - rb || a.name.localeCompare(b.name)
      })

    const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
    const current = Math.min(page, pages)
    return {
      products: filtered.slice((current - 1) * pageSize, current * pageSize),
      total: filtered.length,
      page: current,
      pages,
    }
  })
}

/** How many products sit in each aisle, for the tab counts. */
export async function aisleCounts(): Promise<Record<string, number>> {
  return memo('aisle-counts', async () => {
    const { products } = await pooledProducts({ pageSize: 100000 })
    const out: Record<string, number> = {}
    for (const p of products) {
      const a = aisleFor(p.name)
      out[a] = (out[a] ?? 0) + 1
    }
    return out
  })
}

/**
 * What a kind of thing costs, whoever makes it.
 *
 * The curated baskets were written against particular item slugs from the
 * aggregator's grocery table. That table has stopped moving, so those
 * slugs price nothing today even though the shops are full of washing
 * powder. Asking for the kind of product rather than one row survives a
 * source going quiet: the question is "what does washing powder cost",
 * and any brand of it answers.
 *
 * Returns the median across every currently-priced product of that kind,
 * in the unit asked for, or null when nothing of the kind is priced.
 */
export async function genericPrice(
  key: string,
  unit: 'kg' | 'l' | 'count',
): Promise<{
  median: number; low: number; high: number
  cheapest: number; dearest: number; n: number; currency: string
} | null> {
  return memo(`generic:${key}:${unit}`, async () => {
    const { products } = await pooledProducts({ pageSize: 100000 })
    const values = products
      .filter((p) => p.unit === unit && productKeyFor(p.name) === key)
      .map((p) => p.median)
      .filter((v) => v > 0)
      .sort((a, b) => a - b)

    if (!values.length) return null

    const at = (q: number) => values[Math.min(values.length - 1, Math.floor(q * values.length))]
    const mid = Math.floor(values.length / 2)

    /* low and high are the middle half, not the extremes. "Bread" pools a
       bread roll and a party loaf, so the outright cheapest and dearest
       packets describe the range of packet sizes rather than the price of
       bread, and quoting them as a range would tell a shopper bread costs
       between sixteen cents and thirty dollars. The extremes are still
       returned, named for what they are. */
    return {
      median: values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2,
      low: at(0.25),
      high: at(0.75),
      cheapest: values[0],
      dearest: values[values.length - 1],
      n: values.length,
      currency: 'USD',
    }
  })
}

/**
 * What state each source is actually in.
 *
 * The admin page showed one bit — active or inactive — which put four
 * unrelated situations behind the same green chip. A source can be:
 * switched off on purpose; switched on and erroring on every request;
 * switched on, fetching fine, and writing nothing; writing plenty, all
 * of it months old; or writing plenty and having most of it flagged by
 * validation. Those need four different responses from whoever is
 * looking, and "active" tells them apart from none of them.
 *
 * The states are ordered by what a person should deal with first, and
 * each carries the evidence that put it there, because a diagnosis
 * without its reason is just a different colour of green.
 */
export type SourceState = 'inactive' | 'failing' | 'blocked' | 'silent' | 'stale' | 'flagged' | 'healthy'

export type SourceHealth = {
  state: SourceState
  /** Why, in a sentence, from the numbers below. */
  reason: string
  recentFetches: number
  recentErrors: number
  robotsBlocked: number
  flagged: number
  /** How old the newest thing this source gave us is, in days. */
  ageDays: number | null
  /** Everything it has written, across all five tables it can write to. */
  rows: number
}

export async function sourceHealth(): Promise<(Awaited<ReturnType<typeof sourceCatalogue>>[number] & SourceHealth)[]> {
  const sources = await sourceCatalogue()

  /* A month is long enough to cover a weekly collector and short enough
     that a failure from last spring does not still read as "failing". */
  const since = Math.floor(Date.now() / 1000) - 30 * 86_400

  const recent = await db
    .select({
      sourceId: schema.fetches.sourceId,
      n: sql<number>`count(*)`,
      errors: sql<number>`sum(case when ${schema.fetches.error} is not null or ${schema.fetches.httpStatus} >= 400 then 1 else 0 end)`,
      blocked: sql<number>`sum(case when ${schema.fetches.robotsAllowed} = 0 then 1 else 0 end)`,
    })
    .from(schema.fetches)
    .where(sql`${schema.fetches.requestedAt} >= ${since}`)
    .groupBy(schema.fetches.sourceId)
    .all()

  const flags = await db
    .select({ sourceId: schema.priceObservations.sourceId, n: sql<number>`count(*)` })
    .from(schema.priceObservations)
    .where(sql`${schema.priceObservations.qualityFlags} is not null`)
    .groupBy(schema.priceObservations.sourceId)
    .all()

  /* Not every source writes prices.
   *
   * `sourceCatalogue` counts observations and statistics, which are two
   * of the five things a source can write. Judged on those alone the
   * exchange-rate feeds, the ZETDC tariff and the editorial rent bands
   * all read as "active and has never written a record" — a false alarm
   * on four of the twelve sources, and the fastest way to teach whoever
   * is on call to ignore this page. */
  const [rates, tariffRows, housing] = await Promise.all([
    db
      .select({
        sourceId: schema.exchangeRates.sourceId,
        n: sql<number>`count(*)`,
        latest: sql<string>`max(${schema.exchangeRates.observedAt})`,
      })
      .from(schema.exchangeRates)
      .groupBy(schema.exchangeRates.sourceId)
      .all(),
    db
      .select({
        sourceId: schema.tariffs.sourceId,
        n: sql<number>`count(*)`,
        latest: sql<string>`max(${schema.tariffs.validFrom})`,
      })
      .from(schema.tariffs)
      .groupBy(schema.tariffs.sourceId)
      .all(),
    db
      .select({
        sourceId: schema.housingRanges.sourceId,
        n: sql<number>`count(*)`,
        latest: sql<string>`max(${schema.housingRanges.observedAt})`,
      })
      .from(schema.housingRanges)
      .where(sql`${schema.housingRanges.sourceId} is not null`)
      .groupBy(schema.housingRanges.sourceId)
      .all(),
  ])

  const otherWrites = new Map<string, { n: number; latest: string | null }>()
  for (const set of [rates, tariffRows, housing]) {
    for (const r of set) {
      if (!r.sourceId) continue
      const prev = otherWrites.get(r.sourceId)
      otherWrites.set(r.sourceId, {
        n: (prev?.n ?? 0) + Number(r.n),
        latest: !prev?.latest || (r.latest && r.latest > prev.latest) ? r.latest : prev.latest,
      })
    }
  }

  return sources.map((s) => {
    const r = recent.find((x) => x.sourceId === s.id)
    const recentFetches = Number(r?.n ?? 0)
    const recentErrors = Number(r?.errors ?? 0)
    const robotsBlocked = Number(r?.blocked ?? 0)
    const flagged = Number(flags.find((x) => x.sourceId === s.id)?.n ?? 0)
    const other = otherWrites.get(s.id)
    const rows = s.observations + s.statistics + (other?.n ?? 0)

    const newest = [s.latestObserved, other?.latest]
      .filter((d): d is string => !!d)
      .sort()
      .pop() ?? null
    const ageDays = newest
      ? Math.round((Date.now() - new Date(newest).getTime()) / 86_400_000)
      : null

    let state: SourceState = 'healthy'
    /* Not everything healthy is a collector. The editorial rent bands are
       written by hand and fetched from nowhere, and telling an
       administrator they are "fetching normally" is a small lie that
       makes the rest of this page less believable. */
    let reason =
      s.fetches === 0
        ? 'Maintained by hand rather than collected, and current.'
        : 'Fetching, writing, and current.'

    if (!s.isActive) {
      state = 'inactive'
      reason = 'Switched off. Its collector is skipped and nothing it gave us was deleted.'
    } else if (robotsBlocked > 0 && robotsBlocked >= recentFetches) {
      state = 'blocked'
      reason = `Every request in the last month was declined by robots.txt. The policy is working; this source is simply not collectable.`
    } else if (recentFetches > 0 && recentErrors >= recentFetches) {
      state = 'failing'
      reason = `All ${recentFetches} request${recentFetches === 1 ? '' : 's'} in the last month errored or returned 4xx/5xx.`
    } else if (recentFetches > 0 && recentErrors > recentFetches / 2) {
      state = 'failing'
      reason = `${recentErrors} of ${recentFetches} requests in the last month failed.`
    } else if (recentFetches > 0 && rows === 0) {
      state = 'silent'
      reason = 'Fetching successfully and writing nothing — the parser is probably reading a page that changed.'
    } else if (rows > 0 && flagged > rows / 4) {
      state = 'flagged'
      reason = `${flagged} of ${rows} records carry a validation flag, so most of what this writes is not usable as-is.`
    } else if (ageDays != null && ageDays > 120) {
      state = 'stale'
      reason = `Nothing newer than ${ageDays} days. Active, but no longer contributing current figures.`
    } else if (rows === 0) {
      state = 'silent'
      /* Never tried and tried-but-empty are different problems: one is
         a collector nobody wired up, the other is a collector that runs
         and brings nothing home. */
      reason =
        s.fetches === 0
          ? 'Configured, but no collector has ever fetched from it. Anything credited to it is coming from somewhere else.'
          : 'Has fetched before and never written a record.'
    }

    return { ...s, state, reason, recentFetches, recentErrors, robotsBlocked, flagged, ageDays, rows }
  })
}

/**
 * A figure and the observation before it.
 *
 * The front page shows trend arrows, and an arrow is a claim: this
 * number moved, in this direction, by this much. It is only ever drawn
 * from two observations we actually hold. Where there is no earlier
 * reading — the cash rate has exactly one — `previous` is null and the
 * arrow is simply not drawn, rather than a flat line being invented to
 * fill the space.
 */
export type WithPrevious = {
  value: number
  observedAt: string
  previous: { value: number; observedAt: string } | null
}

const changed = (a: number, b: number) => Math.abs(a - b) > 1e-9

/**
 * What a US dollar officially buys, and the last reading that differed.
 *
 * The Reserve Bank's own site sits behind bot protection, so these come
 * from the mirror that republishes them, carrying the date the bank
 * actually set each figure on. It publishes the rand and the pula
 * alongside the ZiG — the two currencies Zimbabweans price imports and
 * cross-border trips in — so all three are held on the same daily
 * series and can be shown together without mixing sources.
 */
export async function officialRateTrend(quote: string): Promise<WithPrevious | null> {
  const rows = await db
    .select({ rate: schema.exchangeRates.rate, observedAt: schema.exchangeRates.observedAt })
    .from(schema.exchangeRates)
    .where(
      and(
        eq(schema.exchangeRates.basis, 'official'),
        eq(schema.exchangeRates.base, 'USD'),
        eq(schema.exchangeRates.quote, quote),
      ),
    )
    .orderBy(desc(schema.exchangeRates.observedAt))
    .limit(90)
    .all()

  if (!rows.length) return null

  /* Two sources can republish the same day's rate a hundredth apart, so
     the reading shown is the highest of that day rather than whichever
     row the index happened to return first — otherwise the figure could
     change between one render and the next without the rate moving. */
  const latestDay = rows[0].observedAt
  const sameDay = rows.filter((r) => r.observedAt === latestDay)
  const value = Math.max(...sameDay.map((r) => r.rate))

  /* The most recent reading that is actually a different number. A rate
     held flat for a week should not read as "down since yesterday"
     because a mirror restated it by a hundredth. */
  const prior = rows.find((r) => r.observedAt < latestDay && changed(r.rate, value))

  return {
    value,
    observedAt: latestDay,
    previous: prior ? { value: prior.rate, observedAt: prior.observedAt } : null,
  }
}

/** Latest price for each item, with the previous dated observation. */
export async function priceTrend(itemIds: string[]): Promise<Map<string, WithPrevious>> {
  if (!itemIds.length) return new Map()

  const rows = await db
    .select({
      itemId: schema.priceObservations.itemId,
      min: schema.priceObservations.normValueMin,
      max: schema.priceObservations.normValueMax,
      observedAt: schema.priceObservations.observedAt,
    })
    .from(schema.priceObservations)
    .where(
      and(
        inArray(schema.priceObservations.itemId, itemIds),
        isNull(schema.priceObservations.supersededBy),
        ne(schema.priceObservations.currency, 'ZWL'),
      ),
    )
    .orderBy(desc(schema.priceObservations.observedAt))
    .all()

  const out = new Map<string, WithPrevious>()
  for (const id of itemIds) {
    const mine = rows.filter((r) => r.itemId === id)
    if (!mine.length) continue
    const mid = (r: (typeof mine)[number]) => ((r.min ?? 0) + (r.max ?? r.min ?? 0)) / 2

    const latest = mine[0]
    const prior = mine.find((r) => r.observedAt < latest.observedAt && changed(mid(r), mid(latest)))

    out.set(id, {
      value: mid(latest),
      observedAt: latest.observedAt,
      previous: prior ? { value: mid(prior), observedAt: prior.observedAt } : null,
    })
  }
  return out
}

/**
 * What the shops themselves convert at, averaged.
 *
 * A supermarket sets its own till rate, and it is not the government's.
 * On the day this was written OK and Sai Mart were at 32, Pick n Pay at
 * 31, against an official 26.65 — so the same trolley costs about a
 * fifth more in ZiG than the official rate implies. Showing a grocery
 * total converted at the official rate would be describing a till that
 * does not exist.
 *
 * Only supermarkets count. We also hold a till rate for an internet
 * provider, and averaging that into a grocery rate would be mixing a
 * broadband bill into the price of bread.
 */
export type TillRate = {
  rate: number
  /** How many shops the mean is taken across. */
  shops: number
  names: string[]
  observedAt: string
}

export async function storeTillRate(): Promise<TillRate | null> {
  const rows = await db
    .select({
      rate: schema.exchangeRates.rate,
      retailerId: schema.exchangeRates.retailerId,
      observedAt: schema.exchangeRates.observedAt,
      kind: schema.retailers.kind,
      name: schema.retailers.name,
    })
    .from(schema.exchangeRates)
    .innerJoin(schema.retailers, eq(schema.retailers.id, schema.exchangeRates.retailerId))
    .where(
      and(
        eq(schema.exchangeRates.basis, 'retailer'),
        eq(schema.exchangeRates.base, 'USD'),
        eq(schema.exchangeRates.quote, 'ZWG'),
        eq(schema.retailers.kind, 'supermarket'),
      ),
    )
    .orderBy(desc(schema.exchangeRates.observedAt))
    .all()

  if (!rows.length) return null

  /* One day's readings only. A shop that last published a rate in March
     is not part of today's average. */
  const day = rows[0].observedAt
  const today = rows.filter((r) => r.observedAt === day)

  /* One rate per shop, in case a shop is restated. */
  const byShop = new Map<string, { rate: number; name: string }>()
  for (const r of today) {
    if (r.retailerId && !byShop.has(r.retailerId)) byShop.set(r.retailerId, { rate: r.rate, name: r.name })
  }

  const values = [...byShop.values()]
  if (!values.length) return null

  return {
    rate: values.reduce((a, v) => a + v.rate, 0) / values.length,
    shops: values.length,
    names: values.map((v) => v.name).sort(),
    observedAt: day,
  }
}
