/**
 * Read queries for the site. Server-side only.
 *
 * These are the shared aggregation path: the UI and the AI tool layer both
 * call them, so the two can never disagree about a number.
 */
import { db, schema } from './index'
import { and, desc, eq, gte, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm'
import { memo, refCategories, refLocations, refRates, refRetailerNames, refSources } from './reference'
import { fromSnapshot, sharedCache, snapshotsEnabled } from './snapshot'
import { LIVE_PRICE_FLOOR } from '../calc/prices'
import { REDENOMINATION, type RateBasis } from '../currency'
import { freshnessState, type Volatility } from '../quality'
import { aisleFor, type AisleId } from '../taxonomy/aisles'
import { productKeyFor } from '../taxonomy/product-images'
import { displayName, packOf, packProductId, splitPackProductId, type Pack } from '../packs'
import { EXPLORE_GROUPS } from '../taxonomy'
import { RETAILERS } from '../../data/reference'

/**
 * Views read from pre-computed snapshots on a hosted database
 * (lib/db/snapshot.ts). The version in each key changes whenever a view's
 * shape does, so new code never reads an old shape back: it computes the
 * view live once and stores it under the new key.
 */
export const VIEW = {
  pooled: 'pooled:v2',
  itemsIn: (categoryId: string) => `items-in:v2:${categoryId}`,
  categories: 'category-summaries:v1',
  movers: 'movers:v1',
  trendCandidates: (minMonths: number) => `trend-candidates:v1:${minMonths}`,
  coverage: 'coverage:v1',
  stores: 'stores:v1',
  shoppable: (limit: number) => `shoppable:v1:${limit}`,
  priceHealth: 'price-health:v1',
  countFor: (categoryIds: string[]) => `count-for:v1:${categoryIds.join(',')}`,
  itemCatalogue: 'item-catalogue:v1',
  sourceCatalogue: 'source-catalogue:v1',
} as const

/** The most movers any caller asks for; smaller requests are a slice. */
const MOVERS_KEPT = 24
/** The most items of one category any caller asks for. */
const ITEMS_KEPT = 5000
/** The shelf sizes callers ask for. */
const SHOPPABLE_LIMITS = [300, 1000]

/**
 * Every snapshot the collector workflow builds, with how to compute it.
 * One list, so a view added here is built without a second place to
 * remember.
 */
export async function snapshotJobs(): Promise<[string, () => Promise<unknown>][]> {
  const cats = await refCategories()
  return [
    [VIEW.pooled, loadPooledAll],
    [VIEW.categories, loadCategorySummaries],
    [VIEW.movers, () => loadMovers(MOVERS_KEPT)],
    [VIEW.trendCandidates(4), () => loadTrendCandidates(4)],
    [VIEW.coverage, loadDataCoverage],
    [VIEW.stores, loadStores],
    [VIEW.priceHealth, loadPriceHealth],
    [VIEW.itemCatalogue, loadItemCatalogue],
    [VIEW.sourceCatalogue, loadSourceCatalogue],
    ...SHOPPABLE_LIMITS.map((n): [string, () => Promise<unknown>] => [VIEW.shoppable(n), () => loadShoppable(n)]),
    ...cats.map((c): [string, () => Promise<unknown>] => [VIEW.itemsIn(c.id), () => loadItemsInCategory(c.id)]),
    ...EXPLORE_GROUPS.map((g): [string, () => Promise<unknown>] => [VIEW.countFor(g.categories), () => loadCountForCategories(g.categories)]),
  ]
}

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

/* Whose till rates count as a shop's rate: supermarkets and markets.
   The rate feed also carries an internet provider's, which is a
   broadband bill's rate, not a shop's. */
const TILL_RATE_SHOPS = new Set(RETAILERS.filter((r) => r.kind === 'supermarket' || r.kind === 'market').map((r) => r.id))

export async function latestRates(): Promise<RateSnapshot[]> {
  const rows = [...(await refRates())].sort((a, b) => b.observedAt.localeCompare(a.observedAt))
  const retailers = (await refRetailerNames())

  const seen = new Map<string, RateSnapshot>()
  for (const r of rows) {
    if (r.retailerId && !TILL_RATE_SHOPS.has(r.retailerId)) continue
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

/* A thousand-odd rows that change once a month; shared across instances
   rather than read afresh by every one. */
const loadStatRows = sharedCache('official-statistics', async () =>
  await db.select().from(schema.officialStatistics).orderBy(desc(schema.officialStatistics.period)).all(),
)

export async function latestStats(series: string[], measure?: string): Promise<StatRow[]> {
  const rows = await memo('official-statistics', loadStatRows)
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
  const list = await memo('category-summaries', () => fromSnapshot(VIEW.categories, loadCategorySummaries))
  /* Freshness is worked out on reading, not taken from the snapshot: a
     view built this morning must not call something "current" at night
     that has aged out since. */
  return list.map((c) => {
    const age = c.latestObserved ? (Date.now() - new Date(c.latestObserved).getTime()) / 86_400_000 : null
    return { ...c, freshness: age != null ? freshnessState(age, c.volatility) : null }
  })
}

async function loadCategorySummaries(): Promise<CategorySummary[]> {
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
  /**
   * Unique per row where one item is listed once per pack: `item@pack`.
   * `id` stays the item's, for links and lookups by item.
   */
  key?: string
  /** The pack the prices are for, "2 kg"; "" for a single thing. Only on pack rows. */
  pack?: string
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
 * Summarise the observations matching `where`, one row per item.
 *
 * The median rule, the normalised-unit decision and the "newest row wins"
 * choice for unit and currency are product decisions with tests behind
 * them, not incidental arithmetic — and they are all still made exactly as
 * before. What moved is where: they used to run here, over every matching
 * observation copied out of the database into JavaScript objects. A
 * category of groceries is well over a hundred thousand rows once a year
 * of daily shelf readings has built up, and copying them out took four to
 * five seconds, on the one thread that also serves every other request.
 * SQLite does the same work over its own rows in a fraction of that and
 * hands back one row per item.
 *
 * The rules, as SQL:
 *   - normalised values are used for an item only when every one of its
 *     rows has a normalised minimum;
 *   - a row's value is the middle of its range (a missing normalised
 *     maximum counts as zero, as it always has);
 *   - the median is the upper middle on an even count;
 *   - unit, currency and category come from the newest reading, the
 *     later-written one on a tie.
 */
type SummaryRow = {
  id: string
  name: string | null
  categoryId: string
  normUnit: string | null
  rawUnit: string
  currency: string
  useNorm: number
  median: number
  min: number
  max: number
  n: number
  observedAt: string
  retailers: number
}

async function summariseInSql(where: SQL | undefined, limit: number): Promise<ItemSummary[]> {
  const po = schema.priceObservations
  const rows = await db.all<SummaryRow>(sql`
    WITH f AS (
      SELECT ${po.id} AS id, ${po.itemId} AS item_id, ${schema.items.canonicalName} AS item_name,
             ${po.categoryId} AS category_id, ${po.retailerId} AS retailer_id, ${po.currency} AS currency,
             ${po.normUnit} AS norm_unit, ${po.rawUnit} AS raw_unit, ${po.observedAt} AS observed_at,
             ${po.normValueMin} AS nmin, ${po.normValueMax} AS nmax, ${po.valueMin} AS vmin, ${po.valueMax} AS vmax
      FROM ${po}
      INNER JOIN ${schema.items} ON ${schema.items.id} = ${po.itemId}
      WHERE ${where}
    ),
    g AS (
      SELECT item_id, count(*) AS n, min(nmin IS NOT NULL) AS use_norm,
             count(DISTINCT nullif(retailer_id, '')) AS retailers
      FROM f GROUP BY item_id
    ),
    v AS (
      SELECT f.*, g.n, g.use_norm, g.retailers,
             CASE WHEN g.use_norm THEN (f.nmin + coalesce(f.nmax, 0)) / 2.0 ELSE (f.vmin + f.vmax) / 2.0 END AS val
      FROM f JOIN g ON g.item_id = f.item_id
    ),
    r AS (
      SELECT v.*,
             row_number() OVER (PARTITION BY item_id ORDER BY val) AS rn_val,
             row_number() OVER (PARTITION BY item_id ORDER BY observed_at DESC, id DESC) AS rn_new
      FROM v
    )
    SELECT item_id AS id, max(item_name) AS name,
           max(n) AS n, max(use_norm) AS useNorm, max(retailers) AS retailers,
           min(val) AS min, max(val) AS max,
           max(CASE WHEN rn_val = n / 2 + 1 THEN val END) AS median,
           max(CASE WHEN rn_new = 1 THEN category_id END) AS categoryId,
           max(CASE WHEN rn_new = 1 THEN norm_unit END) AS normUnit,
           max(CASE WHEN rn_new = 1 THEN raw_unit END) AS rawUnit,
           max(CASE WHEN rn_new = 1 THEN currency END) AS currency,
           max(observed_at) AS observedAt
    FROM r
    GROUP BY item_id
  `)

  const out: ItemSummary[] = []
  for (const r of rows) {
    if (!r.name) continue
    const useNorm = Number(r.useNorm) === 1
    out.push({
      id: r.id,
      name: r.name,
      categoryId: r.categoryId,
      unit: useNorm ? r.normUnit : `${r.rawUnit} (as sold)`,
      median: Number(r.median),
      min: Number(r.min),
      max: Number(r.max),
      currency: r.currency,
      n: Number(r.n),
      observedAt: r.observedAt,
      retailers: Number(r.retailers),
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
  const all = await memo(`items-in:${categoryId}`, () =>
    fromSnapshot(VIEW.itemsIn(categoryId), () => loadItemsInCategory(categoryId)),
  )
  return all.slice(0, limit)
}

async function loadItemsInCategory(categoryId: string): Promise<ItemSummary[]> {
  const ids = [categoryId, ...(await refCategories()).filter((c) => c.parentId === categoryId).map((c) => c.id)]
  return summarisePacksInSql(and(CURRENT_ERA, inArray(schema.priceObservations.categoryId, ids)), ITEMS_KEPT)
}

type PackSummaryRow = {
  id: string
  name: string | null
  categoryId: string
  normUnit: string | null
  rawUnit: string
  rawQuantity: number | null
  packQty: number | null
  currency: string
  median: number
  min: number
  max: number
  n: number
  observedAt: string
  retailers: number
}

/**
 * Like summariseInSql, one row per item *and pack*, priced by the pack.
 *
 * A category page is a price list, and a price list reads the way the
 * shelf does: sugar, 2 kg, US$2.90; sugar, 1 kg, US$1.50. Not sugar at
 * US$1.45 a kilogram, which is a number no shop has on its label. The
 * pack is the pack price over the unit price, as on the shelf
 * (lib/packs.ts); a reading with no unit price is its own pack, "as
 * sold". Otherwise the rules are summariseInSql's: the median is the
 * upper middle, and unit, currency and category are the newest reading's.
 */
async function summarisePacksInSql(where: SQL | undefined, limit: number): Promise<ItemSummary[]> {
  const po = schema.priceObservations
  const rows = await db.all<PackSummaryRow>(sql`
    WITH f AS (
      SELECT ${po.id} AS id, ${po.itemId} AS item_id, ${schema.items.canonicalName} AS item_name,
             ${po.categoryId} AS category_id, ${po.retailerId} AS retailer_id, ${po.currency} AS currency,
             ${po.normUnit} AS norm_unit, ${po.rawUnit} AS raw_unit, ${po.rawQuantity} AS raw_quantity,
             ${po.observedAt} AS observed_at, (${po.valueMin} + ${po.valueMax}) / 2.0 AS val,
             CASE WHEN ${po.normValueMin} > 0 AND ${po.normUnit} IS NOT NULL
                  THEN round(${po.valueMin} / ${po.normValueMin}, 4) END AS pack_qty
      FROM ${po}
      INNER JOIN ${schema.items} ON ${schema.items.id} = ${po.itemId}
      WHERE ${where}
    ),
    k AS (
      SELECT f.*, coalesce(norm_unit, raw_unit) || ':' || coalesce(pack_qty, raw_quantity) AS pk FROM f
    ),
    g AS (
      SELECT item_id, pk, count(*) AS n, count(DISTINCT nullif(retailer_id, '')) AS retailers
      FROM k GROUP BY item_id, pk
    ),
    r AS (
      SELECT k.*, g.n, g.retailers,
             row_number() OVER (PARTITION BY k.item_id, k.pk ORDER BY val) AS rn_val,
             row_number() OVER (PARTITION BY k.item_id, k.pk ORDER BY observed_at DESC, id DESC) AS rn_new
      FROM k JOIN g ON g.item_id = k.item_id AND g.pk = k.pk
    )
    SELECT item_id AS id, max(item_name) AS name,
           max(n) AS n, max(retailers) AS retailers,
           min(val) AS min, max(val) AS max,
           max(CASE WHEN rn_val = n / 2 + 1 THEN val END) AS median,
           max(CASE WHEN rn_new = 1 THEN category_id END) AS categoryId,
           max(CASE WHEN rn_new = 1 THEN norm_unit END) AS normUnit,
           max(CASE WHEN rn_new = 1 THEN raw_unit END) AS rawUnit,
           max(CASE WHEN rn_new = 1 THEN raw_quantity END) AS rawQuantity,
           max(CASE WHEN rn_new = 1 THEN pack_qty END) AS packQty,
           max(CASE WHEN rn_new = 1 THEN currency END) AS currency,
           max(observed_at) AS observedAt
    FROM r
    GROUP BY item_id, pk
  `)

  const out: ItemSummary[] = []
  for (const r of rows) {
    if (!r.name) continue
    const pack = r.packQty != null && r.normUnit
      ? packOf(Number(r.packQty), r.normUnit, { rawUnit: r.rawUnit, name: r.name })
      : { key: `x-${r.rawUnit.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Number(r.rawQuantity ?? 1)}`, label: `${r.rawUnit} (as sold)` }
    out.push({
      id: r.id,
      key: packProductId(r.id, pack.key),
      pack: pack.label,
      name: displayName(r.name),
      categoryId: r.categoryId,
      unit: r.normUnit ?? `${r.rawUnit} (as sold)`,
      median: Number(r.median),
      min: Number(r.min),
      max: Number(r.max),
      currency: r.currency,
      n: Number(r.n),
      observedAt: r.observedAt,
      retailers: Number(r.retailers),
    })
  }

  return out.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, limit)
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
  return summariseInSql(and(CURRENT_ERA, inArray(schema.priceObservations.itemId, itemIds)), itemIds.length)
}

export async function dataCoverage(): Promise<Awaited<ReturnType<typeof loadDataCoverage>>> {
  return memo('data-coverage', () => fromSnapshot(VIEW.coverage, loadDataCoverage))
}

/**
 * How current the held prices are, for the health check: how many there
 * are in a current currency, how many inside ninety days, and the date of
 * the middle one. Two passes over the price table — a snapshot on a
 * hosted database, so a monitor polling /api/health costs one row read.
 */
export async function priceHealth(): Promise<{ total: number; current: number; fresh: number; medianObservedAt: string | null }> {
  return memo('price-health', () => fromSnapshot(VIEW.priceHealth, loadPriceHealth))
}

async function loadPriceHealth() {
  const freshCutoff = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10)
  const po = schema.priceObservations
  const row = await db
    .select({
      total: sql<number>`count(*)`,
      current: sql<number>`coalesce(sum(case when ${po.currency} != 'ZWL' then 1 else 0 end), 0)`,
      fresh: sql<number>`coalesce(sum(case when ${po.currency} != 'ZWL' and ${po.observedAt} >= ${freshCutoff} then 1 else 0 end), 0)`,
    })
    .from(po)
    .get()
  const current = Number(row?.current ?? 0)
  /* The middle reading by date, fetched as one row rather than by loading
     every date and sorting them. */
  const middle = current
    ? await db
        .select({ observedAt: po.observedAt })
        .from(po)
        .where(sql`${po.currency} != 'ZWL'`)
        .orderBy(desc(po.observedAt))
        .limit(1)
        .offset(Math.floor(current / 2))
        .get()
    : undefined
  return {
    total: Number(row?.total ?? 0),
    current,
    fresh: Number(row?.fresh ?? 0),
    medianObservedAt: middle?.observedAt ?? null,
  }
}

async function loadDataCoverage() {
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

/**
 * Every item, with whether it has a price the pricing engine would quote,
 * for the assistant's product search. Searching the items table directly
 * scanned all of it on every search, and the assistant searches on most
 * questions; on a hosted database this is one pre-computed row instead.
 */
export type CatalogueItem = { id: string; name: string; categoryId: string; unit: string; priced: boolean }

async function loadItemCatalogue(): Promise<CatalogueItem[]> {
  const items = await db
    .select({ id: schema.items.id, name: schema.items.canonicalName, categoryId: schema.items.categoryId, unit: schema.items.canonicalUnit })
    .from(schema.items)
    .all()
  /* The same floor get_price uses: "has a price" in search and in pricing
     have to be one question. */
  const priced = new Set(
    (await db
      .selectDistinct({ itemId: schema.priceObservations.itemId })
      .from(schema.priceObservations)
      .where(and(gte(schema.priceObservations.observedAt, LIVE_PRICE_FLOOR), ne(schema.priceObservations.currency, 'ZWL')))
      .all()).map((r) => r.itemId),
  )
  return items.map((i) => ({ ...i, priced: priced.has(i.id) }))
}

export async function itemCatalogue(): Promise<CatalogueItem[]> {
  return snapshotsEnabled() ? memo('item-catalogue', () => fromSnapshot(VIEW.itemCatalogue, loadItemCatalogue)) : loadItemCatalogue()
}

/**
 * Each source with how much it has given us. Counting by source reads the
 * whole price table, so on a hosted database it is a pre-computed view,
 * as of the last collection.
 */
export async function sourceCatalogue(): Promise<Awaited<ReturnType<typeof loadSourceCatalogue>>> {
  return snapshotsEnabled() ? memo('source-catalogue', () => fromSnapshot(VIEW.sourceCatalogue, loadSourceCatalogue)) : loadSourceCatalogue()
}

async function loadSourceCatalogue() {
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
  const kept = await memo('movers', () => fromSnapshot(VIEW.movers, () => loadMovers(MOVERS_KEPT)))
  return kept.slice(0, limit)
}

async function loadMovers(limit: number): Promise<Mover[]> {
  const po = schema.priceObservations

  /*
   * One row per item per month: the month's median, and how many readings
   * it rests on. This used to copy every observation of every candidate
   * item out of the database — over two hundred thousand rows once a few
   * months of daily shelf readings had built up, nearly nine seconds on
   * the thread that serves every other request — and take the monthly
   * medians here. The rules are unchanged:
   *
   *   - an item qualifies only with two distinct months in one currency
   *     that is not ZWL (the candidate filter);
   *   - a reading's value is the middle of its normalised range where
   *     both ends are held, of its raw range otherwise;
   *   - a month's figure is its median, the upper middle on an even
   *     count, so a single odd seller cannot create a "movement".
   */
  const monthly = await db.all<{ itemId: string; name: string | null; currency: string; period: string; median: number; n: number }>(sql`
    WITH cand AS (
      SELECT ${po.itemId} AS item_id, min(${po.currency}) AS currency
      FROM ${po}
      WHERE ${po.supersededBy} IS NULL
      GROUP BY ${po.itemId}
      HAVING count(DISTINCT ${po.currency}) = 1
         AND min(${po.currency}) != 'ZWL'
         AND count(DISTINCT substr(${po.observedAt}, 1, 7)) >= 2
    ),
    f AS (
      SELECT ${po.itemId} AS item_id, ${schema.items.canonicalName} AS name, cand.currency AS currency,
             substr(${po.observedAt}, 1, 7) AS period,
             CASE WHEN ${po.normValueMin} IS NOT NULL AND ${po.normValueMax} IS NOT NULL
                  THEN (${po.normValueMin} + ${po.normValueMax}) / 2.0
                  ELSE (${po.valueMin} + ${po.valueMax}) / 2.0 END AS val
      FROM ${po}
      INNER JOIN cand ON cand.item_id = ${po.itemId}
      INNER JOIN ${schema.items} ON ${schema.items.id} = ${po.itemId}
      WHERE ${po.supersededBy} IS NULL
    ),
    r AS (
      SELECT f.*,
             row_number() OVER (PARTITION BY item_id, period ORDER BY val) AS rn,
             count(*) OVER (PARTITION BY item_id, period) AS cnt
      FROM f
    )
    SELECT item_id AS itemId, max(name) AS name, max(currency) AS currency, period,
           max(CASE WHEN rn = cnt / 2 + 1 THEN val END) AS median, max(cnt) AS n
    FROM r
    GROUP BY item_id, period
    ORDER BY item_id, period
  `)

  const byItem = new Map<string, typeof monthly>()
  for (const m of monthly) {
    const list = byItem.get(m.itemId)
    if (list) list.push(m)
    else byItem.set(m.itemId, [m])
  }

  type Ranked = {
    itemId: string; name: string; currency: string
    current: { period: string; value: number; n: number }
    previous: { period: string; value: number }
    changePct: number; series: number[]
  }
  const ranked: Ranked[] = []

  for (const [itemId, periods] of byItem) {
    const name = periods.find((p) => p.name)?.name
    if (!name || periods.length < 2) continue

    const current = periods[periods.length - 1]
    const previous = periods[periods.length - 2]
    const cur = Number(current.median)
    const prev = Number(previous.median)
    if (!prev) continue

    const changePct = ((cur - prev) / prev) * 100
    if (!Number.isFinite(changePct) || Math.abs(changePct) < 0.5) continue

    ranked.push({
      itemId,
      name,
      currency: current.currency,
      current: { period: current.period, value: cur, n: Number(current.n) },
      previous: { period: previous.period, value: prev },
      changePct,
      series: periods.slice(-12).map((p) => Number(p.median)),
    })
  }

  const top = ranked.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct)).slice(0, limit)
  if (!top.length) return []

  /* Provenance for the few that made the list: the newest reading of
     each, the later-written one on a tie. */
  const newest = await db.all<{
    itemId: string; categoryId: string; retailerId: string | null; locationId: string | null
    sourceId: string | null; normUnit: string | null; observedAt: string
  }>(sql`
    SELECT itemId, categoryId, retailerId, locationId, sourceId, normUnit, observedAt FROM (
      SELECT ${po.itemId} AS itemId, ${po.categoryId} AS categoryId, ${po.retailerId} AS retailerId,
             ${po.locationId} AS locationId, ${po.sourceId} AS sourceId, ${po.normUnit} AS normUnit,
             ${po.observedAt} AS observedAt,
             row_number() OVER (PARTITION BY ${po.itemId} ORDER BY ${po.observedAt} DESC, ${po.id} DESC) AS rn
      FROM ${po}
      WHERE ${po.supersededBy} IS NULL AND ${inArray(po.itemId, top.map((t) => t.itemId))}
    ) WHERE rn = 1
  `)
  const newestById = new Map(newest.map((n) => [n.itemId, n]))

  /* Reference tables, memoised, so naming the shop and the town costs no
     extra round trip however many movers come back. */
  const retailerName = await refRetailerNames()
  const locationName = new Map((await refLocations()).map((l) => [l.id, l.name]))
  const sourceById = new Map((await refSources()).map((x) => [x.id, x]))
  const essentialCategory = new Set((await refCategories()).filter((c) => c.isEssential).map((c) => c.id))

  const out: Mover[] = []
  for (const t of top) {
    const n = newestById.get(t.itemId)
    if (!n) continue
    const src = n.sourceId ? sourceById.get(n.sourceId) : undefined
    out.push({
      itemId: t.itemId,
      name: t.name,
      categoryId: n.categoryId,
      current: t.current.value,
      previous: t.previous.value,
      changePct: t.changePct,
      currency: t.currency,
      unit: n.normUnit,
      observedAt: n.observedAt,
      series: t.series,
      retailer: n.retailerId ? retailerName.get(n.retailerId) ?? null : null,
      place: n.locationId ? locationName.get(n.locationId) ?? null : null,
      source: src ? { name: src.name, kind: src.kind } : null,
      previousPeriod: t.previous.period,
      currentObservations: t.current.n,
      essential: essentialCategory.has(n.categoryId),
    })
  }
  return out
}

/** Aggregate current-era observation counts for a set of category ids. */
export async function countForCategories(categoryIds: string[]): Promise<{ count: number; latest: string | null }> {
  if (!categoryIds.length) return { count: 0, latest: null }
  return memo(VIEW.countFor(categoryIds), () =>
    fromSnapshot(VIEW.countFor(categoryIds), () => loadCountForCategories(categoryIds)),
  )
}

async function loadCountForCategories(categoryIds: string[]): Promise<{ count: number; latest: string | null }> {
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

  return summariseInSql(and(CURRENT_ERA, inArray(schema.priceObservations.locationId, locationIds)), limit)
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
  return memo(`trend-candidates:${minMonths}`, () =>
    fromSnapshot(VIEW.trendCandidates(minMonths), () => loadTrendCandidates(minMonths)),
  )
}

async function loadTrendCandidates(minMonths: number): Promise<{ id: string; name: string; months: number }[]> {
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
/* Shared across instances like the views: /trends asks for the same
   forty names on every visit. Pairs rather than a Map, because the data
   cache stores JSON. */
const itemNamePairs = sharedCache('item-names', async (ids: string[]) => {
  const rows = await db
    .select({ id: schema.items.id, name: schema.items.canonicalName })
    .from(schema.items)
    .where(inArray(schema.items.id, ids))
    .all()
  return rows.map((r) => [r.id, r.name] as [string, string])
})

/** Names by id. A product in a pack (`item@2kg`) is named by its item. */
export async function itemNames(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const itemIds = [...new Set(ids.map((id) => splitPackProductId(id).itemId))]
  const names = new Map(await itemNamePairs(itemIds))
  const out = new Map<string, string>()
  for (const id of ids) {
    const name = names.get(splitPackProductId(id).itemId)
    if (name) out.set(id, displayName(name))
  }
  return out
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
  return memo('stores-with-prices', () => fromSnapshot(VIEW.stores, loadStores))
}

async function loadStores(): Promise<StoreSummary[]> {
  {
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
  }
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
  return memo(`shoppable:${limit}`, () => fromSnapshot(VIEW.shoppable(limit), () => loadShoppable(limit)))
}

async function loadShoppable(limit: number): Promise<ShoppableItem[]> {
  {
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
  }
}

/* ------------------------------------------------------------------ */
/* The product explorer                                                */
/* ------------------------------------------------------------------ */

export type PooledProduct = {
  /**
   * The product in one pack, `item@pack`: 2 kg and 1 kg of the same sugar
   * are two products, because they are two things on the shelf with two
   * prices.
   */
  id: string
  itemId: string
  /** Fit to print: the shop's bookkeeping taken out (lib/packs.ts). */
  name: string
  categoryId: string
  /** The pack as a shelf label reads it: "2 kg", "pack of 4", "" for one of it. */
  pack: string
  packKey: string
  /** How much is in the pack, in `unit`. */
  packQty: number
  /** The base unit a pack is measured in: kg, l or count. */
  unit: string | null
  /** The pack price: the middle of what the shops charge for this pack. */
  median: number
  low: number
  high: number
  /** The median per unit (per kg, per litre, each), for comparing packs. */
  unitPrice: number
  currency: string
  /**
   * How many shops priced it.
   *
   * It decided the range and was never shown, which left a figure from
   * one shop and a figure from nine looking identical. A median of one
   * is not a median.
   */
  sources: number
  /** Where those readings came from, for citing them. */
  sourceIds: string[]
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

  const all = await pooledAll()
  const filtered = all
    .filter((p) => (opts.aisle && opts.aisle !== 'all' ? aisleFor(p.name) === opts.aisle : true))
    .filter((p) => (query ? p.name.toLowerCase().includes(query) : true))

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages)
  return {
    products: filtered.slice((current - 1) * pageSize, current * pageSize),
    total: filtered.length,
    page: current,
    pages,
  }
}

/**
 * The whole pooled shelf, in display order. Filtering and paging a list
 * this size is microseconds, so each search or aisle no longer runs (or
 * caches) a query of its own.
 */
async function pooledAll(): Promise<PooledProduct[]> {
  return memo('pooled-all', () => fromSnapshot(VIEW.pooled, loadPooledAll))
}

/* A pack a shop has stopped reading is a pack it stopped selling, or one
   an older parser misread: either way not on today's shelf. Measured
   against the same shop's newest reading of the same product, because
   the catalogue is crawled a third a day and a product's own date moves
   only when the shop touches it. */
const PACK_CURRENT_DAYS = 30

type PackRow = {
  itemId: string
  name: string
  categoryId: string
  retailerId: string | null
  sourceId: string
  value: number
  packQty: number | null
  normUnit: string | null
  rawUnit: string
  rawQuantity: number | null
  observedAt: string
}

async function loadPooledAll(): Promise<PooledProduct[]> {
  const po = schema.priceObservations
  /* Each shop's latest price for each product in each pack. The pack is
     the pack price over the unit price: 2.85 for the bag at 1.425 a
     kilogram is a 2 kg bag (lib/packs.ts). */
  const rows = await db.all<PackRow>(sql`
    WITH f AS (
      SELECT ${po.id} AS id, ${po.itemId} AS item_id, ${schema.items.canonicalName} AS name,
             ${schema.items.categoryId} AS category_id, ${po.retailerId} AS retailer_id, ${po.sourceId} AS source_id,
             ${po.valueMin} AS value, ${po.normUnit} AS norm_unit, ${po.rawUnit} AS raw_unit,
             ${po.rawQuantity} AS raw_quantity, ${po.observedAt} AS observed_at,
             CASE WHEN ${po.normValueMin} > 0 AND ${po.normUnit} IS NOT NULL
                  THEN ${po.valueMin} / ${po.normValueMin} END AS pack_qty
      FROM ${po}
      INNER JOIN ${schema.items} ON ${schema.items.id} = ${po.itemId}
      WHERE ${po.currency} = 'USD' AND ${po.valueMin} > 0 AND ${CURRENT_ERA}
    ),
    r AS (
      SELECT f.*, row_number() OVER (
        PARTITION BY item_id, coalesce(retailer_id, ''), coalesce(norm_unit, raw_unit), round(coalesce(pack_qty, raw_quantity), 3)
        ORDER BY observed_at DESC, id DESC
      ) AS rn
      FROM f
    )
    SELECT item_id AS itemId, name, category_id AS categoryId, retailer_id AS retailerId, source_id AS sourceId, value,
           pack_qty AS packQty, norm_unit AS normUnit, raw_unit AS rawUnit, raw_quantity AS rawQuantity,
           observed_at AS observedAt
    FROM r WHERE rn = 1
  `)

  /* The newest reading of each product at each shop, for the currency
     test above. */
  const newest = new Map<string, string>()
  for (const r of rows) {
    const k = `${r.itemId}|${r.retailerId ?? ''}`
    if (!newest.has(k) || r.observedAt > newest.get(k)!) newest.set(k, r.observedAt)
  }
  const cutoff = (d: string) => new Date(Date.parse(d) - PACK_CURRENT_DAYS * 86_400_000).toISOString().slice(0, 10)

  const byPack = new Map<string, { row: PackRow; pack: Pack; values: number[]; sourceIds: Set<string>; observedAt: string }>()
  for (const r of rows) {
    if (!(Number(r.value) > 0)) continue
    if (r.observedAt < cutoff(newest.get(`${r.itemId}|${r.retailerId ?? ''}`)!)) continue

    const pack: Pack = r.packQty != null && r.normUnit
      ? packOf(Number(r.packQty), r.normUnit, { rawUnit: r.rawUnit, name: r.name })
      : { key: `x-${r.rawUnit.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Number(r.rawQuantity ?? 1)}`, qty: Number(r.rawQuantity ?? 1), unit: r.rawUnit, label: r.rawUnit }
    const id = packProductId(r.itemId, pack.key)
    const at = byPack.get(id)
    if (at) {
      at.values.push(Number(r.value))
      at.sourceIds.add(r.sourceId)
      if (r.observedAt > at.observedAt) {
        /* The label is the newest reading's: a market's word for its
           measure can change between reports. */
        at.observedAt = r.observedAt
        at.row = r
        at.pack = pack
      }
    } else {
      byPack.set(id, { row: r, pack, values: [Number(r.value)], sourceIds: new Set([r.sourceId]), observedAt: r.observedAt })
    }
  }

  const all: PooledProduct[] = []
  for (const [id, { row, pack, values, sourceIds, observedAt }] of byPack) {
    values.sort((a, b) => a - b)
    const mid = Math.floor(values.length / 2)
    /* Median, not mean: one tuckshop reading well below the supermarkets
       should not drag the number everybody sees. */
    const median = values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
    all.push({
      id,
      itemId: row.itemId,
      name: displayName(row.name),
      categoryId: row.categoryId,
      pack: pack.label,
      packKey: pack.key,
      packQty: pack.qty,
      unit: row.normUnit,
      median,
      low: values[0],
      high: values[values.length - 1],
      unitPrice: pack.qty > 0 && row.normUnit ? median / pack.qty : median,
      currency: 'USD',
      sources: values.length,
      sourceIds: [...sourceIds],
      observedAt,
    })
  }

  return all
    /* A till line that lost its name to the pack-size split leaves a
       stub like "-" behind. It is not a product. */
    .filter((p) => (p.name.match(/[a-z]/gi)?.length ?? 0) >= 3)
    /* Alphabetical order opens a cost-of-living shelf on party
       balloons and cut roses, because their names begin with digits.
       Things we recognise as food, cleaning or toiletries — the things
       a household budget is made of — come first, and the rest of the
       shop's inventory follows behind them. Sorting the whole shelf once
       and filtering it after keeps that order for every aisle and search.
       One product's packs sit together, smallest first. */
    .sort((a, b) => {
      const ra = productKeyFor(a.name) === 'groceries' ? 1 : 0
      const rb = productKeyFor(b.name) === 'groceries' ? 1 : 0
      return ra - rb || a.name.localeCompare(b.name) || a.packQty - b.packQty
    })
}

/**
 * The shelf, searched: every word, in any order, because the shelf
 * labels things noun-first and people type them adjective-first.
 */
export async function searchShelf(query: string, limit = 48): Promise<PooledProduct[]> {
  const words = query.trim().toLowerCase().split(/\s+/).filter((w) => w.length >= 2).slice(0, 4)
  if (!words.length) return []
  const all = await pooledAll()
  const out: PooledProduct[] = []
  for (const p of all) {
    const name = p.name.toLowerCase()
    if (words.every((w) => name.includes(w))) out.push(p)
    if (out.length >= limit) break
  }
  return out
}

/**
 * The chosen products a basket names, in the order chosen: the shape a
 * basket is priced from. Ids the shelf cannot price are left out, and
 * the caller names them.
 */
export async function shelfItemsByIds(ids: string[]): Promise<{ id: string; name: string; unit: string | null }[]> {
  const found = await pooledByIds(ids)
  return ids.flatMap((id) => {
    const p = found.get(id)
    return p ? [{ id, name: p.name, unit: p.unit }] : []
  })
}

/** The shelf's products in these packs, by id; a bare item id means its most-priced pack. */
export async function pooledByIds(ids: string[]): Promise<Map<string, PooledProduct>> {
  const out = new Map<string, PooledProduct>()
  if (!ids.length) return out
  const all = await pooledAll()
  const byId = new Map(all.map((p) => [p.id, p]))
  const byItem = new Map<string, PooledProduct[]>()
  for (const p of all) byItem.set(p.itemId, [...(byItem.get(p.itemId) ?? []), p])
  for (const id of ids) {
    const exact = byId.get(id)
    if (exact) { out.set(id, exact); continue }
    const { itemId, key } = splitPackProductId(id)
    if (key) continue
    /* An older link names the item alone. Its most widely priced pack is
       the one it meant, as far as anyone can tell. And an item the till
       parser has since renamed ("ALPHA ROLLER MEAL 1X" is now "ALPHA
       ROLLER MEAL") is found under its new name. */
    const packs = byItem.get(itemId) ?? byItem.get(itemId.replace(/-1x1?$/, ''))
    if (packs?.length) out.set(id, packs.slice().sort((a, b) => b.sources - a.sources || a.packQty - b.packQty)[0])
  }
  return out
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
 * The packs a kind of thing is usually sold in, and what each costs:
 * sugar in 2 kg for about US$2.90 and in 1 kg for about US$1.50. The
 * commonest packs first, by how many products come in them.
 */
export async function genericPacks(
  key: string,
  unit: 'kg' | 'l' | 'count',
  top = 3,
): Promise<{ pack: string; typical: number; products: number }[]> {
  return memo(`generic-packs:${key}:${unit}:${top}`, async () => {
    const groups = new Map<string, { pack: string; qty: number; prices: number[] }>()
    for (const p of await pooledAll()) {
      if (p.unit !== unit || productKeyFor(p.name) !== key) continue
      const g = groups.get(p.packKey)
      if (g) g.prices.push(p.median)
      else groups.set(p.packKey, { pack: p.pack, qty: p.packQty, prices: [p.median] })
    }
    return [...groups.values()]
      .sort((a, b) => b.prices.length - a.prices.length || a.qty - b.qty)
      .slice(0, top)
      .map((g) => {
        const v = g.prices.sort((a, b) => a - b)
        const mid = Math.floor(v.length / 2)
        const typical = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
        return { pack: g.pack, typical: Number(typical.toFixed(2)), products: v.length }
      })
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
      .map((p) => p.unitPrice)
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
