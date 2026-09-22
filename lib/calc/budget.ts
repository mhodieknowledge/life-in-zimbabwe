/**
 * The budget engine.
 *
 * Answers "what will this cost me" as a band with a grade, from a profile
 * that a person can produce in under a minute. It composes the existing
 * category models — the banded electricity tariff, the observed fuel price,
 * the real mobile bundles, the produce basket — and adds the categories
 * that were previously absent rather than estimated.
 *
 * Two rules shape the whole module:
 *
 *   A total is never presented as complete when a major category is
 *   missing. Housing alone outweighs everything else, so a budget without
 *   it is not a smaller budget, it is a wrong one. `completeness` says
 *   which categories are missing and the UI must lead with that.
 *
 *   Precision never exceeds evidence. Figures are rounded to a step the
 *   data can carry, and every band carries the grade it earned.
 *
 * All arithmetic is here and deterministic. The assistant explains these
 * numbers; it never produces them.
 */
import { computeElectricity } from './electricity'
import { applianceKwh, defaultAppliances, type ApplianceId } from './appliances'
import { computeTransport, type TransportMode, type TripDistance, type TripFrequency } from './transport'
import { computeMobile, bundlesForNetwork, pickBundle, type Network } from './mobile'
import { estimateHousing, suggestHome, type PropertyType } from './housing'
import { foodBasketCost } from './basket'
import { essentialsCost } from './essentials'
import { pickedBasketCost } from './basket-pick'
import { groceryItemsByIds, itemNames } from '../db/queries'
import {
  type Confidence, type Range, gradeConfidence, bandAround, sumRanges,
  roundRange, roundSensibly, weakest, ZERO_RANGE,
} from './range'
import type { SourceRef } from './types'

/* ------------------------------------------------------------------ */
/* Lifestyle presets                                                   */
/* ------------------------------------------------------------------ */

export type Lifestyle = 'essential' | 'balanced' | 'premium'

export const LIFESTYLES: { id: Lifestyle; label: string; hint: string }[] = [
  { id: 'essential', label: 'Essential', hint: 'Covering the basics carefully' },
  { id: 'balanced', label: 'Balanced', hint: 'Comfortable without extravagance' },
  { id: 'premium', label: 'Premium', hint: 'More space, more convenience' },
]

/**
 * What a preset actually sets.
 *
 * These are starting assumptions, each individually adjustable — the brief
 * is explicit that "premium" must not silently mean private school, solar
 * and a borehole. It shifts the defaults; it does not bundle decisions.
 */
type Preset = {
  /** Density tier preferred when no suburb is chosen. */
  foodMultiplier: number
  /** Extra appliances beyond the household-size default. */
  appliances: ApplianceId[]
  dataGb: number
  /** Household goods, personal care, and the rest, per adult-equivalent. */
  otherPerAdult: number
  transport: TransportMode
}

const PRESETS: Record<Lifestyle, Preset> = {
  essential: { foodMultiplier: 0.8, appliances: [], dataGb: 1, otherPerAdult: 15, transport: 'public' },
  balanced: { foodMultiplier: 1.0, appliances: ['geyser'], dataGb: 5, otherPerAdult: 30, transport: 'public' },
  premium: { foodMultiplier: 1.35, appliances: ['geyser', 'aircon'], dataGb: 10, otherPerAdult: 60, transport: 'car' },
}

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */

/**
 * How the household holds its home.
 *
 * The engine priced everybody as a tenant, because rent was the only
 * housing figure it had a field for. Somebody who owns outright, or who
 * lives with family and pays nothing, was handed a compiled rent band
 * for a home they are not renting — a wrong number, not a missing one,
 * and the largest line in the budget.
 */
export type Tenure = 'rent' | 'own' | 'family' | 'other'

export const TENURES: { id: Tenure; label: string; hint: string }[] = [
  { id: 'rent', label: 'I rent', hint: 'Paying a landlord each month' },
  { id: 'own', label: 'I own it', hint: 'A bond, or nothing but upkeep' },
  { id: 'family', label: 'With family', hint: 'No rent of my own' },
  { id: 'other', label: 'Something else', hint: 'Lodging, tied housing, other' },
]

export type BudgetProfile = {
  cityId: string
  suburbId?: string | null
  adults: number
  children: number
  lifestyle: Lifestyle

  /* Everything below is an override. Absent means "use the preset". */
  propertyType?: PropertyType
  bedrooms?: number
  /** Absent means "I have not said", which still defaults to renting. */
  tenure?: Tenure
  /** Rent, bond or upkeep — whatever this household actually pays. */
  housingMonthly?: number
  appliances?: ApplianceId[]
  /**
   * Hours a day each appliance is actually on, where the reader has said.
   * A geyser on for six hours and one on for one are not the same bill,
   * and the appliance list alone cannot tell them apart.
   */
  applianceHours?: Partial<Record<ApplianceId, number>>
  /**
   * A monthly transport figure the reader supplied.
   *
   * The engine could model a commute — mode, distance band, frequency —
   * and could not accept "I spend about sixty dollars a month getting
   * around", which is the one thing many people actually know. It is
   * also what the fuel calculator produces, so without this field that
   * calculator could compute a figure and then had nowhere to put it.
   * Supplied, it replaces the modelled commute rather than adding to
   * it: the reader's own total already contains their fares and fuel.
   */
  transportMonthly?: number
  transportMode?: TransportMode
  tripDistance?: TripDistance
  tripFrequency?: TripFrequency
  vehicleType?: 'saver' | 'hybrid' | 'suv'
  farePerTrip?: number
  phones?: { network: Network; bundleItemId: string }[]
  internetMonthly?: number
  /**
   * Household expenses nobody collects prices for, and which the
   * household is the only authority on.
   *
   * No municipal water tariff is held for anywhere in Zimbabwe, school
   * fees vary by school rather than by city, and healthcare is a medical
   * aid subscription or nothing. These were absent from the engine
   * entirely, so a budget for a family with two children at school left
   * out one of its largest lines and still called itself a cost of
   * living. They are the reader's figures, graded as such.
   */
  waterMonthly?: number
  schoolMonthly?: number
  healthMonthly?: number
  extraMonthly?: number
  /** What the reader called their "anything else" line. */
  extraLabel?: string
  /**
   * Whether to price soap, washing powder and toothpaste.
   *
   * Off unless the planner asks for it, because a budget should contain
   * what someone chose to put in it.
   */
  includeEssentials?: boolean
  /**
   * The shopping list the planner chose.
   *
   * Absent means they never reached the step, and the standard basket is
   * used. Present and empty means they cleared it, which is a different
   * statement and is honoured.
   */
  foodItems?: string[]
  incomeMonthly?: number
  incomeCurrency?: string
}

export type BudgetCategoryId =
  | 'housing' | 'food' | 'essentials' | 'transport' | 'electricity'
  | 'water' | 'internet' | 'mobile' | 'other'
  | 'school' | 'health' | 'extra'

export type CategoryScope = 'city' | 'national' | 'yours'

export type BudgetCategory = {
  id: BudgetCategoryId
  label: string
  range: Range
  confidence: Confidence
  /** True when this category could not be priced at all. */
  missing: boolean
  /** Whether leaving it out would materially misstate the total. */
  major: boolean
  /**
   * Where the figure comes from, geographically.
   *
   *   city     — priced for the place asked about.
   *   national — one figure that applies everywhere we hold it, because
   *              that is how the data exists (a ZETDC tariff, a ZERA
   *              fuel price, a national grocery median), not because the
   *              cost is genuinely uniform.
   *   yours    — the reader supplied it, so it is theirs wherever they go.
   *
   * Two cities compared on a national line differ by exactly zero. That
   * zero is the absence of local data, not a finding, and anything that
   * sets two places side by side has to be able to tell the difference.
   */
  scope: CategoryScope
  assumptions: string[]
  warnings: string[]
  sources: SourceRef[]
  detail: { label: string; value: string }[]
}

export type Budget = {
  profile: BudgetProfile
  currency: string
  categories: BudgetCategory[]
  total: Range
  confidence: Confidence
  /** What the budget does not cover, and whether that matters. */
  completeness: {
    complete: boolean
    missing: { id: BudgetCategoryId; label: string; major: boolean; why: string }[]
  }
  /** Plain-language reading of the result. */
  insights: string[]
  affordability?: {
    income: number
    remaining: Range
    /** Share of income the typical total takes. */
    pressure: 'comfortable' | 'manageable' | 'tight' | 'deficit'
  }
}

const LABELS: Record<BudgetCategoryId, string> = {
  housing: 'Housing',
  food: 'Food',
  essentials: 'Washing & bathroom',
  transport: 'Transport',
  electricity: 'Electricity',
  water: 'Water',
  internet: 'Internet',
  mobile: 'Mobile',
  other: 'Other essentials',
  school: 'School fees',
  health: 'Healthcare',
  extra: 'Anything else',
}

/** Categories whose absence makes a total misleading rather than merely low. */
const MAJOR: BudgetCategoryId[] = ['housing', 'food', 'transport', 'electricity']

function empty(id: BudgetCategoryId, why: string, scope: CategoryScope = 'national'): BudgetCategory {
  return {
    id, label: LABELS[id], range: ZERO_RANGE, confidence: 'none', missing: true,
    major: MAJOR.includes(id), scope, assumptions: [], warnings: [why], sources: [], detail: [],
  }
}

/* ------------------------------------------------------------------ */
/* Categories                                                          */
/* ------------------------------------------------------------------ */

/** What the housing line is called, given how the home is held. */
const HOUSING_WORD: Record<Tenure, string> = {
  rent: 'Rent',
  own: 'Bond and upkeep',
  family: 'Housing',
  other: 'Housing',
}

async function housingCategory(p: BudgetProfile): Promise<BudgetCategory> {
  const tenure: Tenure = p.tenure ?? 'rent'

  /* Living with family is a real answer, and it is not the same answer
     as "we could not find a rent". A compiled band handed to somebody
     who pays nothing is a wrong number in the largest line of their
     budget; zero, stated, is a right one. */
  if (tenure === 'family' && (p.housingMonthly == null || p.housingMonthly === 0)) {
    return {
      id: 'housing', label: LABELS.housing,
      range: ZERO_RANGE,
      confidence: 'high', missing: false, major: true, scope: 'yours',
      assumptions: ['You said you live with family and pay no rent of your own.'],
      warnings: ['This budget carries no housing cost. If you contribute to the household, add it as rent.'],
      sources: [], detail: [{ label: 'Housing', value: 'None paid' }],
    }
  }

  if (p.housingMonthly != null && p.housingMonthly > 0) {
    const word = HOUSING_WORD[tenure]
    return {
      id: 'housing', label: LABELS.housing,
      range: { low: p.housingMonthly, typical: p.housingMonthly, high: p.housingMonthly },
      confidence: 'high', missing: false, major: true, scope: 'yours',
      assumptions: [`${word} is the figure you entered.`],
      /* An owner's monthly outlay is not the whole cost of owning, and
         saying so costs one line. */
      warnings: tenure === 'own'
        ? ['Rates, insurance and maintenance are not included unless you put them in this figure.']
        : [],
      sources: [],
      detail: [{ label: `Your ${word.toLowerCase()}`, value: `${p.housingMonthly}` }],
    }
  }

  /* An owner with no figure entered cannot be priced from rental bands:
     a bond repayment depends on what was borrowed and when, which
     nothing here knows. Asking is the only honest option. */
  if (tenure === 'own') {
    return empty(
      'housing',
      'A bond repayment depends on what was borrowed and when, which we cannot know. Enter what you pay each month.',
      'yours',
    )
  }

  const home = p.propertyType && p.bedrooms
    ? { propertyType: p.propertyType, bedrooms: p.bedrooms }
    : suggestHome(p.adults, p.children)

  const est = await estimateHousing({
    cityId: p.cityId, suburbId: p.suburbId,
    propertyType: home.propertyType, bedrooms: home.bedrooms,
  })

  if (!est) {
    return empty('housing', `No rent range is held for a ${home.bedrooms}-bedroom ${home.propertyType} here.`, 'city')
  }

  return {
    id: 'housing', label: LABELS.housing,
    range: est.range, confidence: est.confidence, missing: false, major: true, scope: 'city',
    assumptions: est.assumptions, warnings: est.warnings, sources: [],
    detail: [
      { label: 'Home', value: `${home.bedrooms}-bedroom ${home.propertyType}` },
      { label: 'Based on', value: est.sourceKind === 'editorial' ? 'Reference range' : `${est.observations} listings` },
    ],
  }
}

async function foodCategory(p: BudgetProfile, currency: string): Promise<BudgetCategory> {
  const mult = PRESETS[p.lifestyle].foodMultiplier

  /* A chosen list is priced as chosen — no scaling up for "staples we
     could not price", because there is no standard basket to be short
     of. What they picked is what they buy. */
  if (p.foodItems) {
    if (!p.foodItems.length) return empty('food', 'No food was chosen for this plan.')

    /* Resolve the chosen ids against the catalogue, not against the
       three hundred items the picker happens to show.
     *
     * `shoppableItems()` is capped, and the planner's basket search
     * covers everything we hold — so filtering the choice through the
     * capped list silently deleted anything found by name. A reader who
     * searched "matemba", ticked a US$2.10/kg price and pressed Next was
     * told "none of the chosen items have a current price", which was
     * both wrong and the exact opposite of what the search had just
     * shown them. */
    const resolved = await groceryItemsByIds(p.foodItems)
    const chosen = resolved.map((i) => ({ itemId: i.id, name: i.name, unit: i.unit }))

    /* Ids `groceryItemsByIds` did not return.
     *
     * That query joins current prices, so it answers "which of these can
     * we price" rather than "which of these exist" — and calling the
     * difference "not in the catalogue" told a reader that kapenta is
     * unknown to us when in fact we know it perfectly well and simply
     * hold no current price for it. Those are different messages, and
     * only one of them is something the reader can fix by sending us a
     * price. So the names are looked up separately. */
    const unresolvedIds = p.foodItems.filter((id) => !resolved.some((i) => i.id === id))
    const known = await itemNames(unresolvedIds)
    const unpricedKnown = unresolvedIds.filter((id) => known.has(id)).map((id) => known.get(id)!)
    const unknown = unresolvedIds.filter((id) => !known.has(id))

    const picked = await pickedBasketCost(chosen, p.adults, p.children, currency)

    /* Every chosen item unpriceable is still a basket, and the reader
       still needs to know which items and why. Collapsing it to "none of
       the chosen items have a current price" throws away the only part
       they can act on — a list of names to go and check. */
    if (!picked) {
      const names = [...unpricedKnown, ...chosen.map((c) => c.name)]
      const why = names.length
        ? `No current price for ${[...new Set(names)].slice(0, 5).join(', ')}.`
        : 'None of the chosen items have a current price.'
      return empty(
        'food',
        unknown.length ? `${why} ${unknown.length} chosen item${unknown.length === 1 ? '' : 's'} no longer exists in the catalogue.` : why,
      )
    }

    const confidence = gradeConfidence({
      observations: picked.observations,
      asOf: picked.asOf,
      spread: 0.4,
      localityMatch: 'national',
      sourceKind: 'observation',
    })

    const gaps = [
      ...(picked.unpriced.length
        ? [`No current price for ${picked.unpriced.length} chosen item${picked.unpriced.length === 1 ? '' : 's'}: ${picked.unpriced.slice(0, 3).join(', ')}.`]
        : []),
      ...(unpricedKnown.length
        ? [`No current price for ${unpricedKnown.join(', ')}, so ${unpricedKnown.length === 1 ? 'it is' : 'they are'} not in this figure.`]
        : []),
      ...(unknown.length
        ? [`${unknown.length} chosen item${unknown.length === 1 ? '' : 's'} no longer exist${unknown.length === 1 ? 's' : ''} in the catalogue.`]
        : []),
    ]

    return {
      id: 'food', label: LABELS.food,
      range: bandAround(picked.typical * mult, confidence),
      confidence,
      missing: false, major: true, scope: 'national',
      assumptions: [
        `${picked.lines.length} item${picked.lines.length === 1 ? '' : 's'} you chose, for ${p.adults + p.children} ${p.adults + p.children === 1 ? 'person' : 'people'}.`,
      ],
      warnings: gaps,
      sources: picked.sources,
      detail: picked.lines
        .slice()
        .sort((a, b) => b.monthly - a.monthly)
        .slice(0, 8)
        .map((l) => ({ label: l.name, value: `${currency === 'USD' ? 'US$' : ''}${l.monthly.toFixed(2)}` })),
    }
  }

  const r = await foodBasketCost(p.adults, p.children, mult, currency)
  if (!r || r.priced === 0) return empty('food', 'No current food prices are held.')

  const confidence = gradeConfidence({
    observations: r.observations,
    asOf: r.asOf,
    spread: 0.4,
    localityMatch: 'national',
    sourceKind: 'observation',
  })

  /* The basket prices what it can. Most staples are ZWL-era only, so the
     figure covers produce and little else — a band around it would imply
     the gap is uncertainty rather than absence, so the gap is stated. */
  const warnings = [...r.warnings]
  const covered = r.priced / r.total

  return {
    id: 'food', label: LABELS.food,
    range: bandAround(r.typical / Math.max(0.35, covered), confidence),
    confidence: covered < 0.6 ? 'low' : confidence,
    missing: false, major: true, scope: 'national',
    assumptions: [
      `A basket for ${p.adults} adult${p.adults === 1 ? '' : 's'}${p.children ? ` and ${p.children} child${p.children === 1 ? '' : 'ren'}` : ''}.`,
      ...(covered < 1
        ? [`Scaled up to cover ${r.total - r.priced} staples we cannot currently price.`]
        : []),
    ],
    warnings,
    sources: r.sources,
    detail: [{ label: 'Items priced', value: `${r.priced} of ${r.total}` }],
  }
}

async function essentialsCategory(p: BudgetProfile, currency: string): Promise<BudgetCategory> {
  const r = await essentialsCost(p.adults, p.children, currency)
  if (!r) return empty('essentials', 'No current prices for soap or washing powder.')

  const confidence = gradeConfidence({
    observations: r.observations,
    asOf: r.asOf,
    spread: 0.4,
    localityMatch: 'national',
    sourceKind: 'observation',
  })

  return {
    id: 'essentials', label: LABELS.essentials,
    range: bandAround(r.typical, confidence),
    confidence,
    missing: false,
    /* Not major: a budget missing its soap is still a usable budget, and
       marking it major would flag every plan that left it switched off. */
    major: false,
    scope: 'national',
    assumptions: [`Soap, washing powder and toothpaste for ${p.adults + p.children} ${p.adults + p.children === 1 ? 'person' : 'people'}.`],
    warnings: r.warnings,
    sources: r.sources,
    detail: r.lines.map((l) => ({ label: l.label, value: `${currency === 'USD' ? 'US$' : ''}${l.monthly.toFixed(2)}` })),
  }
}

async function electricityCategory(p: BudgetProfile): Promise<BudgetCategory> {
  const appliances = p.appliances ?? [
    ...defaultAppliances(p.adults, p.children),
    ...PRESETS[p.lifestyle].appliances,
  ]
  const usage = applianceKwh(appliances, p.adults, p.children, p.applianceHours ?? {})
  const r = await computeElectricity(usage.kwhPerMonth)
  if (r.confidence === 0) return empty('electricity', 'No electricity tariff is held.')

  const confidence = gradeConfidence({ observations: 1, asOf: r.asOf, sourceKind: 'tariff' })

  /* The tariff is exact; what varies is how much the household uses. The
     band reflects consumption uncertainty, not price uncertainty. */
  return {
    id: 'electricity', label: LABELS.electricity,
    range: bandAround(r.value, 'moderate'),
    confidence, missing: false, major: true, scope: 'national',
    assumptions: [`About ${Math.round(usage.kwhPerMonth)} kWh a month from ${appliances.length} appliances.`],
    warnings: r.warnings, sources: r.sources,
    detail: [{ label: 'Usage', value: `${Math.round(usage.kwhPerMonth)} kWh` }],
  }
}

async function transportCategory(p: BudgetProfile, currency: string): Promise<BudgetCategory> {
  /* Their figure beats our model. Somebody who knows what they spend
     getting around knows it better than a distance band does. */
  if (p.transportMonthly != null && p.transportMonthly > 0) {
    return userLine('transport', p.transportMonthly, 'Transport is the figure you entered.')
  }

  const mode = p.transportMode ?? PRESETS[p.lifestyle].transport
  const r = await computeTransport(
    {
      mode,
      distance: p.tripDistance ?? 'medium',
      frequency: p.tripFrequency ?? 'daily-return',
      vehicleType: p.vehicleType ?? 'saver',
      farePerTrip: p.farePerTrip,
      commuters: p.adults,
      cityId: p.cityId,
    },
    currency,
  )

  if (mode === 'walk') {
    return {
      id: 'transport', label: LABELS.transport, range: ZERO_RANGE, confidence: 'high',
      missing: false, major: true, scope: 'yours',
      assumptions: ['You walk or cycle.'], warnings: [],
      sources: [], detail: [],
    }
  }

  const confidence: Confidence = r.basis === 'observation' ? 'moderate' : 'low'
  return {
    id: 'transport', label: LABELS.transport,
    range: bandAround(r.amount, confidence),
    confidence, missing: r.amount === 0, major: true,
    scope: r.local ? 'city' : p.farePerTrip != null ? 'yours' : 'national',
    assumptions: r.assumptions, warnings: r.warnings, sources: r.sources,
    detail: [{ label: 'How', value: mode === 'car' ? 'Driving' : mode === 'mixed' ? 'Car and kombi' : 'Kombi or bus' }],
  }
}

async function mobileCategory(p: BudgetProfile, currency: string): Promise<BudgetCategory> {
  const gb = PRESETS[p.lifestyle].dataGb
  let phones = p.phones
  if (!phones?.length) {
    const list = await bundlesForNetwork('econet', currency)
    const chosen = pickBundle(list, gb)
    phones = chosen
      ? Array.from({ length: p.adults }, () => ({ network: 'econet' as const, bundleItemId: chosen.itemId }))
      : []
  }
  if (!phones.length) return empty('mobile', 'No current bundle prices are held.')

  const r = await computeMobile(phones, currency)
  if (r.total <= 0) return empty('mobile', 'No current bundle prices are held.')

  /* Name the bundle, not just the count. "Each person is priced at the
     bundle they chose" is not traceable unless the page says which one
     — and the reader has just chosen it, so it is the one line they can
     check at a glance. Several different bundles in one household are
     summarised by count rather than listed. */
  const names = [...new Set(r.people.map((x) => x.bundle?.name).filter((n): n is string => !!n))]
  const bundleLabel =
    names.length === 1 ? names[0] : names.length > 1 ? `${names.length} different bundles` : null

  return {
    id: 'mobile', label: LABELS.mobile,
    range: bandAround(r.total, 'high'),
    confidence: 'high', missing: false, major: false, scope: 'national',
    assumptions: r.assumptions, warnings: r.warnings, sources: r.sources,
    detail: [
      { label: 'Phones', value: String(phones.length) },
      ...(bundleLabel ? [{ label: 'Bundle', value: bundleLabel }] : []),
    ],
  }
}

function internetCategory(p: BudgetProfile): BudgetCategory {
  if (p.internetMonthly != null && p.internetMonthly > 0) {
    return {
      id: 'internet', label: LABELS.internet,
      range: { low: p.internetMonthly, typical: p.internetMonthly, high: p.internetMonthly },
      confidence: 'high', missing: false, major: false, scope: 'yours',
      assumptions: ['Home internet is the figure you entered.'], warnings: [], sources: [], detail: [],
    }
  }
  /* Every internet package price held is from 2021 in a currency that no
     longer exists. A band would be invention, so it is declared absent. */
  return empty('internet', 'Home internet package prices are not currently collected. Add yours to include it.')
}

/**
 * Water.
 *
 * No municipal tariff is collected for either city. The brief permits
 * omitting it rather than inventing precision, so it is declared rather
 * than estimated.
 */
function waterCategory(p: BudgetProfile): BudgetCategory {
  if (p.waterMonthly != null && p.waterMonthly > 0) {
    return userLine('water', p.waterMonthly, 'Water is the figure you entered.')
  }
  return empty(
    'water',
    'Municipal water tariffs are not collected for anywhere in Zimbabwe. Enter your bill to include it.',
  )
}

/**
 * A line the household is the only authority on.
 *
 * No school publishes a fee schedule we can collect, medical aid is a
 * subscription rather than a price, and a municipal water bill depends
 * on a tariff nobody publishes. These were simply absent from the
 * engine, so a budget for a family with two children at school left out
 * one of its largest costs and still presented itself as a cost of
 * living. Now they are asked for, and graded as what they are: the
 * reader's own figure, exact for them and evidence of nothing else.
 */
function userLine(
  id: BudgetCategoryId,
  amount: number,
  assumption: string,
  label?: string,
): BudgetCategory {
  return {
    id,
    label: label || LABELS[id],
    range: { low: amount, typical: amount, high: amount },
    confidence: 'high',
    missing: false,
    major: MAJOR.includes(id),
    scope: 'yours',
    assumptions: [assumption],
    warnings: [],
    sources: [],
    detail: [],
  }
}

/**
 * Household goods, personal care, and the everyday rest.
 *
 * A per-adult allowance shifted by the lifestyle preset. It is an
 * allowance, not an observation, and is graded accordingly — but leaving
 * it at zero would understate every budget, which is the failure mode the
 * brief is most concerned with.
 */
function otherCategory(p: BudgetProfile): BudgetCategory {
  const eq = p.adults + p.children * 0.6
  const typical = PRESETS[p.lifestyle].otherPerAdult * eq
  return {
    id: 'other', label: LABELS.other,
    range: bandAround(typical, 'low'),
    confidence: 'low', missing: false, major: false, scope: 'national',
    assumptions: ['An allowance for household goods, personal care and small everyday costs, not observed prices.'],
    warnings: [], sources: [], detail: [],
  }
}

/* ------------------------------------------------------------------ */
/* Composition                                                         */
/* ------------------------------------------------------------------ */

export async function computeBudget(p: BudgetProfile, currency = 'USD'): Promise<Budget> {
  const categories: BudgetCategory[] = [
    await housingCategory(p),
    await foodCategory(p, currency),
    ...(p.includeEssentials ? [await essentialsCategory(p, currency)] : []),
    await transportCategory(p, currency),
    await electricityCategory(p),
    waterCategory(p),
    internetCategory(p),
    await mobileCategory(p, currency),
    otherCategory(p),
    /* The lines nobody collects and the household knows exactly. They
       appear only when the reader has told us, because a school-fees
       row reading "not held" on the budget of somebody with no children
       is noise, not honesty. */
    ...(p.schoolMonthly ? [userLine('school', p.schoolMonthly, 'School fees, as you entered them.')] : []),
    ...(p.healthMonthly ? [userLine('health', p.healthMonthly, 'Medical aid or healthcare, as you entered it.')] : []),
    ...(p.extraMonthly
      ? [userLine('extra', p.extraMonthly, 'An expense you added yourself.', p.extraLabel?.trim() || undefined)]
      : []),
  ]

  const present = categories.filter((c) => !c.missing)
  const total = roundRange(sumRanges(present.map((c) => c.range)))

  const missing = categories
    .filter((c) => c.missing)
    .map((c) => ({ id: c.id, label: c.label, major: c.major, why: c.warnings[0] ?? 'Not held.' }))

  /* One weak category drags the whole answer down, which is the point:
     a total is only as trustworthy as its largest uncertain part. */
  const confidence = present.reduce<Confidence>((acc, c) => weakest(acc, c.confidence), 'high')

  const budget: Budget = {
    profile: p,
    currency,
    categories,
    total,
    confidence,
    completeness: {
      complete: !missing.some((m) => m.major),
      missing,
    },
    insights: [],
  }

  budget.insights = buildInsights(budget)

  if (p.incomeMonthly != null && p.incomeMonthly > 0) {
    const income = p.incomeMonthly
    const remaining = {
      low: income - total.high,
      typical: income - total.typical,
      high: income - total.low,
    }
    const share = total.typical / income
    budget.affordability = {
      income,
      remaining: roundRange(remaining),
      pressure:
        remaining.typical < 0 ? 'deficit' : share <= 0.6 ? 'comfortable' : share <= 0.85 ? 'manageable' : 'tight',
    }
  }

  return budget
}

/**
 * Plain-language reading of the numbers.
 *
 * The brief asks for "what this means" rather than a wall of figures. Each
 * line is derived from the budget, never asserted.
 */
function buildInsights(b: Budget): string[] {
  const out: string[] = []
  const present = b.categories.filter((c) => !c.missing && c.range.typical > 0)
  if (!present.length) return out

  const majorMissing = b.completeness.missing.filter((m) => m.major)
  const minorMissing = b.completeness.missing.filter((m) => !m.major)
  if (majorMissing.length) {
    out.push(
      `This total leaves out ${majorMissing.map((m) => m.label.toLowerCase()).join(' and ')}, so your real cost is higher.`,
    )
  } else if (minorMissing.length) {
    /* Not enough to invalidate the total, but the reader should still know
       which lines are absent rather than zero. */
    out.push(
      `${minorMissing.map((m) => m.label).join(' and ')} ${minorMissing.length === 1 ? 'is' : 'are'} not included — add ${minorMissing.length === 1 ? 'yours' : 'them'} to complete the picture.`,
    )
  }

  if (b.confidence === 'low') {
    out.push('Treat this as a rough guide — the underlying data for at least one category is thin.')
  }

  const housing = b.categories.find((c) => c.id === 'housing')
  if (housing && !housing.missing && housing.range.high > housing.range.low * 1.5) {
    out.push('Rent varies widely here, so the suburb you pick will move this figure more than anything else.')
  }

  return out
}

/** Round a single figure for display without importing the range module. */
export { roundSensibly }
