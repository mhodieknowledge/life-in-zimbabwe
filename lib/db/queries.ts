/**
 * Read queries for the site. Server-side only.
 *
 * These are the shared aggregation path: the UI and the AI tool layer both
 * call them, so the two can never disagree about a number.
 */
import { db, schema } from './index'
import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm'
import { REDENOMINATION, type RateBasis } from '../currency'
import { freshnessState, type Volatility } from '../quality'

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

export function latestRates(): RateSnapshot[] {
  const rows = db.select().from(schema.exchangeRates).orderBy(desc(schema.exchangeRates.observedAt)).all()
  const retailers = new Map(db.select().from(schema.retailers).all().map((r) => [r.id, r.name]))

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

export function rateFor(basis: RateBasis, retailerId?: string): RateSnapshot | null {
  return latestRates().find((r) => r.basis === basis && (retailerId ? r.retailerId === retailerId : !r.retailerId)) ?? null
}

/** The official / cash spread — the platform's central fact. */
export function rateSpread(): { official: number; cash: number; spreadPct: number; observedAt: string } | null {
  const rates = latestRates()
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

export function latestStats(series: string[], measure?: string): StatRow[] {
  const rows = db.select().from(schema.officialStatistics).orderBy(desc(schema.officialStatistics.period)).all()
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

export function headlineInflation(): { series: string; label: string; yoy: number | null; mom: number | null; period: string }[] {
  const defs = [
    { series: 'cpi_zwg', label: 'ZiG (ZWG)' },
    { series: 'cpi_usd', label: 'US dollar' },
    { series: 'cpi_weighted', label: 'Weighted' },
  ]
  const rows = latestStats(defs.map((d) => d.series))
  return defs.map((d) => {
    const yoy = rows.find((r) => r.series === d.series && r.measure === 'yoy_pct' && r.geographyId === 'zw')
    const mom = rows.find((r) => r.series === d.series && r.measure === 'mom_pct' && r.geographyId === 'zw')
    return { series: d.series, label: d.label, yoy: yoy?.value ?? null, mom: mom?.value ?? null, period: yoy?.period ?? mom?.period ?? '' }
  })
}

export function provincialInflation(currency: 'ZWG' | 'USD'): { locationId: string; name: string; yoy: number; mom: number }[] {
  const series = currency === 'ZWG' ? 'cpi_zwg_provincial' : 'cpi_usd_provincial'
  const rows = latestStats([series])
  const locations = new Map(db.select().from(schema.locations).all().map((l) => [l.id, l.name]))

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

export function categorySummaries(): CategorySummary[] {
  const cats = db.select().from(schema.categories).orderBy(schema.categories.sortOrder).all()

  const counts = db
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

export function categoryBySlug(slug: string) {
  return db.select().from(schema.categories).where(eq(schema.categories.slug, slug)).get()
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

/** Current-era items in a category, with representative prices. */
export function itemsInCategory(categoryId: string, limit = 60): ItemSummary[] {
  const childIds = db.select({ id: schema.categories.id }).from(schema.categories)
    .where(eq(schema.categories.parentId, categoryId)).all().map((c) => c.id)
  const ids = [categoryId, ...childIds]

  const rows = db
    .select()
    .from(schema.priceObservations)
    .where(and(gte(schema.priceObservations.observedAt, REDENOMINATION.date), isNull(schema.priceObservations.supersededBy)))
    .all()
    .filter((r) => ids.includes(r.categoryId) && r.currency !== 'ZWL' && r.confidence >= 0.15)

  const items = new Map(db.select().from(schema.items).all().map((i) => [i.id, i]))
  const grouped = new Map<string, typeof rows>()
  for (const r of rows) {
    const g = grouped.get(r.itemId) ?? []
    g.push(r)
    grouped.set(r.itemId, g)
  }

  const out: ItemSummary[] = []
  for (const [itemId, obs] of grouped) {
    const item = items.get(itemId)
    if (!item) continue
    const useNorm = obs.every((o) => o.normValueMin != null)
    const vals = obs.map((o) =>
      useNorm ? ((o.normValueMin ?? 0) + (o.normValueMax ?? 0)) / 2 : (o.valueMin + o.valueMax) / 2,
    )
    const sorted = [...vals].sort((a, b) => a - b)
    const newest = obs.reduce((a, b) => (a.observedAt > b.observedAt ? a : b))
    out.push({
      id: itemId,
      name: item.canonicalName,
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

export function dataCoverage() {
  const obs = db.select({
    total: sql<number>`count(*)`,
    current: sql<number>`sum(case when ${schema.priceObservations.observedAt} >= ${REDENOMINATION.date} and ${schema.priceObservations.currency} != 'ZWL' then 1 else 0 end)`,
    items: sql<number>`count(distinct ${schema.priceObservations.itemId})`,
    earliest: sql<string>`min(${schema.priceObservations.observedAt})`,
    latest: sql<string>`max(${schema.priceObservations.observedAt})`,
  }).from(schema.priceObservations).get()

  const stats = db.select({ n: sql<number>`count(*)` }).from(schema.officialStatistics).get()
  const rates = db.select({ n: sql<number>`count(*)` }).from(schema.exchangeRates).get()
  const sources = db.select().from(schema.sources).where(eq(schema.sources.isActive, true)).all()
  const runs = db.select().from(schema.ingestionRuns).orderBy(desc(schema.ingestionRuns.startedAt)).limit(12).all()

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

export function sourceCatalogue() {
  const sources = db.select().from(schema.sources).all()
  const counts = db
    .select({ sourceId: schema.priceObservations.sourceId, n: sql<number>`count(*)`, latest: sql<string>`max(${schema.priceObservations.observedAt})` })
    .from(schema.priceObservations)
    .groupBy(schema.priceObservations.sourceId)
    .all()
  const statCounts = db
    .select({ sourceId: schema.officialStatistics.sourceId, n: sql<number>`count(*)` })
    .from(schema.officialStatistics)
    .groupBy(schema.officialStatistics.sourceId)
    .all()
  const fetchStats = db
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

export function locations(kind?: string) {
  const all = db.select().from(schema.locations).all()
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
}

/**
 * Items whose price has actually moved between two observed periods.
 *
 * A trend is only reported where two distinct periods exist in the same
 * currency. Items with a single observation return nothing rather than a
 * fabricated zero, and cross-era pairs are excluded because a ZWL value and
 * a ZiG value are not comparable.
 */
export function priceMovers(limit = 6): Mover[] {
  const rows = db
    .select()
    .from(schema.priceObservations)
    .where(isNull(schema.priceObservations.supersededBy))
    .all()

  const items = new Map(db.select().from(schema.items).all().map((i) => [i.id, i]))
  const byItem = new Map<string, typeof rows>()
  for (const r of rows) {
    const g = byItem.get(r.itemId) ?? []
    g.push(r)
    byItem.set(r.itemId, g)
  }

  const out: Mover[] = []

  for (const [itemId, obs] of byItem) {
    const item = items.get(itemId)
    if (!item) continue

    // One currency only; mixing eras would compare incomparable units.
    const currencies = new Set(obs.map((o) => o.currency))
    if (currencies.size !== 1) continue
    const currency = [...currencies][0]
    if (currency === 'ZWL') continue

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
        const s = [...vals].sort((a, b) => a - b)
        return { period: p, value: s[Math.floor(s.length / 2)] }
      })
      .sort((a, b) => a.period.localeCompare(b.period))

    const current = periods[periods.length - 1]
    const previous = periods[periods.length - 2]
    if (!previous.value) continue

    const changePct = ((current.value - previous.value) / previous.value) * 100
    if (!Number.isFinite(changePct) || Math.abs(changePct) < 0.5) continue

    const newest = obs.reduce((a, b) => (a.observedAt > b.observedAt ? a : b))

    out.push({
      itemId,
      name: item.canonicalName,
      categoryId: newest.categoryId,
      current: current.value,
      previous: previous.value,
      changePct,
      currency,
      unit: newest.normUnit,
      observedAt: newest.observedAt,
      series: periods.slice(-12).map((p) => p.value),
    })
  }

  return out.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct)).slice(0, limit)
}

/** Aggregate current-era observation counts for a set of category ids. */
export function countForCategories(categoryIds: string[]): { count: number; latest: string | null } {
  const rows = db
    .select()
    .from(schema.priceObservations)
    .where(isNull(schema.priceObservations.supersededBy))
    .all()
    .filter(
      (o) =>
        categoryIds.includes(o.categoryId) &&
        o.observedAt >= REDENOMINATION.date &&
        o.currency !== 'ZWL' &&
        o.confidence >= 0.15,
    )

  if (!rows.length) return { count: 0, latest: null }
  const items = new Set(rows.map((r) => r.itemId))
  const latest = rows.reduce((a, b) => (a.observedAt > b.observedAt ? a : b)).observedAt
  return { count: items.size, latest }
}

/**
 * Items priced at a specific place.
 *
 * `itemsInCategory` is national. A city page that shows national produce
 * prices under a local heading is a lie by placement, so the city view uses
 * this instead: observations whose locationId is the city or one of its
 * markets, and nothing else.
 */
export function itemsAtLocation(locationIds: string[], limit = 24): ItemSummary[] {
  if (!locationIds.length) return []

  const rows = db
    .select()
    .from(schema.priceObservations)
    .where(and(gte(schema.priceObservations.observedAt, REDENOMINATION.date), isNull(schema.priceObservations.supersededBy)))
    .all()
    .filter((r) => r.locationId != null && locationIds.includes(r.locationId) && r.currency !== 'ZWL' && r.confidence >= 0.15)

  const items = new Map(db.select().from(schema.items).all().map((i) => [i.id, i]))
  const grouped = new Map<string, typeof rows>()
  for (const r of rows) {
    const g = grouped.get(r.itemId) ?? []
    g.push(r)
    grouped.set(r.itemId, g)
  }

  const out: ItemSummary[] = []
  for (const [itemId, obs] of grouped) {
    const item = items.get(itemId)
    if (!item) continue
    const useNorm = obs.every((o) => o.normValueMin != null)
    const vals = obs.map((o) =>
      useNorm ? ((o.normValueMin ?? 0) + (o.normValueMax ?? 0)) / 2 : (o.valueMin + o.valueMax) / 2,
    )
    const sorted = [...vals].sort((a, b) => a - b)
    const newest = obs.reduce((a, b) => (a.observedAt > b.observedAt ? a : b))
    out.push({
      id: itemId,
      name: item.canonicalName,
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
