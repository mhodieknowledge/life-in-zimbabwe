/**
 * Transport from travel behaviour.
 *
 * Nobody tracks their monthly transport spend, but everybody knows how they
 * get to work and roughly how far it is. This turns that into a cost.
 *
 * Car travel is priced properly: distance and consumption give litres, and
 * the observed ZERA fuel price gives the cost.
 *
 * Kombi and bus fares are NOT collected — the only fare-shaped records in
 * the database are toll-gate charges, which are a different thing entirely.
 * Rather than invent a fare, the user supplies one; it is carried as their
 * figure, never as an observation, and the default is labelled as a starting
 * point to correct rather than a price we assert.
 */
import { computeVehicleFuel, type VehicleType } from './vehicle'
import type { CalcStep, SourceRef } from './types'

export type TransportMode = 'car' | 'public' | 'walk' | 'mixed'

export const TRANSPORT_MODES: { id: TransportMode; label: string; icon: string; hint: string }[] = [
  { id: 'car', label: 'Own car', icon: 'directions_car', hint: 'You drive yourself' },
  { id: 'public', label: 'Kombi or bus', icon: 'directions_bus', hint: 'Public transport' },
  { id: 'walk', label: 'Walk or cycle', icon: 'directions_walk', hint: 'Mostly on foot' },
  { id: 'mixed', label: 'A bit of each', icon: 'alt_route', hint: 'Car and public transport' },
]

/**
 * How far a usual one-way trip is.
 *
 * Suburb-level locations are not held, so a route cannot be measured
 * between two points inside a city. A band the user recognises is more
 * honest than a distance we cannot derive.
 */
export const TRIP_DISTANCES = [
  { id: 'short', label: 'Nearby', km: 5, hint: 'Within the suburb' },
  { id: 'medium', label: 'Across town', km: 15, hint: 'Usual commute' },
  { id: 'long', label: 'Far', km: 30, hint: 'Other side of the city' },
] as const

export type TripDistance = (typeof TRIP_DISTANCES)[number]['id']
export const TRIP_DISTANCE_MAP = new Map(TRIP_DISTANCES.map((t) => [t.id, t]))

export const TRIP_FREQUENCIES = [
  { id: 'daily-return', label: 'There and back, every weekday', tripsPerMonth: 44 },
  { id: 'daily-return-7', label: 'There and back, every day', tripsPerMonth: 61 },
  { id: 'few-weekly', label: 'A few times a week', tripsPerMonth: 24 },
  { id: 'occasional', label: 'Now and then', tripsPerMonth: 8 },
] as const

export type TripFrequency = (typeof TRIP_FREQUENCIES)[number]['id']
export const TRIP_FREQUENCY_MAP = new Map(TRIP_FREQUENCIES.map((t) => [t.id, t]))

/**
 * A starting point for a kombi fare, in USD, for the user to confirm.
 *
 * This is NOT observed data. Fares are not collected, so this figure is
 * presented as an editable default and every result built on it is labelled
 * as the user's own figure.
 */
export const DEFAULT_FARE_USD = 0.5

export type TransportInput = {
  mode: TransportMode
  distance: TripDistance
  frequency: TripFrequency
  /** Car only. */
  vehicleType?: VehicleType
  /** Public transport only: what one trip costs, in the result currency. */
  farePerTrip?: number
  /** How many people in the household travel this way. */
  commuters?: number
}

export type TransportEstimate = {
  amount: number
  currency: string
  /** Whether the figure rests on observed prices or on the user's own fare. */
  basis: 'observation' | 'estimate'
  confidence: number
  asOf: string | null
  sources: SourceRef[]
  steps: CalcStep[]
  assumptions: string[]
  warnings: string[]
}

const NONE: Omit<TransportEstimate, 'currency'> = {
  amount: 0, basis: 'estimate', confidence: 1, asOf: null,
  sources: [], steps: [], assumptions: [], warnings: [],
}

/** Monthly transport cost from how the household actually travels. */
export async function computeTransport(input: TransportInput, currency = 'USD'): Promise<TransportEstimate> {
  const trips = TRIP_FREQUENCY_MAP.get(input.frequency)?.tripsPerMonth ?? 44
  const km = TRIP_DISTANCE_MAP.get(input.distance)?.km ?? 15
  const commuters = Math.max(1, input.commuters ?? 1)

  if (input.mode === 'walk') {
    return {
      ...NONE, currency,
      steps: [{ label: 'Transport', detail: 'Walking or cycling — no fare or fuel', value: 0, unit: currency }],
      assumptions: ['You said you mostly walk or cycle, so no transport cost is included.'],
    }
  }

  const carShare = input.mode === 'mixed' ? 0.5 : 1
  const publicShare = input.mode === 'mixed' ? 0.5 : 1

  const steps: CalcStep[] = []
  const assumptions: string[] = []
  const warnings: string[] = []
  const sources: SourceRef[] = []
  let amount = 0
  let asOf: string | null = null
  let confidence = 1
  let sawObservation = false
  let sawEstimate = false

  /* ---- Car ---- */
  if (input.mode === 'car' || input.mode === 'mixed') {
    const monthlyKm = km * trips * carShare
    const fuel = await computeVehicleFuel(monthlyKm, input.vehicleType ?? 'saver', { currency })
    if (fuel.confidence === 0) {
      warnings.push(...fuel.warnings)
    } else {
      amount += fuel.value
      sawObservation = true
      asOf = fuel.asOf
      confidence = Math.min(confidence, fuel.confidence)
      sources.push(...fuel.sources)
      steps.push({
        label: 'Driving',
        detail: `${km} km × ${Math.round(trips * carShare)} trips a month`,
        value: Number(fuel.value.toFixed(2)),
        unit: currency,
      })
      steps.push(...fuel.steps)
      assumptions.push(...fuel.assumptions)
      warnings.push(...fuel.warnings)
    }
    warnings.push('Fuel only. Maintenance, insurance, licensing and tolls are not included.')
  }

  /* ---- Kombi / bus ---- */
  if (input.mode === 'public' || input.mode === 'mixed') {
    const fare = input.farePerTrip ?? DEFAULT_FARE_USD
    const publicTrips = trips * publicShare * commuters
    const cost = fare * publicTrips
    amount += cost
    sawEstimate = true
    steps.push({
      label: 'Kombi or bus',
      detail: `${Math.round(publicTrips)} trips × ${fare.toFixed(2)}${commuters > 1 ? ` (${commuters} people)` : ''}`,
      value: Number(cost.toFixed(2)),
      unit: currency,
    })
    assumptions.push(
      input.farePerTrip != null
        ? `A fare of ${fare.toFixed(2)} ${currency} a trip, as you entered it.`
        : `A fare of ${fare.toFixed(2)} ${currency} a trip. Fares are not collected as data, so this is a starting figure — change it to what you actually pay.`,
    )
    warnings.push('Kombi and bus fares are not collected, so this part rests on the fare above rather than on observed prices.')
    confidence = Math.min(confidence, 0.4)
  }

  return {
    amount: Number(amount.toFixed(2)),
    currency,
    // A total that leans on a user-supplied fare is not an observation,
    // even when part of it came from the fuel price.
    basis: sawEstimate ? 'estimate' : sawObservation ? 'observation' : 'estimate',
    confidence,
    asOf,
    sources,
    steps,
    assumptions,
    warnings,
  }
}
