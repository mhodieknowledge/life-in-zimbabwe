/**
 * AI tool layer.
 *
 * These are the ONLY source of numbers in an AI answer. Each tool is a thin
 * wrapper over the same functions the interface calls, so the assistant and
 * the site can never disagree.
 *
 * Every tool returns value + unit + currency + basis + as_of + confidence +
 * sources, never a bare scalar, so a citation trail is automatic.
 */
import { z } from 'zod'
import { db, schema } from '../db'
import { like, or, eq, and, gte, sql } from 'drizzle-orm'
import { getPrice, getSeries, LIVE_PRICE_FLOOR } from '../calc/prices'
import { computeElectricity, loadElectricityTariff } from '../calc/electricity'
import { computeVehicleFuel, VEHICLE_CATEGORIES, type VehicleType } from '../calc/vehicle'
import { computeHouseholdAffordability } from '../calc/household'
import { loadPovertyLines } from '../calc/affordability'
import { simulate, type ScenarioDelta } from '../calc/scenario'
import { archetypeProfile, profileSchema } from '../calc/profile'
import { estimateHousing, suggestHome, suburbsOf, resolveCity, allCities, type PropertyType } from '../calc/housing'
import { latestRates, rateSpread, headlineInflation, provincialInflation, sourceCatalogue, dataCoverage, genericPrice } from '../db/queries'
import { PRODUCT_KEYS, productKeyFor } from '../taxonomy/product-images'
import { searchWeb, searchProviders } from './search'
import { convert, RATE_BASES, BASIS_LABELS, type RateBasis } from '../currency'
import type { HouseholdProfile } from '../calc/types'

export type ToolResult = {
  ok: boolean
  /** Numeric values this call produced, used by the grounding validator. */
  values?: number[]
  data?: unknown
  error?: string
}

export type ToolDef = {
  name: string
  description: string
  schema: z.ZodTypeAny
  run: (args: Record<string, unknown>) => Promise<ToolResult>
}

/**
 * Collect every number a tool returned, so the grounding check can verify an
 * answer against them.
 *
 * Strings are scanned too: derivation details like "50 units x 0.0800" carry
 * the band boundaries and unit prices an answer legitimately restates, and
 * treating only numeric leaves as grounded rejected correct arithmetic.
 */
export function collectNumbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === 'number' && Number.isFinite(value)) {
    out.push(value)
  } else if (typeof value === 'string') {
    const cleaned = value
      .replace(/\b\d{4}-\d{2}(-\d{2})?\b/g, ' ')
      .replace(/(\d)\s*[-\u2013\u2014]\s*(\d)/g, '$1 $2')
    for (const m of cleaned.matchAll(/-?\d[\d,]*(?:\.\d+)?/g)) {
      const n = Number(m[0].replace(/,/g, ''))
      if (Number.isFinite(n)) out.push(n)
    }
  } else if (Array.isArray(value)) {
    value.forEach((v) => collectNumbers(v, out))
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((v) => collectNumbers(v, out))
  }
  return out
}

function wrap(data: unknown): ToolResult {
  return { ok: true, data, values: collectNumbers(data) }
}

export const TOOLS: ToolDef[] = [
  {
    name: 'search_items',
    description:
      'Find items in the price catalogue by name. Use this first when the user names a product, to discover the exact item id to price.',
    schema: z.object({
      query: z.string().min(1).describe('Part of an item name, e.g. "tomato" or "petrol"'),
      limit: z.number().int().min(1).max(25).optional(),
    }),
    run: async (a) => {
      const { query, limit = 10 } = a as { query: string; limit?: number }
      const q = query.trim().toLowerCase()

      const rows = await db
        .select()
        .from(schema.items)
        .where(or(like(schema.items.canonicalName, `%${q}%`), like(schema.items.id, `%${q}%`)))
        .limit(200)
        .all()

      /* Which items actually have a price we would quote. This must use the
         same floor get_price uses, not merely the post-redenomination era:
         an item whose last observation is from 2024 survives the
         redenomination test but is refused by the pricing engine, and the
         assistant then spends every round calling get_price on items
         search told it were priced. Search's "has a price" and pricing's
         "has a price" have to be one question. */
      const priced = new Set(
        (await db
          .select({
            itemId: schema.priceObservations.itemId,
            observedAt: schema.priceObservations.observedAt,
            currency: schema.priceObservations.currency,
          })
          .from(schema.priceObservations)
          .all())
          .filter((o) => o.observedAt >= LIVE_PRICE_FLOOR && o.currency !== 'ZWL')
          .map((o) => o.itemId),
      )

      const scored = rows
        .map((r) => {
          const name = r.canonicalName.toLowerCase()
          let score = 0
          if (name === q || r.id === q) score += 100
          else if (name.startsWith(q) || r.id.startsWith(q)) score += 60
          else if (new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(name)) score += 40
          else score += 10
          if (priced.has(r.id)) score += 50
          // Traffic-fine rows carry whole statutes as their name, so a
          // common word like "gas" matches deep inside legal text. Penalise
          // length hard enough that a concise catalogue entry always wins.
          score -= Math.min(80, Math.floor(r.canonicalName.length / 4))
          return { r, score }
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)

      return wrap({
        matches: scored.map(({ r }) => ({
          id: r.id,
          name: r.canonicalName,
          category: r.categoryId,
          unit: r.canonicalUnit,
          has_current_price: priced.has(r.id),
        })),
        count: scored.length,
      })
    },
  },

  {
    name: 'get_price',
    description:
      'Representative current price for an item: median of the most recent observation per seller, with range, observation count, confidence and sources. Returns not_found when we hold no current price — in that case say so rather than estimating.',
    schema: z.object({
      item_id: z.string().describe('Item id from search_items'),
      currency: z.enum(['USD', 'ZWG']).optional(),
      basis: z.enum(RATE_BASES).optional(),
      current_era_only: z.boolean().optional().describe('Default true. Historical ZWL prices cannot be carried forward.'),
    }),
    run: async (a) => {
      const { item_id, currency = 'USD', basis = 'official', current_era_only = true } = a as {
        item_id: string; currency?: string; basis?: RateBasis; current_era_only?: boolean
      }
      const p = await getPrice(item_id, { currency, basis, currentEraOnly: current_era_only })
      if (!p || p.n === 0) {
        return { ok: false, error: `No current price held for "${item_id}". Do not estimate one; tell the user we do not have it.` }
      }
      return wrap({
        item: p.itemName, median: Number(p.median.toFixed(4)), min: Number(p.min.toFixed(4)), max: Number(p.max.toFixed(4)),
        unit: p.unit, currency: p.currency, basis, observations: p.n, thin_data: p.thin,
        as_of: p.observedAt, freshness: p.freshness, confidence: p.confidence,
        sources: p.sources.map((s) => ({ name: s.name, url: s.url })),
        warnings: p.warnings,
      })
    },
  },

  {
    name: 'get_housing_estimate',
    description:
      'Monthly rent range for a home in a Zimbabwean city or suburb, with confidence and what the figure rests on. Use this for ANY question about rent, accommodation or what a house or flat costs to live in. Suburbs are held for Bulawayo and Harare; other cities fall back to a city-wide range. Never estimate a rent yourself — call this.',
    schema: z.object({
      city_id: z.string().describe("City name or id — 'Harare', 'harare' and 'harare-city' all work"),
      suburb_id: z.string().optional().describe("Suburb location id from list_suburbs, e.g. 'byo-kumalo'"),
      property_type: z.enum(['room', 'cottage', 'flat', 'house']).optional(),
      bedrooms: z.number().int().min(1).max(5).optional(),
      adults: z.number().int().min(1).max(12).optional().describe('Used to suggest a home when type and bedrooms are not given'),
      children: z.number().int().min(0).max(12).optional(),
    }),
    run: async (a) => {
      const q = a as {
        city_id: string; suburb_id?: string; property_type?: PropertyType
        bedrooms?: number; adults?: number; children?: number
      }
      const home = q.property_type && q.bedrooms
        ? { propertyType: q.property_type, bedrooms: q.bedrooms }
        : suggestHome(q.adults ?? 1, q.children ?? 0)

      /* Resolve the city here rather than demanding the exact stored id.
         Our ids are uneven — harare-city but plain mutare — and a caller
         that passes the city's own name should not be told we hold no
         rent for it when we do. */
      const city = await resolveCity(q.city_id)
      if (!city) {
        const known = (await allCities()).map((c) => c.name).join(', ')
        return { ok: false, error: `"${q.city_id}" is not a city we hold. We hold: ${known}.` }
      }

      const est = await estimateHousing({
        cityId: city.id,
        suburbId: q.suburb_id ?? null,
        propertyType: home.propertyType,
        bedrooms: home.bedrooms,
      })
      if (!est) {
        return { ok: false, error: `No rent range held for a ${home.bedrooms}-bedroom ${home.propertyType} in ${city.name}. Say so; do not estimate one.` }
      }
      return wrap({
        property: `${home.bedrooms}-bedroom ${home.propertyType}`,
        monthly_low: Math.round(est.range.low),
        monthly_typical: Math.round(est.range.typical),
        monthly_high: Math.round(est.range.high),
        currency: est.currency,
        confidence: est.confidence,
        covers: est.locality === 'suburb' ? 'this suburb' : 'the whole city',
        based_on: est.sourceKind,
        observations: est.observations,
        as_of: est.observedAt,
        basis_note: est.basisNote,
        warnings: est.warnings,
      })
    },
  },

  {
    name: 'list_suburbs',
    description: 'Suburbs held for a city, with their ids, so a rent question can be answered for the right part of town.',
    schema: z.object({ city_id: z.string().describe("City name or id — 'Harare' and 'harare-city' both work") }),
    run: async (a) => {
      const { city_id } = a as { city_id: string }
      const city = await resolveCity(city_id)
      if (!city) {
        const known = (await allCities()).map((c) => c.name).join(', ')
        return { ok: false, error: `"${city_id}" is not a city we hold. We hold: ${known}.` }
      }
      const rows = await suburbsOf(city.id)
      if (!rows.length) return { ok: false, error: `No suburbs held for ${city.name}. Rent can still be given city-wide.` }
      return wrap({ suburbs: rows.map((r) => ({ id: r.id, name: r.name })) })
    },
  },

  {
    name: 'get_price_history',
    description: 'Monthly median price series for an item. Values in the ZWL era are not comparable with ZiG-era values.',
    schema: z.object({ item_id: z.string(), from: z.string().optional(), to: z.string().optional() }),
    run: async (a) => {
      const { item_id, from, to } = a as { item_id: string; from?: string; to?: string }
      const s = await getSeries(item_id, { from, to })
      if (!s.points.length) return { ok: false, error: `No price history for "${item_id}".` }
      return wrap({
        /* The series is one currency and one unit by construction, so the
           assistant cannot read a change of measure as a change of price. */
        measured_in: { currency: s.currency, unit: s.unit },
        points: s.points.map((p) => ({ period: p.period, value: Number(p.value.toFixed(4)), observations: p.n })),
        other_bases_held: s.otherBases.length ? s.otherBases : undefined,
        note: s.points.some((p) => p.currency === 'ZWL')
          ? 'This series spans the April 2024 redenomination. ZWL and ZiG values must not be compared directly.'
          : undefined,
      })
    },
  },

  {
    name: 'get_exchange_rates',
    description:
      'Every USD/ZiG rate currently in force — official, maximum business, informal, cash and individual retailer till rates — plus the spread between official and cash.',
    schema: z.object({}),
    run: async () => {
      const rates = await latestRates()
      const spread = await rateSpread()
      return wrap({
        rates: rates.map((r) => ({
          basis: r.basis, label: BASIS_LABELS[r.basis as RateBasis] ?? r.basis,
          retailer: r.retailerName ?? null, rate: r.rate, as_of: r.observedAt,
          quality_flags: r.flags.map((f) => f.code),
        })),
        spread_official_to_cash_pct: spread ? Number(spread.spreadPct.toFixed(2)) : null,
      })
    },
  },

  {
    name: 'convert_currency',
    description: 'Convert an amount between USD and ZiG at a named rate basis. Always states which basis was used.',
    schema: z.object({
      amount: z.number(),
      from: z.enum(['USD', 'ZWG']),
      to: z.enum(['USD', 'ZWG']),
      basis: z.enum(RATE_BASES).optional(),
    }),
    run: async (a) => {
      const { amount, from, to, basis = 'official' } = a as { amount: number; from: string; to: string; basis?: RateBasis }
      try {
        const m = await convert(amount, from, to, basis, new Date().toISOString().slice(0, 10))
        return wrap({
          input: amount, from, to, basis, basis_label: BASIS_LABELS[basis],
          rate: m.rate, rate_date: m.rateDate, result: Number(m.value.toFixed(4)),
        })
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) }
      }
    },
  },

  {
    name: 'compute_electricity',
    description:
      'Cost of a monthly electricity purchase under the stepped ZETDC tariff, including the rural electrification levy. Returns the band-by-band derivation.',
    schema: z.object({ kwh: z.number().min(0).max(10_000) }),
    run: async (a) => {
      const { kwh } = a as { kwh: number }
      const r = await computeElectricity(kwh)
      if (r.confidence === 0) return { ok: false, error: r.warnings[0] ?? 'No tariff held.' }
      return wrap({
        kwh, total: r.value, currency: r.currency,
        effective_per_unit: kwh > 0 ? Number((r.value / kwh).toFixed(4)) : null,
        steps: r.steps.map((s) => ({ band: s.label, detail: s.detail, cost: s.value })),
        as_of: r.asOf, confidence: r.confidence,
        sources: r.sources.map((s) => ({ name: s.name, url: s.url })),
        assumptions: r.assumptions,
      })
    },
  },

  {
    name: 'compute_fuel_cost',
    description: 'Fuel cost for a distance, given a vehicle type or an explicit consumption figure in km per litre.',
    schema: z.object({
      distance_km: z.number().min(0).max(100_000),
      vehicle_type: z.enum(['saver', 'hybrid', 'suv']).optional(),
      km_per_litre: z.number().min(1).max(60).optional(),
    }),
    run: async (a) => {
      const { distance_km, vehicle_type = 'saver', km_per_litre } = a as {
        distance_km: number; vehicle_type?: VehicleType; km_per_litre?: number
      }
      const r = await computeVehicleFuel(distance_km, vehicle_type, { kmPerLitre: km_per_litre, currency: 'USD' })
      if (r.confidence === 0) return { ok: false, error: r.warnings[0] ?? 'No fuel price held.' }
      return wrap({
        distance_km, vehicle: VEHICLE_CATEGORIES[vehicle_type].label,
        km_per_litre: km_per_litre ?? VEHICLE_CATEGORIES[vehicle_type].kmPerLitre,
        total: r.value, currency: r.currency,
        cost_per_km: distance_km > 0 ? Number((r.value / distance_km).toFixed(4)) : null,
        steps: r.steps.map((s) => ({ label: s.label, detail: s.detail, value: s.value })),
        as_of: r.asOf, sources: r.sources.map((s) => ({ name: s.name, url: s.url })),
        assumptions: r.assumptions,
      })
    },
  },

  {
    name: 'compute_household_cost',
    description:
      'Full monthly cost and affordability for a household. Pass an archetype (single, family, student, couple) or explicit fields. Returns per-category lines, which cost areas could not be calculated, and the verdict against official poverty lines.',
    schema: z.object({
      archetype: z.enum(['single', 'family', 'student', 'couple']).optional(),
      location_id: z.string().optional(),
      adults: z.number().int().min(1).max(12).optional(),
      children: z.number().int().min(0).max(12).optional(),
      income_monthly: z.number().min(0).optional(),
      income_currency: z.enum(['USD', 'ZWG']).optional(),
      rate_basis: z.enum(RATE_BASES).optional(),
      electricity_kwh: z.number().min(0).max(5000).optional(),
      has_vehicle: z.boolean().optional(),
      vehicle_km_per_month: z.number().min(0).max(20_000).optional(),
      lifestyle: z.enum(['lean', 'modest', 'comfortable']).optional(),
    }),
    run: async (a) => {
      const x = a as Record<string, unknown>
      const base = x.archetype ? archetypeProfile(String(x.archetype)) : (profileSchema.parse({}) as HouseholdProfile)
      const profile: HouseholdProfile = {
        ...base,
        locationId: (x.location_id as string) ?? base.locationId,
        adults: (x.adults as number) ?? base.adults,
        children: (x.children as number) ?? base.children,
        incomeMonthly: (x.income_monthly as number) ?? base.incomeMonthly,
        incomeCurrency: (x.income_currency as string) ?? base.incomeCurrency,
        rateBasis: ((x.rate_basis as RateBasis) ?? base.rateBasis),
        electricityKwh: (x.electricity_kwh as number) ?? base.electricityKwh,
        hasVehicle: (x.has_vehicle as boolean) ?? base.hasVehicle,
        vehicleKmPerMonth: (x.vehicle_km_per_month as number) ?? base.vehicleKmPerMonth,
        lifestyle: ((x.lifestyle as HouseholdProfile['lifestyle']) ?? base.lifestyle),
      }

      const { cost, affordability } = await computeHouseholdAffordability(profile, profile.incomeCurrency)
      return wrap({
        total: cost.total, essential: cost.totalEssential, discretionary: cost.totalDiscretionary,
        currency: cost.currency, rate_basis: cost.basis, as_of: cost.asOf, confidence: cost.confidence,
        lines: cost.lines.map((l) => ({
          category: l.categoryName, amount: l.amount, basis: l.basis,
          calculated: l.amount > 0, confidence: l.confidence,
          missing_reason: l.amount === 0 ? l.warnings[0] : undefined,
        })),
        uncalculated_areas: cost.lines.filter((l) => l.amount === 0 && l.warnings.length).map((l) => l.categoryName),
        affordability: affordability.netIncome > 0 ? {
          income: affordability.netIncome,
          surplus: Number(affordability.surplus.toFixed(2)),
          expense_pressure_pct: Number((affordability.expensePressure * 100).toFixed(1)),
          pressure_band: affordability.pressure,
          poverty_class: affordability.povertyClass,
          poverty_ratio: affordability.povertyRatio != null ? Number(affordability.povertyRatio.toFixed(2)) : null,
          household_poverty_line: affordability.householdTcpl != null ? Number(affordability.householdTcpl.toFixed(2)) : null,
        } : null,
        important: 'The total excludes any category listed in uncalculated_areas. Say so when reporting it.',
      })
    },
  },

  {
    name: 'simulate_change',
    description:
      'Apply a change to a household and report the line-by-line effect: rent, fuel price, electricity use, income, household size, driving, or the exchange-rate basis.',
    schema: z.object({
      archetype: z.enum(['single', 'family', 'student', 'couple']).optional(),
      income_monthly: z.number().min(0).optional(),
      rent_change: z.number().optional(),
      fuel_price_change_pct: z.number().optional(),
      electricity_kwh_change: z.number().optional(),
      income_change_pct: z.number().optional(),
      adults_change: z.number().int().optional(),
      children_change: z.number().int().optional(),
      vehicle_km_change: z.number().optional(),
      rate_basis: z.enum(RATE_BASES).optional(),
    }),
    run: async (a) => {
      const x = a as Record<string, unknown>
      const base = archetypeProfile(String(x.archetype ?? 'single'), {
        incomeMonthly: (x.income_monthly as number) ?? 0,
      })
      const delta: ScenarioDelta = {
        rentChange: x.rent_change as number | undefined,
        fuelPriceChangePct: x.fuel_price_change_pct as number | undefined,
        electricityKwhChange: x.electricity_kwh_change as number | undefined,
        incomeChangePct: x.income_change_pct as number | undefined,
        adultsChange: x.adults_change as number | undefined,
        childrenChange: x.children_change as number | undefined,
        vehicleKmChange: x.vehicle_km_change as number | undefined,
        rateBasis: x.rate_basis as RateBasis | undefined,
      }
      const r = await simulate(base, delta, base.incomeCurrency)
      return wrap({
        before_total: r.baseline.total, after_total: Number(r.scenario.total.toFixed(2)),
        change: Number(r.totalChange.toFixed(2)),
        change_pct: r.totalChangePct != null ? Number(r.totalChangePct.toFixed(1)) : null,
        currency: r.currency,
        lines_that_moved: r.lineDeltas.filter((d) => Math.abs(d.change) > 0.005).map((d) => ({
          category: d.categoryName, before: Number(d.before.toFixed(2)),
          after: Number(d.after.toFixed(2)), change: Number(d.change.toFixed(2)),
        })),
        manual_adjustments: r.manualAdjustments,
      })
    },
  },

  {
    name: 'get_official_statistics',
    description:
      'Official ZIMSTAT figures: the three headline inflation series, provincial inflation in both currencies, and the poverty lines. These are official statistics, distinct from our own observations.',
    schema: z.object({
      kind: z.enum(['inflation', 'provincial', 'poverty', 'all']).optional(),
      currency: z.enum(['ZWG', 'USD']).optional(),
    }),
    run: async (a) => {
      const { kind = 'all', currency = 'ZWG' } = a as { kind?: string; currency?: 'ZWG' | 'USD' }
      const out: Record<string, unknown> = {}
      if (kind === 'inflation' || kind === 'all') {
        out.headline_inflation = (await headlineInflation()).map((i) => ({
          series: i.label, year_on_year_pct: i.yoy, month_on_month_pct: i.mom, period: i.period,
        }))
      }
      if (kind === 'provincial' || kind === 'all') {
        out.provincial_inflation = (await provincialInflation(currency)).map((p) => ({
          province: p.name, year_on_year_pct: p.yoy, month_on_month_pct: p.mom, currency,
        }))
      }
      if (kind === 'poverty' || kind === 'all') {
        const p = await loadPovertyLines()
        out.poverty_lines = p ? {
          food_poverty_line: p.fpl, total_consumption_poverty_line: p.tcpl,
          currency: p.currency, period: p.period, per: 'person per month', document: p.documentUrl,
        } : null
      }
      out.source = 'ZIMSTAT (Zimbabwe National Statistics Agency)'
      return wrap(out)
    },
  },

  {
    name: 'get_shop_price',
    description:
      'What a everyday grocery costs in the shops right now, pooled across every supermarket we track — the same figure the site shows. Use this FIRST for any question about a common grocery ("what does bread cost", "how much is cooking oil"), because a shopper means the item, not one shop\'s branded packet. Falls back to search_items + get_price only for a specific branded product.',
    schema: z.object({
      item: z.string().describe('Plain name of the grocery, e.g. "bread", "cooking oil", "mealie meal", "milk"'),
      unit: z.enum(['kg', 'l', 'count']).optional().describe('Defaults to the unit that item is normally sold by'),
    }),
    run: async (a) => {
      const { item, unit } = a as { item: string; unit?: 'kg' | 'l' | 'count' }

      /* The shopper's word is mapped through the same classifier the shelf
         uses, so "mealie meal", "maize meal" and "roller meal" all reach
         the one pooled figure the site displays. */
      const key = PRODUCT_KEYS.includes(item.trim().toLowerCase() as never)
        ? (item.trim().toLowerCase() as (typeof PRODUCT_KEYS)[number])
        : productKeyFor(item)

      if (key === 'groceries') {
        return { ok: false, error: `"${item}" is not a grocery we pool a price for. Try search_items for a specific product.` }
      }

      /* Try the unit asked for, then the other two: whether a loaf is held
         by count and cooking oil by litre is our business, not the
         caller's. */
      const order: ('kg' | 'l' | 'count')[] = unit ? [unit, 'count', 'kg', 'l'] : ['count', 'kg', 'l']
      for (const u of [...new Set(order)]) {
        const p = await genericPrice(key, u)
        if (p) {
          return wrap({
            item: key.replace(/-/g, ' '),
            typical: Number(p.median.toFixed(2)),
            usual_low: Number(p.low.toFixed(2)),
            usual_high: Number(p.high.toFixed(2)),
            cheapest_packet: Number(p.cheapest.toFixed(2)),
            dearest_packet: Number(p.dearest.toFixed(2)),
            products_pooled: p.n,
            unit: u,
            currency: p.currency,
            basis:
              'Shelf price pooled across every supermarket we track. "typical" is the median product; usual_low and usual_high are the middle half of the shelf. The cheapest and dearest packets differ mostly by pack size, so quote the typical figure unless asked for the spread.',
            as_of: new Date().toISOString().slice(0, 10),
          })
        }
      }

      return { ok: false, error: `No current shop price held for "${item}". Say so; do not estimate one.` }
    },
  },

  {
    name: 'get_tariff',
    description: 'The structure of a published utility tariff, band by band.',
    schema: z.object({ service: z.enum(['electricity']) }),
    run: async () => {
      const t = await loadElectricityTariff()
      if (!t) return { ok: false, error: 'No tariff held.' }
      return wrap({
        name: t.name, currency: t.currency, levy_name: t.levyName,
        levy_pct: Number((t.levyPct * 100).toFixed(2)), valid_from: t.validFrom,
        bands: t.bands.map((b) => ({ from_units: b.fromUnits, to_units: b.toUnits, price_per_unit: b.unitPrice })),
        notes: t.notes,
      })
    },
  },

  {
    name: 'search_web',
    description:
      'Search the live web for something this platform does not hold — a kombi or taxi fare, an announcement, a fee that changed this week. Use it ONLY after the other tools have come back empty, and never for a figure one of them can give you. Everything it returns is somebody else\'s webpage, not our data: say where each figure came from and when.',
    schema: z.object({
      query: z.string().describe('What to search for. Include "Zimbabwe" and the year for anything time-sensitive.'),
      limit: z.number().int().min(1).max(8).optional(),
    }),
    run: async (a) => {
      const { query, limit = 5 } = a as { query: string; limit?: number }
      const r = await searchWeb(query, limit)

      if ('error' in r) {
        return {
          ok: false,
          error: `No live search is available (${r.error}). Say we cannot look this up right now; do not answer from memory.`,
        }
      }

      /* Deliberately NOT wrapped in wrap(): that helper is for our own
         measured figures, and everything below is a stranger's sentence.
         The values are not offered to the grounding check as though we
         had collected them, and each result carries its URL so the
         answer can attribute it. */
      return {
        ok: true,
        values: [],
        data: {
          searched_for: query,
          searched_via: r.provider,
          searched_at: new Date().toISOString().slice(0, 10),
          warning:
            'These are third-party web pages, NOT Life in Zim data. Any figure you take from them must be attributed to the page it came from, with its date, and described as something reported elsewhere rather than something we hold. If the pages disagree or look out of date, say so.',
          results: r.results.map((x) => ({
            title: x.title,
            url: x.url,
            published: x.age ?? null,
            snippet: x.snippet.slice(0, 400),
          })),
        },
      }
    },
  },

  {
    name: 'get_data_coverage',
    description:
      'What data the platform holds and does not hold, including known gaps. Use this when asked what the platform can answer, or before saying something is unavailable.',
    schema: z.object({}),
    run: async () => {
      const c = await dataCoverage()
      return wrap({
        total_observations: c.observations,
        current_era_observations: c.currentObservations,
        distinct_items: c.items,
        earliest: c.earliest, latest: c.latest,
        official_statistics: c.officialStatistics,
        exchange_rate_observations: c.exchangeRates,
        sources: (await sourceCatalogue()).filter((s) => s.isActive).map((s) => ({ name: s.name, kind: s.kind, rows: s.observations + s.statistics })),
        known_gaps: await knownGaps(),
      })
    },
  },
]

/**
 * What we do not hold — worked out, not remembered.
 *
 * This list used to be four sentences typed by hand, and by the time
 * anyone read them two were false: the assistant was telling people we
 * had no staple prices while the shelf showed a hundred and four loaves
 * of bread. A gap list that is asserted rather than measured decays into
 * a list of things that used to be true, which is worse than no list,
 * because it is stated with confidence.
 *
 * So the staples are checked against the same pooled prices the site
 * shows. The remaining entries are standing limits of the collection
 * itself rather than facts about today's rows.
 */
async function knownGaps(): Promise<string[]> {
  const staples: [string, 'kg' | 'l' | 'count'][] = [
    ['maize-meal', 'count'], ['bread', 'count'], ['cooking-oil', 'count'], ['sugar', 'count'],
  ]

  const missing: string[] = []
  for (const [key, unit] of staples) {
    if (!(await genericPrice(key, unit))) missing.push(key.replace(/-/g, ' '))
  }

  /* Fares were listed here as permanently uncollectable. Intercity bus
     fares and ZUPCO's distance bands turned out to be published and
     refreshed, so the claim is now checked rather than asserted — and
     what remains missing is named precisely instead of as a whole
     category. */
  const fares = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.priceObservations)
    .where(and(
      eq(schema.priceObservations.categoryId, 'public-transport'),
      gte(schema.priceObservations.observedAt, LIVE_PRICE_FLOOR),
    ))
    .get()

  return [
    ...(missing.length
      ? [`No current shop price for: ${missing.join(', ')}.`]
      : []),
    'Rent is an editorial reference band by city and density, not observed listings — property portals disallow or block automated collection.',
    ...(Number(fares?.n ?? 0) === 0
      ? ['No public transport fares.']
      : ['Fares cover intercity buses and ZUPCO distance bands. Kombi, taxi and inDrive fares are set trip by trip and nobody publishes them.']),
    'Price observations are overwhelmingly from Harare, so city comparison is limited.',
  ]
}

export const TOOLS_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]))

export async function runTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const tool = TOOLS_BY_NAME.get(name)
  if (!tool) return { ok: false, error: `Unknown tool: ${name}` }
  const parsed = tool.schema.safeParse(args)
  if (!parsed.success) {
    return { ok: false, error: `Invalid arguments for ${name}: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}` }
  }
  try {
    return await tool.run(parsed.data as Record<string, unknown>)
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
