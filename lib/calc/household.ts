/**
 * Household cost model.
 *
 * Builds a monthly cost from category lines. Every line declares what it
 * rests on — an observation, a published tariff, an official statistic or a
 * labelled estimate — so the interface can show the user which parts of
 * their total are solid and which are not.
 *
 * Consumption quantities are explicit, stated assumptions. They are shown
 * to the user and can be overridden. They are never presented as measured
 * facts about that household.
 */
import { db, schema } from '../db'
import { refCategoryMap, refSourceMap } from '../db/reference'
import { eq, inArray } from 'drizzle-orm'
import { getPrice, warmPrices } from './prices'
import { computeElectricity } from './electricity'
import { computeVehicleFuel, type VehicleType } from './vehicle'
import { applianceKwh, defaultAppliances } from './appliances'
import { computeMobile, NETWORKS } from './mobile'
import { genericPrice } from '../db/queries'
import { computeTransport } from './transport'
import { computeAffordability, type AffordabilityResult } from './affordability'
import { tryConvert } from '../currency'
import { estimateHousing } from './housing'
import type { CostLine, HouseholdCost, HouseholdProfile, SourceRef } from './types'

/**
 * Equivalence scales (methodology C2).
 * Food scales close to linear because calories are not shared; shared
 * household costs use the OECD-modified scale.
 */
export function shelterEquivalence(adults: number, children: number): number {
  return 1 + Math.max(0, adults - 1) * 0.5 + children * 0.3
}
export function foodEquivalence(adults: number, children: number): number {
  return adults * 1.0 + children * 0.6
}

/**
 * The monthly food basket, expressed as nutritional needs rather than a
 * fixed shopping list.
 *
 * Each entry names candidate item ids in preference order. The engine takes
 * the first that has a CURRENT price; if none does, the entry is reported as
 * a gap rather than filled with a historical or invented figure.
 *
 * Where no candidate id is priced, the entry falls back to the pooled
 * shelf price for that kind of thing — any brand of cooking oil answers
 * "what does cooking oil cost". Only when that is empty too is the entry
 * reported as a gap, so a hole in the basket is visible and quantified
 * rather than silently dropped or filled with a guess.
 */
export type BasketEntry = {
  key: string
  label: string
  candidates: string[]
  perAdultMonth: number
  unit: string
  /** Normalised unit the quantity is expressed in. */
  priceUnit: 'kg' | 'l' | 'count'
  group: 'staple' | 'protein' | 'vegetable' | 'fruit'
}

export const FOOD_BASKET: BasketEntry[] = [
  { key: 'mealie', label: 'Mealie meal', candidates: ['mealie-meal-refined', 'mealie-meal'], perAdultMonth: 10, unit: 'kg', priceUnit: 'kg', group: 'staple' },
  { key: 'bread', label: 'Bread', candidates: ['bread-bakers-inn', 'bread-lobels', 'bread-proton'], perAdultMonth: 8, unit: 'loaf', priceUnit: 'count', group: 'staple' },
  { key: 'oil', label: 'Cooking oil', candidates: ['cooking-oil', 'cooking-oil-2lt'], perAdultMonth: 2, unit: 'l', priceUnit: 'l', group: 'staple' },
  { key: 'sugar', label: 'Sugar', candidates: ['sugar'], perAdultMonth: 2, unit: 'kg', priceUnit: 'kg', group: 'staple' },
  { key: 'rice', label: 'Rice', candidates: ['rice-whitelong-grain', 'rice-white', 'thai-rice'], perAdultMonth: 2, unit: 'kg', priceUnit: 'kg', group: 'staple' },
  { key: 'beans', label: 'Dried beans', candidates: ['beans-dried'], perAdultMonth: 2, unit: 'kg', priceUnit: 'kg', group: 'protein' },
  { key: 'milk', label: 'Milk', candidates: ['milk', 'fresh-milk'], perAdultMonth: 4, unit: 'l', priceUnit: 'l', group: 'protein' },
  { key: 'eggs', label: 'Eggs', candidates: ['eggs-30', 'eggs', 'eggs-6'], perAdultMonth: 1, unit: 'tray', priceUnit: 'count', group: 'protein' },
  { key: 'kapenta', label: 'Kapenta (matemba)', candidates: ['kapenta-matemba'], perAdultMonth: 1, unit: 'kg', priceUnit: 'kg', group: 'protein' },
  { key: 'potatoes', label: 'Potatoes', candidates: ['medium-potatoes', 'large-potatoes', 'small-potatoes'], perAdultMonth: 6, unit: 'kg', priceUnit: 'kg', group: 'vegetable' },
  { key: 'tomatoes', label: 'Tomatoes', candidates: ['tomatoes'], perAdultMonth: 4, unit: 'kg', priceUnit: 'kg', group: 'vegetable' },
  { key: 'onions', label: 'Onions', candidates: ['dried-onion', 'onion-kg'], perAdultMonth: 2, unit: 'kg', priceUnit: 'kg', group: 'vegetable' },
  { key: 'cabbage', label: 'Cabbage', candidates: ['cabbage'], perAdultMonth: 4, unit: 'head', priceUnit: 'count', group: 'vegetable' },
  { key: 'greens', label: 'Covo / rape (greens)', candidates: ['covo', 'rape', 'tsunga'], perAdultMonth: 3, unit: 'kg', priceUnit: 'kg', group: 'vegetable' },
  { key: 'carrots', label: 'Carrots', candidates: ['carrots'], perAdultMonth: 1, unit: 'kg', priceUnit: 'kg', group: 'vegetable' },
  { key: 'bananas', label: 'Bananas', candidates: ['banana'], perAdultMonth: 2, unit: 'kg', priceUnit: 'kg', group: 'fruit' },
]

const LIFESTYLE_MULTIPLIER = { lean: 0.8, modest: 1.0, comfortable: 1.35 } as const

const NETWORK_LABEL: Record<string, string> = Object.fromEntries(NETWORKS.map((n) => [n.id, n.label]))

/** Rent reference ranges, in USD per month. */
export const HOUSING_TYPES = {
  room: { label: 'Single room', bedrooms: 0 },
  shared: { label: 'Shared house', bedrooms: 1 },
  'flat-1': { label: 'One-bedroom flat', bedrooms: 1 },
  'flat-2': { label: 'Two-bedroom flat', bedrooms: 2 },
  'house-2': { label: 'Two-bedroom house', bedrooms: 2 },
  'house-3': { label: 'Three-bedroom house', bedrooms: 3 },
  'house-4': { label: 'Four-bedroom house', bedrooms: 4 },
} as const

/**
 * This engine's housing vocabulary, in the shape `housingRanges` uses.
 *
 * "shared" has no band of its own — a room in a shared house is priced
 * as a room, which is what it is.
 */
const HOUSING_SHAPE: Record<
  keyof typeof HOUSING_TYPES,
  { propertyType: 'room' | 'flat' | 'house' | 'cottage'; bedrooms: number }
> = {
  room: { propertyType: 'room', bedrooms: 1 },
  shared: { propertyType: 'room', bedrooms: 1 },
  'flat-1': { propertyType: 'flat', bedrooms: 1 },
  'flat-2': { propertyType: 'flat', bedrooms: 2 },
  'house-2': { propertyType: 'house', bedrooms: 2 },
  'house-3': { propertyType: 'house', bedrooms: 3 },
  'house-4': { propertyType: 'house', bedrooms: 4 },
}

/** This engine scores confidence 0–1; the newer one grades it in words. */
const CONFIDENCE_VALUE: Record<string, number> = {
  high: 0.85,
  moderate: 0.6,
  low: 0.35,
  none: 0,
}

async function sourceRef(id: string): Promise<SourceRef | null> {
  const s = (await refSourceMap()).get(id)
  return s ? { id: s.id, name: s.name, url: s.homepageUrl, kind: s.kind } : null
}

async function categoryMeta(id: string) {
  // Called once per cost line, and a comparison renders five households at
  // once — reference data, not a per-render lookup.
  const c = (await refCategoryMap()).get(id)
  return { name: c?.name ?? id, domain: c?.domain ?? 'other', isEssential: c?.isEssential ?? false }
}

async function emptyLine(categoryId: string, warning: string): Promise<CostLine> {
  const meta = await categoryMeta(categoryId)
  return {
    categoryId, categoryName: meta.name, domain: meta.domain, isEssential: meta.isEssential,
    amount: 0, currency: 'USD', basis: 'estimate', confidence: 0, asOf: null,
    sources: [], steps: [], assumptions: [], warnings: [warning],
  }
}

async function foodLine(p: HouseholdProfile, currency: string): Promise<CostLine> {
  const meta = await categoryMeta('food')
  const eq = foodEquivalence(p.adults, p.children)
  const mult = LIFESTYLE_MULTIPLIER[p.lifestyle]
  const steps: CostLine['steps'] = []
  const sources = new Map<string, SourceRef>()
  const warnings: string[] = []
  const missing: string[] = []
  let total = 0
  let priced = 0
  let confSum = 0
  let newest: string | null = null

  const excluded = new Set(p.basketExclude ?? [])

  /* One round trip for the whole basket rather than one per candidate. */
  await warmPrices(
    FOOD_BASKET.filter((e) => !excluded.has(e.key)).flatMap((e) => e.candidates),
    { currentEraOnly: true },
  )

  for (const entry of FOOD_BASKET) {
    /* Removed from the basket by the user. Not a data gap — they told us
       they do not buy it — so it is not reported as one. */
    if (excluded.has(entry.key)) continue

    // Current era only: a 2021 ZWL price converted forward is a valid
    // historical point but tells us nothing about today's shopping.
    // First candidate that actually has observations wins, in the order the
    // basket declares them. Sequential rather than mapped so the lookup
    // stops as soon as one hits.
    let price: Awaited<ReturnType<typeof getPrice>> = null
    for (const id of entry.candidates) {
      const r = await getPrice(id, { currency, basis: p.rateBasis, currentEraOnly: true, unit: entry.priceUnit })
      if (r && r.n > 0) { price = r; break }
    }

    /* Nothing under those slugs is priced — usually because the source
       that carried that exact brand went quiet. Ask what the kind of
       thing costs instead: any loaf answers "what does bread cost".
       Only the same unit is accepted, because a per-packet price
       multiplied by a quantity in kilograms is not a cheaper basket, it
       is a wrong one.

       Without this the food line for a family of four came to US$41.69 —
       about a dollar forty a day to feed four people, which is under the
       food poverty line. Bread, sugar, rice, milk and eggs were all
       silently dropping out of the basket because no single branded slug
       was priced, while the shelf held a hundred and four loaves. */
    let median = price?.median ?? null
    let pooled = false
    if (median == null) {
      const generic = await genericPrice(entry.key, entry.priceUnit)
      if (generic) { median = generic.median; pooled = true }
    }

    if (median == null) {
      missing.push(entry.label)
      continue
    }

    /* A quantity the user set is what they actually buy, so it replaces
       the modelled one outright rather than being scaled again. */
    const override = p.basketQty?.[entry.key]
    const qty = override != null ? override : entry.perAdultMonth * eq * mult
    const cost = qty * median
    total += cost
    priced++
    confSum += price ? price.confidence : 0.5
    if (price && (!newest || price.observedAt > newest)) newest = price.observedAt
    for (const s of price?.sources ?? []) sources.set(s.id, s)

    steps.push({
      label: entry.label,
      detail: pooled
        ? `${qty.toFixed(1)} ${entry.unit} × ${median.toFixed(2)} (middle of the shelf)`
        : `${qty.toFixed(1)} ${entry.unit} × ${median.toFixed(2)} (median of ${price!.n})`,
      value: Number(cost.toFixed(2)),
      unit: currency,
    })
    if (price?.thin) warnings.push(`${entry.label}: thin data (${price.n} observation${price.n === 1 ? '' : 's'}).`)
  }

  /* Items the user searched for and added. Same pricing path as the
     standard basket, so an added item is no less traceable than a
     built-in one. */
  for (const [itemId, qty] of Object.entries(p.basketExtra ?? {})) {
    if (qty <= 0) continue
    const price = await getPrice(itemId, { currency, basis: p.rateBasis, currentEraOnly: true })
    if (!price || price.n === 0) continue
    const cost = qty * price.median
    total += cost
    priced++
    confSum += price.confidence
    if (!newest || price.observedAt > newest) newest = price.observedAt
    for (const src of price.sources) sources.set(src.id, src)
    steps.push({
      label: price.itemName ?? itemId,
      detail: `${qty} × ${price.median.toFixed(2)} (added by you)`,
      value: Number(cost.toFixed(2)),
      unit: currency,
    })
  }

  if (priced === 0) {
    return await emptyLine('food', 'No current food prices are held for this basket, so a food cost cannot be calculated.')
  }

  if (missing.length) {
    warnings.push(
      `No current price for ${missing.join(', ')} — these are left out, so food is understated.`,
    )
  }

  return {
    categoryId: 'food', categoryName: meta.name, domain: meta.domain, isEssential: true,
    amount: Number(total.toFixed(2)), currency, basis: 'observation',
    confidence: confSum / priced, asOf: newest,
    sources: [...sources.values()], steps,
    assumptions: [
      `Quantities are for ${eq.toFixed(1)} adult-equivalents on a ${p.lifestyle} basket.`,
      `Priced from ${priced} of ${FOOD_BASKET.length} items.`,
    ],
    warnings,
  }
}

/**
 * The basket as the builder shows it: every entry, its modelled quantity,
 * and whether we can currently price it.
 *
 * Unpriceable entries are still listed. Hiding them would make the basket
 * look complete when eight of sixteen staples have no current price, and
 * the total would look like a cheap country rather than a thin dataset.
 */
export type BasketRow = {
  key: string
  label: string
  unit: string
  qty: number
  price: number | null
  cost: number | null
  excluded: boolean
}

export async function basketBreakdown(p: HouseholdProfile, currency = 'USD'): Promise<BasketRow[]> {
  const eq = foodEquivalence(p.adults, p.children)
  const mult = LIFESTYLE_MULTIPLIER[p.lifestyle]
  const excluded = new Set(p.basketExclude ?? [])
  const rows: BasketRow[] = []

  for (const entry of FOOD_BASKET) {
    let price: Awaited<ReturnType<typeof getPrice>> = null
    for (const id of entry.candidates) {
      const r = await getPrice(id, { currency, basis: p.rateBasis, currentEraOnly: true, unit: entry.priceUnit })
      if (r && r.n > 0) { price = r; break }
    }
    const override = p.basketQty?.[entry.key]
    const qty = override != null ? override : entry.perAdultMonth * eq * mult
    rows.push({
      key: entry.key,
      label: entry.label,
      unit: entry.unit,
      qty: Number(qty.toFixed(1)),
      price: price ? Number(price.median.toFixed(2)) : null,
      cost: price ? Number((qty * price.median).toFixed(2)) : null,
      excluded: excluded.has(entry.key),
    })
  }
  return rows
}

async function electricityLine(p: HouseholdProfile, currency: string): Promise<CostLine> {
  const meta = await categoryMeta('electricity')

  /* Appliances, when given, derive the consumption. Asking someone for
     their monthly kWh asks them to look up a number most people have
     never seen; asking what they own is answerable from memory. */
  const usage = p.appliances
    ? applianceKwh(p.appliances, p.adults, p.children, p.applianceHours ?? {})
    : null
  const kwh = usage ? usage.kwhPerMonth : p.electricityKwh

  const r = await computeElectricity(kwh)
  if (r.confidence === 0) return await emptyLine('electricity', r.warnings[0] ?? 'No tariff held.')

  let amount = r.value
  const warnings = [...r.warnings]
  if (r.currency !== currency) {
    const c = await tryConvert(r.value, r.currency, currency, p.rateBasis, r.asOf ?? new Date().toISOString().slice(0, 10))
    if (c) amount = c.value
    else warnings.push(`Could not convert the electricity tariff from ${r.currency} to ${currency} at the ${p.rateBasis} rate.`)
  }

  return {
    categoryId: 'electricity', categoryName: meta.name, domain: meta.domain, isEssential: true,
    amount: Number(amount.toFixed(2)), currency, basis: 'tariff',
    confidence: r.confidence, asOf: r.asOf, sources: r.sources,
    steps: usage
      ? [...usage.breakdown.map((b) => ({ label: b.label, detail: b.detail, value: b.kwhPerMonth, unit: 'kWh' })), ...r.steps]
      : r.steps,
    assumptions: usage
      ? [`${usage.kwhPerMonth} kWh a month, worked out from your appliances.`, ...usage.assumptions, ...r.assumptions]
      : [`Assumes ${kwh} kWh a month.`, ...r.assumptions],
    warnings,
  }
}

async function transportLine(p: HouseholdProfile, currency: string): Promise<CostLine> {
  const meta = await categoryMeta('transport')

  /* How someone travels is answerable; what they spend on it is not. When
     the builder has asked, the cost comes from the behaviour. */
  if (p.transportMode) {
    const r = await computeTransport(
      {
        mode: p.transportMode,
        distance: p.tripDistance ?? 'medium',
        frequency: p.tripFrequency ?? 'daily-return',
        vehicleType: (p.vehicleType ?? 'saver') as VehicleType,
        farePerTrip: p.farePerTrip,
        commuters: p.commuters ?? p.adults,
        cityId: p.locationId,
      },
      currency,
    )
    return {
      categoryId: 'transport', categoryName: meta.name, domain: meta.domain, isEssential: true,
      amount: r.amount, currency: r.currency, basis: r.basis,
      confidence: r.confidence, asOf: r.asOf, sources: r.sources, steps: r.steps,
      assumptions: r.assumptions, warnings: r.warnings,
    }
  }

  if (p.hasVehicle) {
    const km = p.vehicleKmPerMonth ?? 800
    const r = await computeVehicleFuel(km, (p.vehicleType ?? 'saver') as VehicleType, { currency })
    if (r.confidence === 0) return await emptyLine('transport', r.warnings[0] ?? 'No fuel price held.')
    return {
      categoryId: 'transport', categoryName: meta.name, domain: meta.domain, isEssential: true,
      amount: r.value, currency: r.currency, basis: 'observation',
      confidence: r.confidence, asOf: r.asOf, sources: r.sources, steps: r.steps,
      assumptions: [
        p.vehicleKmPerMonth ? `Driving ${km} km a month as you entered.` : `Assumes ${km} km a month.`,
        ...r.assumptions,
      ],
      warnings: [
        ...r.warnings,
        'Fuel only. Maintenance, insurance, licensing and tolls are excluded because we do not hold reliable data for them.',
      ],
    }
  }

  // Public transport: we do not hold fare observations, so this is an
  // explicit, labelled gap rather than a guess.
  return await emptyLine(
    'transport',
    'Kombi and bus fares are not currently held as data. Public transport cost is not included in this total. Contributing your local fare would help close this gap.',
  )
}

async function housingLine(p: HouseholdProfile, currency: string): Promise<CostLine> {
  const meta = await categoryMeta('housing')
  if (p.tenure === 'family') {
    return {
      categoryId: 'housing', categoryName: meta.name, domain: meta.domain, isEssential: true,
      amount: 0, currency, basis: 'estimate', confidence: 1, asOf: null, sources: [],
      steps: [{ label: 'Housing', detail: 'Living with family — no rent paid', value: 0, unit: currency }],
      assumptions: ['You indicated you live with family and pay no rent.'], warnings: [],
    }
  }

  /* When the user has told us their rent, that is better than any
     reference range we could offer — it is the one figure they certainly
     know. */
  if (p.housingMonthly != null && p.housingMonthly > 0) {
    return {
      categoryId: 'housing', categoryName: meta.name, domain: meta.domain, isEssential: true,
      amount: Number(p.housingMonthly.toFixed(2)), currency, basis: 'estimate', confidence: 1,
      asOf: null, sources: [],
      steps: [{ label: p.tenure === 'own' ? 'Bond or upkeep' : 'Rent', detail: 'Entered by you', value: Number(p.housingMonthly.toFixed(2)), unit: currency }],
      assumptions: ['Housing is the figure you entered.'],
      warnings: [],
    }
  }

  // Rental listings cannot be collected (propertybook disallows /residential/;
  // other portals return 403), so rent comes from community contributions
  // and labelled estimates only. See docs/planning/00-research-findings.md §6.
  const est = (await db
    .select()
    .from(schema.estimates)
    .where(inArray(schema.estimates.categoryId, ['housing']))
    .all())
    .filter((e) => e.itemId === `rent-${p.housingType}` && (e.locationId === p.locationId || e.locationId == null))
    .sort((a, b) => (a.locationId === p.locationId ? -1 : 1))[0]

  /* Nothing in `estimates`, so ask where the rest of the platform asks.
   *
   * This branch used to return "rent is not included" and every caller
   * of this engine took it at face value — because the `estimates`
   * table is empty and always has been. The city pages therefore
   * published a family of four at US$356 a month in Harare, Bulawayo
   * and Mutare alike, three identical rent-free totals presented as a
   * cost of living, while the planner said US$810 for the same
   * household from the same database.
   *
   * `housingRanges` is where the rent bands actually live — 306 rows,
   * ten cities, the table `computeBudget` has been reading all along.
   * Reading it here makes the two engines agree on the line that
   * decides the answer. */
  if (!est) {
    const shape = HOUSING_SHAPE[p.housingType]
    const band = shape
      ? await estimateHousing({
          cityId: p.locationId,
          propertyType: shape.propertyType,
          bedrooms: shape.bedrooms,
        })
      : null

    if (!band) {
      return await emptyLine(
        'housing',
        'Rent is not included — we hold no rent band for this kind of home here. Add yours to complete the total.',
      )
    }

    let amount = band.range.typical
    const warnings: string[] = []
    if (band.currency !== currency) {
      const c = await tryConvert(amount, band.currency, currency, p.rateBasis, new Date().toISOString().slice(0, 10))
      if (c) amount = c.value
      else warnings.push(`Could not convert rent from ${band.currency} to ${currency}.`)
    }

    const ref = await sourceRef(band.sourceKind === 'community' ? 'community' : 'editorial')
    return {
      categoryId: 'housing', categoryName: meta.name, domain: meta.domain, isEssential: true,
      amount: Number(amount.toFixed(2)), currency,
      basis: band.sourceKind === 'community' ? 'community' : 'estimate',
      confidence: CONFIDENCE_VALUE[band.confidence], asOf: band.observedAt, sources: ref ? [ref] : [],
      steps: [{
        label: 'Rent',
        detail: `${HOUSING_TYPES[p.housingType].label}, band ${Math.round(band.range.low)}–${Math.round(band.range.high)} ${band.currency}`,
        value: Number(amount.toFixed(2)),
        unit: currency,
      }],
      assumptions: [band.basisNote],
      warnings: [
        ...warnings,
        ...band.warnings,
        'Rent is the least certain figure here. Rental listings cannot be collected, so this rests on a compiled band rather than observed lettings.',
      ],
    }
  }

  const mid = (est.valueMin + est.valueMax) / 2
  let amount = mid
  const warnings: string[] = []
  if (est.currency !== currency) {
    const c = await tryConvert(mid, est.currency, currency, p.rateBasis, new Date().toISOString().slice(0, 10))
    if (c) amount = c.value
    else warnings.push(`Could not convert rent from ${est.currency} to ${currency}.`)
  }

  const ref = await sourceRef(est.author === 'community' ? 'community' : 'editorial')
  return {
    categoryId: 'housing', categoryName: meta.name, domain: meta.domain, isEssential: true,
    amount: Number(amount.toFixed(2)), currency,
    basis: est.author === 'community' ? 'community' : 'estimate',
    confidence: est.confidence, asOf: est.validFrom, sources: ref ? [ref] : [],
    steps: [{ label: 'Rent', detail: `${HOUSING_TYPES[p.housingType].label}, range ${est.valueMin}–${est.valueMax} ${est.currency}`, value: Number(amount.toFixed(2)), unit: currency }],
    assumptions: [est.basisNote],
    warnings: [
      ...warnings,
      'Rent is the least certain figure on this page. We cannot collect rental listings, so this rests on a reference range rather than observed prices.',
    ],
  }
}

async function communicationsLine(p: HouseholdProfile, currency: string): Promise<CostLine> {
  const meta = await categoryMeta('communications')

  /* Mobile is priced from real bundles when the builder has asked who has
     a phone and how much data they use. Home internet cannot be: the only
     package prices held are 2021 ZWL, so the user supplies that figure. */
  const mobile = p.mobilePeople?.length ? await computeMobile(p.mobilePeople, currency) : null
  const internet = p.internetMonthly ?? 0
  const legacy = p.mobileSpendMonthly ?? 0

  const mobileAmount = mobile ? mobile.total : legacy
  const total = mobileAmount + internet

  if (total <= 0) {
    return { ...(await emptyLine('communications', 'No communications cost entered.')), confidence: 1, warnings: [] }
  }

  const steps: CostLine['steps'] = []
  const assumptions: string[] = []
  const warnings: string[] = []

  if (mobile) {
    for (const person of mobile.people) {
      steps.push({
        label: person.bundle?.name ?? 'No bundle held',
        detail: person.bundle
          ? `${NETWORK_LABEL[person.network] ?? person.network} · ${person.bundle.gb.toFixed(person.bundle.gb < 1 ? 2 : 0)} GB`
          : `${NETWORK_LABEL[person.network] ?? person.network} — no current price`,
        value: person.bundle?.price ?? 0,
        unit: currency,
      })
    }
    assumptions.push(...mobile.assumptions)
    warnings.push(...mobile.warnings)
  } else if (legacy > 0) {
    steps.push({ label: 'Mobile', detail: 'Entered by you', value: legacy, unit: currency })
    assumptions.push('Mobile spend is as you entered it.')
  }

  if (internet > 0) {
    steps.push({ label: 'Home internet', detail: 'Entered by you', value: internet, unit: currency })
    assumptions.push('Home internet is as you entered it — package prices are not currently collected.')
  }

  return {
    categoryId: 'communications', categoryName: meta.name, domain: meta.domain, isEssential: true,
    amount: Number(total.toFixed(2)), currency,
    basis: mobile && internet === 0 ? 'observation' : 'estimate',
    confidence: mobile ? 0.8 : 0.9,
    asOf: mobile?.observedAt ?? null,
    sources: mobile?.sources ?? [],
    steps, assumptions, warnings,
  }
}

export async function computeHouseholdCost(p: HouseholdProfile, currency = 'USD'): Promise<HouseholdCost> {
  const lines: CostLine[] = [
    await housingLine(p, currency),
    await foodLine(p, currency),
    await electricityLine(p, currency),
    await transportLine(p, currency),
    await communicationsLine(p, currency),
  ]

  const totalEssential = lines.filter((l) => l.isEssential).reduce((a, l) => a + l.amount, 0)
  const totalDiscretionary = lines.filter((l) => !l.isEssential).reduce((a, l) => a + l.amount, 0)
  const contributing = lines.filter((l) => l.amount > 0)
  const confidence = contributing.length
    ? contributing.reduce((a, l) => a + l.confidence * l.amount, 0) / contributing.reduce((a, l) => a + l.amount, 0)
    : 0

  const dates = lines.map((l) => l.asOf).filter((d): d is string => !!d).sort()
  const gaps = lines.filter((l) => l.amount === 0 && l.warnings.length)

  return {
    lines,
    totalEssential: Number(totalEssential.toFixed(2)),
    totalDiscretionary: Number(totalDiscretionary.toFixed(2)),
    total: Number((totalEssential + totalDiscretionary).toFixed(2)),
    currency,
    basis: p.rateBasis,
    confidence: Number(confidence.toFixed(4)),
    asOf: dates.length ? dates[dates.length - 1] : null,
    assumptions: lines.flatMap((l) => l.assumptions),
    warnings: [
      ...lines.flatMap((l) => l.warnings),
      ...(gaps.length
        ? [`${gaps.length} cost area${gaps.length === 1 ? '' : 's'} could not be calculated and ${gaps.length === 1 ? 'is' : 'are'} missing from this total. Your real cost is higher.`]
        : []),
    ],
  }
}

export async function computeHouseholdAffordability(p: HouseholdProfile, currency = 'USD'): Promise<{
  cost: HouseholdCost
  affordability: AffordabilityResult
}> {
  const cost = await computeHouseholdCost(p, currency)

  let income = p.incomeMonthly
  if (p.incomeCurrency !== currency) {
    const c = await tryConvert(income, p.incomeCurrency, currency, p.rateBasis, new Date().toISOString().slice(0, 10))
    income = c?.value ?? income
  }

  const affordability = await computeAffordability({
    netIncome: income,
    currency,
    basis: p.rateBasis,
    essentialCost: cost.totalEssential,
    discretionaryCost: cost.totalDiscretionary,
    adults: p.adults,
    children: p.children,
  })

  return { cost, affordability }
}
