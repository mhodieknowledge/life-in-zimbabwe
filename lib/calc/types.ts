/**
 * Calculation engine types.
 *
 * Every computed figure carries its inputs, its sources and its confidence,
 * so any number in the UI or an AI answer can be expanded into the exact
 * steps that produced it.
 */
import type { RateBasis } from '../currency'
import type { ApplianceId } from './appliances'
import type { MobilePerson } from './mobile'
import type { TransportMode, TripDistance, TripFrequency } from './transport'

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

  /* ---- Derived-input fields ----------------------------------------
   * The builder asks what people can answer and works the rest out. Each
   * of these, when present, takes precedence over the raw figure above it,
   * which stays supported so existing links keep resolving.
   * ------------------------------------------------------------------ */

  /** Appliances owned. Derives electricityKwh when present. */
  appliances?: ApplianceId[]
  /** Per-appliance hours-a-day overrides. */
  applianceHours?: Partial<Record<ApplianceId, number>>
  /** One entry per person with a phone. Derives mobile cost when present. */
  mobilePeople?: MobilePerson[]

  transportMode?: TransportMode
  tripDistance?: TripDistance
  tripFrequency?: TripFrequency
  /** Kombi or bus fare for one trip, supplied by the user. */
  farePerTrip?: number
  /** How many people in the household commute. */
  commuters?: number

  /**
   * Rent and home internet, supplied by the user.
   *
   * Neither can be derived: no rent reference data is held, and internet
   * package prices are historical only. Asking is the honest option.
   */
  housingMonthly?: number
  internetMonthly?: number

  /** Basket keys the user removed. */
  basketExclude?: string[]
  /** Basket keys with a user-set monthly quantity. */
  basketQty?: Record<string, number>
  /**
   * Items the user added themselves, by item id, with a monthly quantity.
   * Priced exactly like the standard basket — no separate path.
   */
  basketExtra?: Record<string, number>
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
