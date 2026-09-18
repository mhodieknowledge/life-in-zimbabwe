/**
 * Calculation engine types.
 *
 * Every computed figure carries its inputs, its sources and its confidence,
 * so any number in the UI or an AI answer can be expanded into the exact
 * steps that produced it.
 */
import type { RateBasis } from '../currency'

export type SourceRef = {
  id: string
  name: string
  url?: string | null
  asOf?: string | null
  kind: string
}

export type CalcStep = {
  label: string
  detail: string
  value?: number
  unit?: string
}

/** The return shape of every calculation. Never a bare scalar. */
export type CalcResult<T = number> = {
  value: T
  unit: string
  currency: string
  basis?: RateBasis
  asOf: string | null
  confidence: number
  sources: SourceRef[]
  /** Human-readable derivation, rendered in the UI and by the assistant. */
  steps: CalcStep[]
  /** Defaults the engine applied that the user did not supply. */
  assumptions: string[]
  warnings: string[]
}

export type HouseholdProfile = {
  locationId: string
  adults: number
  children: number
  housingType: 'room' | 'shared' | 'flat-1' | 'flat-2' | 'house-2' | 'house-3' | 'house-4'
  tenure: 'rent' | 'own' | 'family'
  incomeMonthly: number
  incomeCurrency: string
  rateBasis: RateBasis
  electricityKwh: number
  hasVehicle: boolean
  vehicleKmPerMonth?: number
  vehicleType?: 'saver' | 'hybrid' | 'suv'
  publicTransportTripsPerWeek?: number
  internetPackage?: 'none' | 'mobile-only' | 'fibre-basic' | 'fibre-mid' | 'fibre-premium'
  mobileSpendMonthly?: number
  schoolChildren?: number
  medicalAid?: boolean
  lifestyle: 'lean' | 'modest' | 'comfortable'
}

export type CostLine = {
  categoryId: string
  categoryName: string
  domain: string
  isEssential: boolean
  amount: number
  currency: string
  /** observation | tariff | estimate | official | community */
  basis: 'observation' | 'tariff' | 'estimate' | 'official' | 'community'
  confidence: number
  asOf: string | null
  sources: SourceRef[]
  steps: CalcStep[]
  assumptions: string[]
  warnings: string[]
}

export type HouseholdCost = {
  lines: CostLine[]
  totalEssential: number
  totalDiscretionary: number
  total: number
  currency: string
  basis: RateBasis
  confidence: number
  asOf: string | null
  assumptions: string[]
  warnings: string[]
}
