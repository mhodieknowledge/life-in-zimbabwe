/**
 * ZiMINDEX — database schema.
 *
 * Design rules enforced here (see docs/planning/02-data-model.md):
 *  1. Observations are append-only; corrections chain via `supersededBy`.
 *  2. No monetary value exists without a currency.
 *  3. Official statistics live apart from platform observations so the two
 *     can never be accidentally unioned into one undifferentiated number.
 *  4. Provenance columns are first-class, not a metadata blob.
 *
 * SQLite-specific expressions are marked PORTABILITY so the Postgres
 * migration stays mechanical.
 */
import { sqliteTable, text, integer, real, index, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { sql } from 'drizzle-orm'

// PORTABILITY: unixepoch() -> extract(epoch from now()) on Postgres.
const now = sql`(unixepoch())`

/* ------------------------------------------------------------------ */
/* Reference                                                           */
/* ------------------------------------------------------------------ */

export const sources = sqliteTable('sources', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** official | aggregator | retailer | community | editorial */
  kind: text('kind').notNull(),
  homepageUrl: text('homepage_url'),
  licenceNote: text('licence_note'),
  robotsPolicy: text('robots_policy'),
  defaultConfidence: real('default_confidence').notNull().default(0.5),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull().default(now),
})

export const currencyEras = sqliteTable('currency_eras', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  validFrom: text('valid_from').notNull(),
  validTo: text('valid_to'),
  /** Units of the NEW currency per unit of the previous one, when known. */
  redenominationFactor: real('redenomination_factor'),
  note: text('note'),
})

export const exchangeRates = sqliteTable(
  'exchange_rates',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    base: text('base').notNull(),
    quote: text('quote').notNull(),
    /** official | interbank_max | informal_low | informal_high | cash | retailer */
    basis: text('basis').notNull(),
    retailerId: text('retailer_id'),
    rate: real('rate').notNull(),
    observedAt: text('observed_at').notNull(),
    collectedAt: integer('collected_at').notNull().default(now),
    sourceId: text('source_id').notNull(),
    fetchId: integer('fetch_id'),
    qualityFlags: text('quality_flags'),
  },
  (t) => [
    index('idx_fx_lookup').on(t.base, t.quote, t.basis, t.observedAt),
    /* One reading per basis, day and source. retailer_id is NULL for
       every rate that is not a shop's till rate, and SQLite treats NULLs
       in a unique index as all different — so indexed as the bare column
       this never matched, and each run of the rates collector stored its
       whole 270-day history again: about 5,400 duplicate rows a day,
       which every page then read back. coalesce() makes NULL a value. */
    uniqueIndex('uq_fx').on(t.base, t.quote, t.basis, sql`coalesce(${t.retailerId}, '')`, t.observedAt, t.sourceId),
  ],
)

export const locations = sqliteTable(
  'locations',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    /** city | town | province | suburb | market | country */
    kind: text('kind').notNull(),
    parentId: text('parent_id'),
    province: text('province'),
    lat: real('lat'),
    lon: real('lon'),
    population: integer('population'),
    isMajor: integer('is_major', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [index('idx_loc_kind').on(t.kind)],
)

export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    parentId: text('parent_id'),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    /** food|housing|energy|water|transport|communications|education|health|household|personal|financial|other */
    domain: text('domain').notNull(),
    isEssential: integer('is_essential', { mode: 'boolean' }).notNull().default(false),
    /** high | medium | low | static — drives freshness half-life */
    volatility: text('volatility').notNull().default('medium'),
    /** Maps our taxonomy onto the COICOP divisions ZIMSTAT reports against. */
    coicopCode: text('coicop_code'),
    description: text('description'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [uniqueIndex('uq_cat_slug').on(t.slug), index('idx_cat_domain').on(t.domain)],
)

export const items = sqliteTable(
  'items',
  {
    id: text('id').primaryKey(),
    categoryId: text('category_id').notNull(),
    canonicalName: text('canonical_name').notNull(),
    slug: text('slug').notNull(),
    /** mass | volume | count | duration | energy | distance | service */
    unitKind: text('unit_kind').notNull(),
    canonicalUnit: text('canonical_unit').notNull(),
    canonicalQuantity: real('canonical_quantity').notNull().default(1),
    notes: text('notes'),
  },
  (t) => [uniqueIndex('uq_item_slug').on(t.slug), index('idx_item_cat').on(t.categoryId)],
)

export const retailers = sqliteTable('retailers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** supermarket | market | isp | mno | utility | government | informal | bank */
  kind: text('kind').notNull(),
  locationId: text('location_id'),
})

/* ------------------------------------------------------------------ */
/* Observation layer                                                   */
/* ------------------------------------------------------------------ */

/** One row per HTTP request a collector made. The audit trail. */
export const fetches = sqliteTable(
  'fetches',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sourceId: text('source_id').notNull(),
    url: text('url').notNull(),
    httpStatus: integer('http_status'),
    requestedAt: integer('requested_at').notNull().default(now),
    durationMs: integer('duration_ms'),
    contentHash: text('content_hash'),
    bytes: integer('bytes'),
    robotsAllowed: integer('robots_allowed', { mode: 'boolean' }).notNull().default(true),
    collectorVersion: text('collector_version'),
    error: text('error'),
  },
  (t) => [index('idx_fetch_source').on(t.sourceId, t.requestedAt)],
)

export const priceObservations = sqliteTable(
  'price_observations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    itemId: text('item_id').notNull(),
    categoryId: text('category_id').notNull(),
    retailerId: text('retailer_id'),
    locationId: text('location_id'),

    // Ranges are native. Mbare Musika quotes "US$5.00 - US$10.00"; collapsing
    // that to a midpoint destroys real information about market spread.
    valueMin: real('value_min').notNull(),
    valueMax: real('value_max').notNull(),
    currency: text('currency').notNull(),
    rateBasis: text('rate_basis'),

    rawUnit: text('raw_unit').notNull(),
    rawQuantity: real('raw_quantity').notNull().default(1),
    normValueMin: real('norm_value_min'),
    normValueMax: real('norm_value_max'),
    normUnit: text('norm_unit'),

    /** When the price was true (may long precede collection). */
    observedAt: text('observed_at').notNull(),
    /** When we saw it. */
    collectedAt: integer('collected_at').notNull().default(now),

    sourceId: text('source_id').notNull(),
    fetchId: integer('fetch_id'),
    /** api | scrape | pdf | survey | community | manual */
    method: text('method').notNull(),
    confidence: real('confidence').notNull(),
    qualityFlags: text('quality_flags'),
    dedupeHash: text('dedupe_hash'),
    supersededBy: integer('superseded_by'),
    note: text('note'),
  },
  (t) => [
    index('idx_obs_item').on(t.itemId, t.observedAt),
    index('idx_obs_cat').on(t.categoryId, t.observedAt),
    index('idx_obs_loc').on(t.locationId),
    index('idx_obs_dedupe').on(t.dedupeHash),
  ],
)

export const tariffs = sqliteTable('tariffs', {
  id: text('id').primaryKey(),
  providerId: text('provider_id').notNull(),
  /** electricity | water | internet | mobile */
  service: text('service').notNull(),
  name: text('name').notNull(),
  currency: text('currency').notNull(),
  /** Percentage levy applied on top of all bands, e.g. 6% REA. */
  levyPct: real('levy_pct').notNull().default(0),
  levyName: text('levy_name'),
  validFrom: text('valid_from').notNull(),
  validTo: text('valid_to'),
  sourceId: text('source_id').notNull(),
  fetchId: integer('fetch_id'),
  confidence: real('confidence').notNull().default(0.9),
  notes: text('notes'),
})

export const tariffBands = sqliteTable(
  'tariff_bands',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    tariffId: text('tariff_id').notNull(),
    seq: integer('seq').notNull(),
    fromUnits: real('from_units').notNull(),
    /** null = unbounded top band */
    toUnits: real('to_units'),
    unitPrice: real('unit_price').notNull(),
  },
  (t) => [index('idx_band_tariff').on(t.tariffId, t.seq)],
)

/** Kept deliberately apart from priceObservations. */
export const officialStatistics = sqliteTable(
  'official_statistics',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** cpi_zwg | cpi_usd | cpi_weighted | ppi_* | poverty_fpl | poverty_tcpl */
    series: text('series').notNull(),
    geographyId: text('geography_id'),
    /** YYYY-MM */
    period: text('period').notNull(),
    /** index | mom_pct | yoy_pct | level */
    measure: text('measure').notNull(),
    value: real('value').notNull(),
    currency: text('currency'),
    sourceId: text('source_id').notNull(),
    documentUrl: text('document_url'),
    publishedAt: text('published_at'),
    collectedAt: integer('collected_at').notNull().default(now),
    note: text('note'),
  },
  (t) => [
    uniqueIndex('uq_stat').on(t.series, t.geographyId, t.period, t.measure),
    index('idx_stat_series').on(t.series, t.period),
  ],
)

/**
 * Explicitly-modelled values, e.g. reference rent ranges where collection is
 * not permitted. `basisNote` is NOT NULL by design: an estimate with no
 * stated basis cannot be created.
 */
/**
 * Housing reference ranges.
 *
 * Rent is the largest line in almost every Zimbabwean budget and the one we
 * can least collect: property portals disallow crawling their residential
 * listings, so there is no observation stream to average. A budget that
 * silently omits it is not a budget.
 *
 * This table therefore holds ranges rather than observations, each carrying
 * where it came from and how much to trust it. A row sourced `editorial` is
 * a reference band compiled for the platform, not a price anyone was
 * charged, and it is surfaced as such. Rows sourced `listing` or
 * `community` carry real prices and outrank it as they arrive.
 */
export const housingRanges = sqliteTable(
  'housing_ranges',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** City location id. */
    cityId: text('city_id').notNull(),
    /** Suburb location id, where the range is suburb-specific. */
    suburbId: text('suburb_id'),
    /** flat | house | room | cottage */
    propertyType: text('property_type').notNull(),
    bedrooms: integer('bedrooms').notNull(),
    bathrooms: integer('bathrooms'),
    furnished: integer('furnished', { mode: 'boolean' }),
    monthlyMin: real('monthly_min').notNull(),
    monthlyMax: real('monthly_max').notNull(),
    currency: text('currency').notNull(),
    /** editorial | listing | community | official */
    sourceKind: text('source_kind').notNull(),
    sourceId: text('source_id'),
    /** How many underlying listings or submissions back this row. */
    observations: integer('observations').notNull().default(0),
    /** What this range rests on, shown to the user. */
    basisNote: text('basis_note').notNull(),
    verified: integer('verified', { mode: 'boolean' }).notNull().default(false),
    observedAt: text('observed_at').notNull(),
    validTo: text('valid_to'),
  },
  (t) => [
    index('idx_housing_city').on(t.cityId, t.bedrooms),
    index('idx_housing_suburb').on(t.suburbId),
  ],
)

export const estimates = sqliteTable(
  'estimates',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    itemId: text('item_id').notNull(),
    categoryId: text('category_id').notNull(),
    locationId: text('location_id'),
    valueMin: real('value_min').notNull(),
    valueMax: real('value_max').notNull(),
    currency: text('currency').notNull(),
    unit: text('unit').notNull(),
    basisNote: text('basis_note').notNull(),
    confidence: real('confidence').notNull(),
    validFrom: text('valid_from').notNull(),
    validTo: text('valid_to'),
    author: text('author').notNull(),
  },
  (t) => [index('idx_est_item').on(t.itemId, t.locationId)],
)

/* ------------------------------------------------------------------ */
/* Community                                                           */
/* ------------------------------------------------------------------ */

export const contributions = sqliteTable(
  'contributions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id'),
    itemId: text('item_id'),
    /** Free-text when the contributor's item is not yet in our catalogue. */
    itemNameRaw: text('item_name_raw'),
    categoryId: text('category_id'),
    locationId: text('location_id'),
    retailerId: text('retailer_id'),
    retailerNameRaw: text('retailer_name_raw'),
    value: real('value').notNull(),
    currency: text('currency').notNull(),
    unit: text('unit').notNull(),
    quantity: real('quantity').notNull().default(1),
    observedAt: text('observed_at').notNull(),
    note: text('note'),
    evidenceUrl: text('evidence_url'),
    /** pending | approved | rejected | duplicate | flagged */
    status: text('status').notNull().default('pending'),
    moderatorId: integer('moderator_id'),
    moderatedAt: integer('moderated_at'),
    rejectionReason: text('rejection_reason'),
    dedupeHash: text('dedupe_hash'),
    clientFingerprint: text('client_fingerprint'),
    confidence: real('confidence').notNull().default(0.45),
    qualityFlags: text('quality_flags'),
    observationId: integer('observation_id'),
    createdAt: integer('created_at').notNull().default(now),
  },
  (t) => [index('idx_contrib_status').on(t.status, t.createdAt), index('idx_contrib_dedupe').on(t.dedupeHash)],
)

/* ------------------------------------------------------------------ */
/* Application                                                         */
/* ------------------------------------------------------------------ */

export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name'),
    /** user | moderator | admin */
    role: text('role').notNull().default('user'),
    createdAt: integer('created_at').notNull().default(now),
  },
  (t) => [uniqueIndex('uq_user_email').on(t.email)],
)

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id').notNull(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull().default(now),
  },
  (t) => [index('idx_session_user').on(t.userId)],
)

export const scenarios = sqliteTable(
  'scenarios',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    name: text('name').notNull(),
    payload: text('payload').notNull(),
    createdAt: integer('created_at').notNull().default(now),
    updatedAt: integer('updated_at').notNull().default(now),
  },
  (t) => [index('idx_scenario_user').on(t.userId)],
)

export const ingestionRuns = sqliteTable(
  'ingestion_runs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    collector: text('collector').notNull(),
    startedAt: integer('started_at').notNull().default(now),
    finishedAt: integer('finished_at'),
    /** running | success | partial | failed */
    status: text('status').notNull().default('running'),
    observationsWritten: integer('observations_written').notNull().default(0),
    errors: integer('errors').notNull().default(0),
    log: text('log'),
  },
  (t) => [index('idx_run_collector').on(t.collector, t.startedAt)],
)

export const aiQueries = sqliteTable('ai_queries', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  question: text('question').notNull(),
  answerHash: text('answer_hash'),
  toolsUsed: text('tools_used'),
  provider: text('provider'),
  tokens: integer('tokens'),
  latencyMs: integer('latency_ms'),
  grounded: integer('grounded', { mode: 'boolean' }),
  createdAt: integer('created_at').notNull().default(now),
})

/**
 * Pre-computed views of the price data, one row per view.
 *
 * On a hosted database that bills per row scanned, the pooled shelf, a
 * category's medians and the price movers each read most of the price
 * table — and serverless instances, each starting cold, would read it
 * again and again. The collector workflow computes them once per
 * collection, from its own copy of the data, and stores them here; a
 * page then reads one row. `value` is gzipped JSON, base64-encoded.
 */
export const snapshots = sqliteTable('snapshots', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  computedAt: integer('computed_at').notNull().default(now),
})
