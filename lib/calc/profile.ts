/**
 * Household profile encoding.
 *
 * Profiles live in the URL so a result can be shared, bookmarked and
 * reasoned about without an account. Parsing is total: unknown or malformed
 * input falls back to a documented default rather than throwing.
 */
import { z } from 'zod'
import type { HouseholdProfile } from './types'
import { RATE_BASES } from '../currency'
import { parseApplianceList } from './appliances'
import { FOOD_BASKET } from './household'
import { parseMobilePeople, encodeMobilePeople, type MobilePerson } from './mobile'

const BASKET_KEYS = FOOD_BASKET.map((b) => b.key)

export const profileSchema = z.object({
  locationId: z.string().default('harare-city'),
  adults: z.coerce.number().int().min(1).max(12).default(1),
  children: z.coerce.number().int().min(0).max(12).default(0),
  housingType: z.enum(['room', 'shared', 'flat-1', 'flat-2', 'house-2', 'house-3', 'house-4']).default('flat-1'),
  tenure: z.enum(['rent', 'own', 'family']).default('rent'),
  incomeMonthly: z.coerce.number().min(0).max(1_000_000).default(0),
  incomeCurrency: z.enum(['USD', 'ZWG']).default('USD'),
  rateBasis: z.enum(RATE_BASES).default('official'),
  electricityKwh: z.coerce.number().min(0).max(5000).default(150),
  hasVehicle: z.coerce.boolean().default(false),
  vehicleKmPerMonth: z.coerce.number().min(0).max(20_000).optional(),
  vehicleType: z.enum(['saver', 'hybrid', 'suv']).optional(),
  publicTransportTripsPerWeek: z.coerce.number().min(0).max(100).optional(),
  internetPackage: z.enum(['none', 'mobile-only', 'fibre-basic', 'fibre-mid', 'fibre-premium']).optional(),
  mobileSpendMonthly: z.coerce.number().min(0).max(10_000).optional(),
  schoolChildren: z.coerce.number().min(0).max(12).optional(),
  medicalAid: z.coerce.boolean().optional(),
  lifestyle: z.enum(['lean', 'modest', 'comfortable']).default('modest'),

  /* Derived-input fields. Each arrives as a compact string in the URL and
     is decoded before validation, so a malformed value degrades to absent
     rather than throwing. */
  appliances: z.array(z.string()).optional(),
  applianceHours: z.record(z.string(), z.number()).optional(),
  mobilePeople: z.array(z.object({ network: z.string(), bundleItemId: z.string() })).optional(),
  transportMode: z.enum(['car', 'public', 'walk', 'mixed']).optional(),
  tripDistance: z.enum(['short', 'medium', 'long']).optional(),
  tripFrequency: z.enum(['daily-return', 'daily-return-7', 'few-weekly', 'occasional']).optional(),
  farePerTrip: z.coerce.number().min(0).max(1000).optional(),
  commuters: z.coerce.number().int().min(0).max(12).optional(),
  housingMonthly: z.coerce.number().min(0).max(1_000_000).optional(),
  internetMonthly: z.coerce.number().min(0).max(100_000).optional(),
  basketExclude: z.array(z.string()).optional(),
  basketQty: z.record(z.string(), z.number()).optional(),
  basketExtra: z.record(z.string(), z.number()).optional(),
})

/** `key:number,key:number` — used for appliance hours and basket quantities. */
function parseNumberMap(raw: string | undefined): Record<string, number> | undefined {
  if (!raw) return undefined
  const out: Record<string, number> = {}
  for (const part of raw.split(',')) {
    const [k, v] = part.split(':')
    const n = Number(v)
    if (k && Number.isFinite(n) && n >= 0) out[k] = n
  }
  return Object.keys(out).length ? out : undefined
}

export function encodeNumberMap(map: Record<string, number> | undefined): string | undefined {
  if (!map) return undefined
  const s = Object.entries(map).map(([k, v]) => `${k}:${v}`).join(',')
  return s || undefined
}

/** Fields that legitimately arrive several times from one form. */
const MULTI_FIELDS = new Set([
  'appliances', 'basketExclude', 'basketInclude', 'mobilePeople',
  /* The power step renders one "when is it on" picker per appliance, each
     submitting "id:hours". Taking the first would keep the fridge and
     silently drop the rest of the house. */
  'applianceHours',
])

export function parseProfile(params: Record<string, string | string[] | undefined>): HouseholdProfile {
  const flat: Record<string, string> = {}
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue
    /* A checkbox group submits one param per ticked box. Taking [0] would
       keep the first appliance and silently drop the rest. */
    flat[k] = Array.isArray(v) ? (MULTI_FIELDS.has(k) ? v.join(',') : v[0]) : v
  }
  /* Checkboxes arrive as "on"/absent. The booleans also travel as the
     literal "false" in a shared link, and z.coerce.boolean() reads any
     non-empty string as true — which silently put a car, and its fuel
     cost, into every profile that had said no to one. */
  for (const k of ['hasVehicle', 'medicalAid'] as const) {
    const v = flat[k]
    if (v === 'on' || v === 'true' || v === '1') flat[k] = 'true'
    else if (v === 'false' || v === '0' || v === '') flat[k] = ''
  }

  /* Compact URL encodings are decoded into real shapes before validation. */
  const decoded: Record<string, unknown> = { ...flat }
  const appliances = parseApplianceList(flat.appliances)
  if (appliances) decoded.appliances = appliances
  /* The connect step renders one network/tier pair per person, named by
     index, because a repeated select would give two unpaired lists. They
     are folded back into the encoded form here. */
  const indexed: MobilePerson[] = []
  for (let i = 0; flat[`mobileNetwork${i}`] != null; i++) {
    const net = flat[`mobileNetwork${i}`]
    const bundle = flat[`mobileBundle${i}`]
    if (net && bundle) indexed.push({ network: net as MobilePerson['network'], bundleItemId: bundle })
  }
  const mobilePeople = indexed.length ? parseMobilePeople(encodeMobilePeople(indexed)) : parseMobilePeople(flat.mobilePeople)
  if (mobilePeople) decoded.mobilePeople = mobilePeople
  const hours = parseNumberMap(flat.applianceHours)
  if (hours) {
    decoded.applianceHours = hours
    /* Saying when something is on is also saying that it is on. Without
       this, a home described entirely through the usage pickers would
       arrive with hours for everything and an empty appliance list, and
       be priced at nothing. */
    if (!appliances) {
      const on = Object.entries(hours).filter(([, v]) => v > 0).map(([k]) => k)
      if (on.length) decoded.appliances = on
    }
  }
  const qty = parseNumberMap(flat.basketQty)
  if (qty) decoded.basketQty = qty
  /* The basket step renders one quantity box per added item, named
     extraQty_<itemId>. A quantity of zero removes the item, which is why
     the row has no separate delete control. */
  const qtyFields = Object.keys(flat).filter((k) => k.startsWith('extraQty_'))
  if (qtyFields.length) {
    const map: Record<string, number> = {}
    for (const k of qtyFields) {
      const n = Number(flat[k])
      if (Number.isFinite(n) && n > 0) map[k.slice('extraQty_'.length)] = n
    }
    decoded.basketExtra = map
  } else {
    const extra = parseNumberMap(flat.basketExtra)
    if (extra) decoded.basketExtra = extra
  }
  if (flat.basketExclude != null) {
    decoded.basketExclude = flat.basketExclude ? flat.basketExclude.split(',').filter(Boolean) : []
  }
  /* The builder asks the question the natural way round — tick what you
     buy — so it submits what to keep. The engine works in exclusions, so
     the complement is taken here. An absent parameter means the question
     was never asked and the whole basket stands. */
  if (flat.basketInclude != null) {
    const keep = new Set(flat.basketInclude.split(',').filter(Boolean))
    decoded.basketExclude = BASKET_KEYS.filter((k) => !keep.has(k))
  }

  const parsed = profileSchema.safeParse(decoded)
  return (parsed.success ? parsed.data : profileSchema.parse({})) as HouseholdProfile
}

export function profileToQuery(p: HouseholdProfile): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(p)) {
    if (v == null || v === '') continue
    /* The structured fields re-encode compactly; String() on an array or
       object would put "[object Object]" in the URL. */
    if (k === 'mobilePeople') { q.set(k, encodeMobilePeople(v as never)); continue }
    if (k === 'appliances' || k === 'basketExclude') { q.set(k, (v as string[]).join(',')); continue }
    if (k === 'applianceHours' || k === 'basketQty' || k === 'basketExtra') {
      const enc = encodeNumberMap(v as Record<string, number>)
      if (enc) q.set(k, enc)
      continue
    }
    q.set(k, String(v))
  }
  return q.toString()
}

export const ARCHETYPES: { id: string; label: string; description: string; householdLine: string; profile: Partial<HouseholdProfile> }[] = [
  {
    id: 'single',
    label: 'Single adult',
    description: 'One adult renting a one-bedroom flat in the city, no car.',
    householdLine: '1 adult',
    profile: { adults: 1, children: 0, housingType: 'flat-1', tenure: 'rent', electricityKwh: 150, hasVehicle: false, lifestyle: 'modest' },
  },
  {
    id: 'family',
    label: 'Family of four',
    description: 'Two adults, two children, three-bedroom house, one car.',
    householdLine: '2 adults · 2 children',
    profile: { adults: 2, children: 2, housingType: 'house-3', tenure: 'rent', electricityKwh: 400, hasVehicle: true, vehicleKmPerMonth: 900, vehicleType: 'saver', lifestyle: 'modest' },
  },
  {
    id: 'student',
    label: 'Student',
    description: 'One adult in shared accommodation, minimal spending, no car.',
    householdLine: '1 adult',
    profile: { adults: 1, children: 0, housingType: 'shared', tenure: 'rent', electricityKwh: 80, hasVehicle: false, lifestyle: 'lean' },
  },
  {
    id: 'couple',
    label: 'Couple, no children',
    description: 'Two adults sharing a two-bedroom flat, one car.',
    householdLine: '2 adults',
    profile: { adults: 2, children: 0, housingType: 'flat-2', tenure: 'rent', electricityKwh: 250, hasVehicle: true, vehicleKmPerMonth: 700, vehicleType: 'saver', lifestyle: 'comfortable' },
  },
]

export function archetypeProfile(id: string, overrides: Partial<HouseholdProfile> = {}): HouseholdProfile {
  const base = ARCHETYPES.find((a) => a.id === id)?.profile ?? {}
  return profileSchema.parse({ ...base, ...overrides }) as HouseholdProfile
}
