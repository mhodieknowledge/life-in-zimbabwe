/**
 * Appliance electricity model.
 *
 * Almost nobody knows their monthly kWh, but everybody knows what they own.
 * This turns an appliance list into a consumption figure, which the banded
 * ZETDC tariff then prices.
 *
 * The wattages and usage hours below are engineering assumptions about
 * typical domestic appliances — not price data and not measurements of any
 * particular home. They are stated in the result so the user can see and
 * correct them. Prices are never assumed here: the tariff supplies those.
 *
 * A geyser and an electric stove dominate a Zimbabwean bill, which is why
 * they are asked about separately rather than folded into a single
 * "household size" guess.
 */

export type ApplianceId =
  | 'fridge' | 'lights' | 'tv' | 'router' | 'stove' | 'microwave'
  | 'kettle' | 'iron' | 'washing' | 'geyser' | 'fan' | 'aircon' | 'pump'

export type Appliance = {
  id: ApplianceId
  label: string
  /** Rated power draw while running, in watts. */
  watts: number
  /** Hours per day the appliance is switched on. */
  hoursPerDay: number
  /**
   * Fraction of that time it actually draws power. A fridge is plugged in
   * all day but its compressor runs roughly a third of the time; a kettle
   * draws full power for every second it is on.
   */
  duty: number
  /** How the usage is described to the user, in their terms. */
  usageNote: string
  /**
   * Whether usage grows with the number of people. A fridge hums along the
   * same for one person or five; a kettle gets boiled far more often.
   */
  scalesWithPeople: boolean
  group: 'essential' | 'kitchen' | 'comfort'
}

export const APPLIANCES: Appliance[] = [
  { id: 'fridge', label: 'Refrigerator', watts: 150, hoursPerDay: 24, duty: 0.3, usageNote: 'Runs all day, compressor about a third of the time', scalesWithPeople: false, group: 'essential' },
  { id: 'lights', label: 'Lights', watts: 60, hoursPerDay: 5, duty: 1, usageNote: '5 hours a day', scalesWithPeople: false, group: 'essential' },
  { id: 'tv', label: 'Television', watts: 100, hoursPerDay: 4, duty: 1, usageNote: '4 hours a day', scalesWithPeople: false, group: 'essential' },
  { id: 'router', label: 'Wi-Fi router', watts: 10, hoursPerDay: 24, duty: 1, usageNote: 'Left on', scalesWithPeople: false, group: 'essential' },
  { id: 'kettle', label: 'Kettle', watts: 2000, hoursPerDay: 0.25, duty: 1, usageNote: 'About 3 boils a day', scalesWithPeople: true, group: 'kitchen' },
  { id: 'stove', label: 'Electric stove', watts: 2000, hoursPerDay: 1.5, duty: 1, usageNote: '1.5 hours of cooking a day', scalesWithPeople: true, group: 'kitchen' },
  { id: 'microwave', label: 'Microwave', watts: 1200, hoursPerDay: 0.2, duty: 1, usageNote: 'About 12 minutes a day', scalesWithPeople: true, group: 'kitchen' },
  { id: 'iron', label: 'Iron', watts: 1000, hoursPerDay: 0.2, duty: 1, usageNote: 'Twice a week', scalesWithPeople: true, group: 'kitchen' },
  { id: 'washing', label: 'Washing machine', watts: 500, hoursPerDay: 0.4, duty: 1, usageNote: 'About 3 loads a week', scalesWithPeople: true, group: 'kitchen' },
  { id: 'geyser', label: 'Geyser', watts: 3000, hoursPerDay: 2, duty: 1, usageNote: '2 hours of heating a day', scalesWithPeople: true, group: 'comfort' },
  { id: 'fan', label: 'Fan', watts: 60, hoursPerDay: 6, duty: 1, usageNote: '6 hours a day', scalesWithPeople: false, group: 'comfort' },
  { id: 'aircon', label: 'Air conditioner', watts: 1500, hoursPerDay: 4, duty: 1, usageNote: '4 hours a day', scalesWithPeople: false, group: 'comfort' },
  { id: 'pump', label: 'Water pump', watts: 750, hoursPerDay: 0.5, duty: 1, usageNote: '30 minutes a day', scalesWithPeople: false, group: 'comfort' },
]

export const APPLIANCE_MAP = new Map(APPLIANCES.map((a) => [a.id, a]))

/**
 * What a household of this shape probably runs, before the user corrects it.
 *
 * Deliberately conservative: a geyser or an air conditioner doubles a bill,
 * so neither is assumed. Over-estimating someone's electricity is worse
 * than making them tick one more box.
 */
export function defaultAppliances(adults: number, children: number): ApplianceId[] {
  const base: ApplianceId[] = ['fridge', 'lights', 'tv', 'kettle']
  if (adults + children >= 2) base.push('stove', 'iron')
  if (adults + children >= 3) base.push('washing')
  return base
}

/**
 * People beyond the first raise usage of the appliances that get used more
 * when there are more of them, but not proportionally — a second person
 * does not double the cooking. Square root keeps the growth sublinear.
 */
export function peopleFactor(adults: number, children: number): number {
  const people = adults + children * 0.6
  return Math.sqrt(Math.max(1, people))
}

export type ApplianceBreakdown = {
  id: ApplianceId
  label: string
  kwhPerMonth: number
  detail: string
}

export type ApplianceUsage = {
  kwhPerMonth: number
  breakdown: ApplianceBreakdown[]
  assumptions: string[]
}

const DAYS_PER_MONTH = 30.44

/**
 * Monthly kWh for a set of appliances.
 *
 * kWh = watts / 1000 x hours x duty x days, with usage-driven appliances
 * scaled by household size.
 */
export function applianceKwh(
  selected: ApplianceId[],
  adults: number,
  children: number,
  overrides: Partial<Record<ApplianceId, number>> = {},
): ApplianceUsage {
  const factor = peopleFactor(adults, children)
  const breakdown: ApplianceBreakdown[] = []
  let total = 0

  for (const id of selected) {
    const a = APPLIANCE_MAP.get(id)
    if (!a) continue
    const hours = overrides[id] ?? a.hoursPerDay
    const scale = a.scalesWithPeople ? factor : 1
    const kwh = (a.watts / 1000) * hours * a.duty * scale * DAYS_PER_MONTH
    total += kwh
    breakdown.push({
      id: a.id,
      label: a.label,
      kwhPerMonth: Number(kwh.toFixed(1)),
      detail: `${a.watts} W × ${(hours * a.duty).toFixed(2)} h/day${a.scalesWithPeople && scale !== 1 ? ` × ${scale.toFixed(2)} for household size` : ''}`,
    })
  }

  breakdown.sort((x, y) => y.kwhPerMonth - x.kwhPerMonth)

  const assumptions = [
    `Usage is estimated from ${selected.length} appliance${selected.length === 1 ? '' : 's'} at typical power ratings, not measured.`,
  ]
  if (selected.some((id) => APPLIANCE_MAP.get(id)?.scalesWithPeople)) {
    assumptions.push(`Cooking, washing and hot water scaled by ${factor.toFixed(2)}× for ${adults} adult${adults === 1 ? '' : 's'}${children ? ` and ${children} child${children === 1 ? '' : 'ren'}` : ''}.`)
  }

  return { kwhPerMonth: Number(total.toFixed(1)), breakdown, assumptions }
}

/** Compact URL encoding: `fridge,lights,tv`. Unknown ids are dropped. */
export function parseApplianceList(raw: string | undefined): ApplianceId[] | null {
  if (raw == null) return null
  if (raw === '') return []
  const ids = raw.split(',').map((s) => s.trim()).filter(Boolean)
  const valid = ids.filter((id): id is ApplianceId => APPLIANCE_MAP.has(id as ApplianceId))
  return valid
}

/* ------------------------------------------------------------------ */
/* When things are switched on, in the words people use                */
/* ------------------------------------------------------------------ */

/**
 * Nobody knows their kilowatt-hours. Everybody knows the geyser goes on
 * before a bath and the lights come on at eight.
 *
 * Asking for units bought made the reader do the platform's job: work out
 * their own consumption, then come back with a number. So usage is asked
 * for the way it happens — a time of day, or a habit — and the arithmetic
 * stays on this side.
 *
 * Hours are per day. A pattern that is really weekly is divided down to a
 * daily average, because the bill is monthly and the reader does not need
 * to know that is how it was done.
 */
export type UsagePatternId =
  | 'off' | 'all-day' | 'overnight' | 'evening' | 'morning-evening'
  | 'few-hours' | 'about-an-hour' | 'half-hour' | 'few-times-week' | 'weekly'

export type UsagePattern = { id: UsagePatternId; label: string; hoursPerDay: number }

export const USAGE_PATTERNS: UsagePattern[] = [
  { id: 'off', label: 'Not used', hoursPerDay: 0 },
  { id: 'all-day', label: 'All day and night', hoursPerDay: 24 },
  { id: 'overnight', label: 'Overnight, 8pm to 5am', hoursPerDay: 9 },
  { id: 'evening', label: 'Evenings, 6pm to 10pm', hoursPerDay: 4 },
  { id: 'morning-evening', label: 'Morning and evening', hoursPerDay: 6 },
  { id: 'few-hours', label: 'A few hours a day', hoursPerDay: 3 },
  { id: 'about-an-hour', label: 'About an hour a day', hoursPerDay: 1 },
  { id: 'half-hour', label: 'About half an hour a day', hoursPerDay: 0.5 },
  { id: 'few-times-week', label: 'A few times a week', hoursPerDay: 0.3 },
  { id: 'weekly', label: 'Once a week', hoursPerDay: 0.15 },
]

export const USAGE_PATTERN_MAP = new Map(USAGE_PATTERNS.map((p) => [p.id, p]))

/**
 * Where each appliance's picker should start.
 *
 * A fridge is never off, and a geyser is the single biggest thing on a
 * Zimbabwean bill — so it starts at a modest two hours rather than a
 * flattering half hour, and the reader turns it up if that is their life.
 */
export const DEFAULT_PATTERN: Record<ApplianceId, UsagePatternId> = {
  fridge: 'all-day',
  lights: 'overnight',
  tv: 'evening',
  router: 'all-day',
  kettle: 'half-hour',
  stove: 'about-an-hour',
  microwave: 'half-hour',
  iron: 'few-times-week',
  washing: 'few-times-week',
  geyser: 'few-hours',
  fan: 'evening',
  aircon: 'evening',
  pump: 'half-hour',
}

/** Which patterns make sense for this appliance, most likely first. */
export function patternsFor(id: ApplianceId): UsagePattern[] {
  const always = ['fridge', 'router']
  /* A fridge is not switched on for an hour in the evening. Offering that
     choice invites a nonsense bill. */
  if (always.includes(id)) {
    return USAGE_PATTERNS.filter((p) => p.id === 'all-day' || p.id === 'off')
  }
  return USAGE_PATTERNS
}
