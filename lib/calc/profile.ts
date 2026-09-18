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
})

export function parseProfile(params: Record<string, string | string[] | undefined>): HouseholdProfile {
  const flat: Record<string, string> = {}
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue
    flat[k] = Array.isArray(v) ? v[0] : v
  }
  // Checkboxes arrive as "on"/absent.
  if (flat.hasVehicle === 'on') flat.hasVehicle = 'true'
  if (flat.medicalAid === 'on') flat.medicalAid = 'true'

  const parsed = profileSchema.safeParse(flat)
  return (parsed.success ? parsed.data : profileSchema.parse({})) as HouseholdProfile
}

export function profileToQuery(p: HouseholdProfile): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(p)) {
    if (v == null || v === '') continue
    q.set(k, String(v))
  }
  return q.toString()
}

export const ARCHETYPES: { id: string; label: string; description: string; profile: Partial<HouseholdProfile> }[] = [
  {
    id: 'single',
    label: 'Single adult',
    description: 'One adult renting a one-bedroom flat in the city, no car.',
    profile: { adults: 1, children: 0, housingType: 'flat-1', tenure: 'rent', electricityKwh: 150, hasVehicle: false, lifestyle: 'modest' },
  },
  {
    id: 'family',
    label: 'Family of four',
    description: 'Two adults, two children, three-bedroom house, one car.',
    profile: { adults: 2, children: 2, housingType: 'house-3', tenure: 'rent', electricityKwh: 400, hasVehicle: true, vehicleKmPerMonth: 900, vehicleType: 'saver', lifestyle: 'modest' },
  },
  {
    id: 'student',
    label: 'Student',
    description: 'One adult in shared accommodation, minimal spending, no car.',
    profile: { adults: 1, children: 0, housingType: 'shared', tenure: 'rent', electricityKwh: 80, hasVehicle: false, lifestyle: 'lean' },
  },
  {
    id: 'couple',
    label: 'Couple, no children',
    description: 'Two adults sharing a two-bedroom flat, one car.',
    profile: { adults: 2, children: 0, housingType: 'flat-2', tenure: 'rent', electricityKwh: 250, hasVehicle: true, vehicleKmPerMonth: 700, vehicleType: 'saver', lifestyle: 'comfortable' },
  },
]

export function archetypeProfile(id: string, overrides: Partial<HouseholdProfile> = {}): HouseholdProfile {
  const base = ARCHETYPES.find((a) => a.id === id)?.profile ?? {}
  return profileSchema.parse({ ...base, ...overrides }) as HouseholdProfile
}
