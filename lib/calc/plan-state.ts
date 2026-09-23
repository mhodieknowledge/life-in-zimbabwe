/**
 * A month, held in a query string.
 *
 * The planner used to be a wizard: eleven questions, next, next, next,
 * and an answer at the end that most people never reached. It is now a
 * hub — a total and a card per part of the month — and each card opens
 * a panel that configures one thing and hands the reader straight back.
 *
 * That shape only works if the state is a single flat thing any screen
 * can read and any screen can hand on. It is the URL, as everything
 * else on this site is: shareable, bookmarkable, survives a reload, and
 * needs no store, no context and no JavaScript.
 *
 * This module is the one place that knows how that URL is spelled, so a
 * panel and the hub cannot disagree about what the reader chose.
 *
 * The spellings are borrowed rather than invented. Groceries are
 * `foodItems` and `q_<id>` because that is what /products already
 * builds and what every plan link in the wild already carries.
 * Appliances are `on_<id>`, `h_<id>` and `w_<id>` because that is what
 * the bill calculator's appliance picker submits, and the planner now
 * uses that picker rather than a second one of its own.
 */
import type { BudgetProfile, BudgetCategoryId } from './budget'
import type { ApplianceId } from './appliances'
import type { Network } from './mobile'

export type SP = Record<string, string | string[] | undefined>

export const one = (sp: SP, k: string): string | undefined =>
  Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined)

/**
 * Every value given for a key, flattened.
 *
 * A shelf of checkboxes all named `foodItems` submits one parameter per
 * tick, while a link built by `planParams` carries them comma-joined.
 * Both are the same answer and both have to read the same, or a reader
 * who ticks fifteen things gets a basket of one.
 */
const many = (sp: SP, k: string): string[] | undefined => {
  const raw = sp[k]
  if (raw === undefined) return undefined
  return [...new Set(
    (Array.isArray(raw) ? raw : [raw])
      .flatMap((v) => String(v).split(','))
      .map((v) => v.trim())
      .filter(Boolean),
  )]
}

const num = (sp: SP, k: string): number | undefined => {
  const raw = one(sp, k)
  if (raw == null || raw === '') return undefined
  const n = Number(raw)
  return Number.isFinite(n) ? n : undefined
}

/** Weeks in an average month. Four would lose three days a year. */
export const WEEKS_PER_MONTH = 52 / 12

/** Days in an average month, for a figure given per day. */
export const DAYS_PER_MONTH = 365 / 12

/** The sections of a month, in the order the hub lists them. */
export const SECTIONS = ['household', 'food', 'power', 'transport', 'connect'] as const
export type Section = (typeof SECTIONS)[number]

/** Which budget lines a section's card reports on. */
export const SECTION_LINES: Record<Section, BudgetCategoryId[]> = {
  household: [],
  food: ['food'],
  power: ['electricity'],
  transport: ['transport'],
  connect: ['mobile', 'internet'],
}

export type PlanState = {
  adults: number
  children: number
  foodItems: string[] | undefined
  quantities: Record<string, number>
  basketId: string | undefined
  appliances: ApplianceId[] | undefined
  applianceHours: Partial<Record<ApplianceId, number>>
  applianceWindows: Record<string, string>
  transportMode: 'fare' | 'fuel' | 'given' | undefined
  farePerDay: number | undefined
  daysPerWeek: number | undefined
  litresPerDay: number | undefined
  /** A monthly figure the reader supplied, or the fuel calculator did. */
  transportGiven: number | undefined
  /** Which pump price the litres are bought at. */
  fuelType: 'petrol' | 'diesel'
  network: Network | undefined
  bundleItemId: string | undefined
  phoneCount: number
  /** What the reader says they spend on data, where we hold no ladder. */
  mobileMonthly: number | undefined
  internetMonthly: number | undefined
}

export function readPlan(sp: SP): PlanState {
  const hours: Partial<Record<ApplianceId, number>> = {}
  const windows: Record<string, string> = {}
  const quantities: Record<string, number> = {}
  const on: ApplianceId[] = []
  let sawAppliance = false

  for (const [k, v] of Object.entries(sp)) {
    const raw = Array.isArray(v) ? v[0] : v
    if (raw == null) continue

    if (k.startsWith('on_')) {
      sawAppliance = true
      if (raw === '1') on.push(k.slice(3) as ApplianceId)
    } else if (k.startsWith('h_')) {
      const n = Number(raw)
      if (Number.isFinite(n) && n >= 0 && n <= 24) hours[k.slice(2) as ApplianceId] = n
    } else if (k.startsWith('w_')) {
      if (/^\d{1,2}-\d{1,2}$/.test(raw)) windows[k.slice(2)] = raw
    } else if (k.startsWith('q_')) {
      const n = Number(raw)
      if (Number.isFinite(n) && n > 0) quantities[k.slice(2)] = n
    }
  }

  const food = many(sp, 'foodItems')
  const mode = one(sp, 'transportMode')
  const fuelType = one(sp, 'fuelType')

  return {
    adults: Math.max(1, Math.min(12, Math.round(num(sp, 'adults') ?? 1))),
    children: Math.max(0, Math.min(12, Math.round(num(sp, 'children') ?? 0))),

    /* Absent and empty are different answers: never asked, versus asked
       and cleared. Only the first falls back to anything. */
    foodItems: food,
    quantities,
    basketId: one(sp, 'basketId') || undefined,

    appliances: sawAppliance ? on : undefined,
    applianceHours: hours,
    applianceWindows: windows,

    transportMode: mode === 'fare' || mode === 'fuel' || mode === 'given' ? mode : undefined,
    farePerDay: num(sp, 'farePerDay'),
    daysPerWeek: num(sp, 'daysPerWeek'),
    litresPerDay: num(sp, 'litresPerDay'),
    transportGiven: num(sp, 'transportMonthly'),
    fuelType: fuelType === 'diesel' ? 'diesel' : 'petrol',

    network: (one(sp, 'network') as Network) || undefined,
    bundleItemId: one(sp, 'bundleItemId') || undefined,
    phoneCount: Math.max(1, Math.min(12, Math.round(num(sp, 'phoneCount') ?? 1))),
    mobileMonthly: num(sp, 'mobileMonthly'),
    internetMonthly: num(sp, 'internetMonthly'),
  }
}

/**
 * What the reader's travelling costs a month.
 *
 * Two ways of knowing, and both are things people can actually answer.
 * A fare and the days you go in is arithmetic. Litres a day times the
 * pump price is arithmetic. What the planner asked before — mode,
 * distance band, frequency, vehicle class — was a model asking to be
 * fed, and the answer it produced was less certain than either of
 * these.
 *
 * Returns null when nothing has been said, and null again when the fuel
 * route is chosen but no pump price is held: litres times an invented
 * price is an invented bill.
 */
export function transportMonthly(p: PlanState, fuelPrice: number | null): number | null {
  /* Somebody who knows what they spend getting around knows it better
     than any arithmetic here does, and it is what the fuel calculator
     hands over when a reader says "use this as my transport budget". */
  if (p.transportMode === 'given') {
    return p.transportGiven != null && p.transportGiven > 0 ? p.transportGiven : null
  }
  if (p.transportMode === 'fare') {
    if (p.farePerDay == null || p.daysPerWeek == null) return null
    return p.farePerDay * p.daysPerWeek * WEEKS_PER_MONTH
  }
  if (p.transportMode === 'fuel') {
    if (p.litresPerDay == null || fuelPrice == null) return null
    return p.litresPerDay * DAYS_PER_MONTH * fuelPrice
  }
  return null
}

/** The state as the budget engine wants it. */
export function toProfile(p: PlanState, fuelPrice: number | null): BudgetProfile {
  const transport = transportMonthly(p, fuelPrice)

  return {
    adults: p.adults,
    children: p.children,
    lifestyle: 'balanced',
    ...(p.foodItems !== undefined ? { foodItems: p.foodItems, foodQuantities: p.quantities } : {}),
    ...(p.appliances !== undefined ? { appliances: p.appliances } : {}),
    ...(Object.keys(p.applianceHours).length ? { applianceHours: p.applianceHours } : {}),
    ...(transport != null ? { transportMonthly: transport } : {}),
    ...(p.network && p.bundleItemId
      ? {
          phones: Array.from({ length: p.phoneCount }, () => ({
            network: p.network as Network,
            bundleItemId: p.bundleItemId as string,
          })),
        }
      : {}),
    ...(p.mobileMonthly != null ? { mobileMonthly: p.mobileMonthly } : {}),
    ...(p.internetMonthly != null ? { internetMonthly: p.internetMonthly } : {}),
  }
}

/** Whether a section has been answered, for the hub's card. */
export function isSet(p: PlanState, s: Section): boolean {
  switch (s) {
    case 'household':
      return true
    case 'food':
      return p.foodItems !== undefined && p.foodItems.length > 0
    case 'power':
      return p.appliances !== undefined && p.appliances.length > 0
    case 'transport':
      return transportSaid(p)
    case 'connect':
      return (
        (p.network != null && p.bundleItemId != null) ||
        p.mobileMonthly != null ||
        p.internetMonthly != null
      )
  }
}

/**
 * The budget lines the hub is allowed to count.
 *
 * The engine prices a whole household whether or not the reader has
 * said anything, because that is what it is for: absent a bundle it
 * buys everybody the Econet ladder's closest fit, absent a tick list
 * it furnishes a plausible house. On a result page built from a
 * completed interview that is reasonable. On a board where four of
 * five cards may be untouched it is not — the figure at the top would
 * be partly our assumptions wearing the reader's clothes.
 *
 * So a line counts only where the reader supplied the thing behind it.
 * Note that this is finer than the section: somebody who enters a home
 * internet bill has answered "internet" and has still said nothing
 * about phones, and their month must not quietly acquire a bundle.
 */
export function countedLines(p: PlanState): Set<BudgetCategoryId> {
  const out = new Set<BudgetCategoryId>()
  if (p.foodItems !== undefined && p.foodItems.length > 0) out.add('food')
  if (p.appliances !== undefined && p.appliances.length > 0) out.add('electricity')
  if (transportSaid(p)) out.add('transport')
  if (p.bundleItemId != null || p.mobileMonthly != null) out.add('mobile')
  if (p.internetMonthly != null) out.add('internet')
  return out
}

const transportSaid = (p: PlanState) =>
  (p.transportMode === 'fare' && p.farePerDay != null && p.daysPerWeek != null) ||
  (p.transportMode === 'fuel' && p.litresPerDay != null) ||
  (p.transportMode === 'given' && p.transportGiven != null && p.transportGiven > 0)

/**
 * Everything the reader has said, as query parameters.
 *
 * A panel carries the whole plan so that finishing one section cannot
 * quietly drop another. Keys the panel is about to ask for again are
 * dropped by the caller, not here.
 */
export function planParams(p: PlanState): URLSearchParams {
  const q = new URLSearchParams()
  q.set('adults', String(p.adults))
  q.set('children', String(p.children))

  if (p.foodItems !== undefined) q.set('foodItems', p.foodItems.join(','))
  for (const [id, n] of Object.entries(p.quantities)) {
    if (p.foodItems?.includes(id)) q.set(`q_${id}`, String(n))
  }
  if (p.basketId) q.set('basketId', p.basketId)

  if (p.appliances !== undefined) {
    for (const id of p.appliances) q.set(`on_${id}`, '1')
    /* An empty list still has to be sayable, or "I run nothing" reads
       as "I never answered" and the preset house comes back. */
    if (!p.appliances.length) q.set('on_none', '0')
  }
  /* Only for appliances that are actually on. The picker submits a
     hidden hours field for all thirteen whether ticked or not, and
     carrying those forward through every link on the hub turns a
     shareable URL into six hundred characters of noise. */
  const running = new Set<string>(p.appliances ?? [])
  for (const [id, h] of Object.entries(p.applianceHours)) if (running.has(id)) q.set(`h_${id}`, String(h))
  for (const [id, w] of Object.entries(p.applianceWindows)) if (running.has(id)) q.set(`w_${id}`, w)

  if (p.transportMode) q.set('transportMode', p.transportMode)
  if (p.farePerDay != null) q.set('farePerDay', String(p.farePerDay))
  if (p.daysPerWeek != null) q.set('daysPerWeek', String(p.daysPerWeek))
  if (p.litresPerDay != null) q.set('litresPerDay', String(p.litresPerDay))
  if (p.transportGiven != null) q.set('transportMonthly', String(p.transportGiven))
  if (p.fuelType !== 'petrol') q.set('fuelType', p.fuelType)

  if (p.network) q.set('network', p.network)
  if (p.bundleItemId) q.set('bundleItemId', p.bundleItemId)
  if (p.phoneCount !== 1) q.set('phoneCount', String(p.phoneCount))
  if (p.mobileMonthly != null) q.set('mobileMonthly', String(p.mobileMonthly))
  if (p.internetMonthly != null) q.set('internetMonthly', String(p.internetMonthly))

  return q
}
