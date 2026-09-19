/**
 * Vehicle running cost.
 *
 * Consumption defaults come from the Techzim fuel calculator's verified
 * vehicle categories. They are defaults, not facts about the user's car, so
 * they are declared as assumptions and are overridable.
 */
import { getPrice } from './prices'
import type { CalcResult, CalcStep } from './types'

export const VEHICLE_CATEGORIES = {
  saver: { label: 'Fuel saver', kmPerLitre: 15, fuel: 'petrol', examples: 'Honda Fit, Toyota Vitz, Nissan Note, Mazda Demio' },
  hybrid: { label: 'Hybrid', kmPerLitre: 23, fuel: 'petrol', examples: 'Toyota Aqua, Honda Fit Hybrid, Toyota Prius' },
  suv: { label: 'SUV / truck', kmPerLitre: 10, fuel: 'diesel', examples: 'Toyota Hilux, Ford Ranger, Toyota Fortuner' },
} as const

export type VehicleType = keyof typeof VEHICLE_CATEGORIES

export async function computeVehicleFuel(
  distanceKm: number,
  type: VehicleType,
  opts: { kmPerLitre?: number; currency?: string } = {},
): Promise<CalcResult> {
  const cat = VEHICLE_CATEGORIES[type]
  const kmpl = opts.kmPerLitre ?? cat.kmPerLitre
  const itemId = cat.fuel === 'diesel' ? 'diesel' : 'petrol'

  const price = await getPrice(itemId, { currency: opts.currency ?? 'USD' })
  if (!price || price.n === 0) {
    return {
      value: 0, unit: 'month', currency: opts.currency ?? 'USD', asOf: null, confidence: 0,
      sources: [], steps: [], assumptions: [],
      warnings: [`No ${cat.fuel} price is currently held, so fuel cost cannot be calculated.`],
    }
  }

  const litres = kmpl > 0 ? distanceKm / kmpl : 0
  const cost = litres * price.median

  const steps: CalcStep[] = [
    { label: 'Distance', detail: 'Entered by you', value: distanceKm, unit: 'km' },
    { label: 'Consumption', detail: `${cat.label} (${kmpl} km per litre)`, value: kmpl, unit: 'km/L' },
    { label: 'Litres needed', detail: `${distanceKm} ÷ ${kmpl}`, value: Number(litres.toFixed(2)), unit: 'L' },
    { label: `${cat.fuel === 'diesel' ? 'Diesel' : 'Petrol'} price`, detail: `Median of ${price.n} observation(s)`, value: Number(price.median.toFixed(2)), unit: `${price.currency}/L` },
    { label: 'Fuel cost', detail: `${litres.toFixed(2)} L × ${price.median.toFixed(2)}`, value: Number(cost.toFixed(2)), unit: price.currency },
  ]

  return {
    value: Number(cost.toFixed(2)),
    unit: 'month',
    currency: price.currency,
    asOf: price.observedAt,
    confidence: price.confidence,
    sources: price.sources,
    steps,
    assumptions: [
      opts.kmPerLitre
        ? `Consumption of ${kmpl} km/L as you entered it.`
        : `Assumes ${kmpl} km per litre, the typical figure for a ${cat.label.toLowerCase()} (${cat.examples}). Change this if you know your own.`,
      'Fuel price is the ZERA ceiling; some stations charge less, none may charge more.',
    ],
    warnings: price.warnings,
  }
}

/** Full running cost. Non-fuel components are labelled estimates, never observations. */
export async function computeVehicleRunning(
  distanceKm: number,
  type: VehicleType,
  opts: {
    kmPerLitre?: number
    maintenanceMonthly?: number
    insuranceMonthly?: number
    licenceMonthly?: number
    tollsMonthly?: number
    currency?: string
  } = {},
): Promise<CalcResult> {
  const fuel = await computeVehicleFuel(distanceKm, type, opts)
  const maintenance = opts.maintenanceMonthly ?? 0
  const insurance = opts.insuranceMonthly ?? 0
  const licence = opts.licenceMonthly ?? 0
  const tolls = opts.tollsMonthly ?? 0
  const extras = maintenance + insurance + licence + tolls
  const total = fuel.value + extras

  const steps: CalcStep[] = [...fuel.steps]
  const assumptions = [...fuel.assumptions]

  for (const [label, amount, supplied] of [
    ['Maintenance', maintenance, opts.maintenanceMonthly != null],
    ['Insurance', insurance, opts.insuranceMonthly != null],
    ['Licence & fees', licence, opts.licenceMonthly != null],
    ['Tolls', tolls, opts.tollsMonthly != null],
  ] as const) {
    if (amount > 0) {
      steps.push({ label, detail: supplied ? 'Entered by you' : 'Not held as data', value: amount, unit: fuel.currency })
      if (!supplied) assumptions.push(`${label} is not held as observed data and was not included unless you entered it.`)
    }
  }

  steps.push({ label: 'Total running cost', detail: 'Fuel plus other costs', value: Number(total.toFixed(2)), unit: fuel.currency })
  if (distanceKm > 0) {
    steps.push({ label: 'Cost per km', detail: `${total.toFixed(2)} ÷ ${distanceKm}`, value: Number((total / distanceKm).toFixed(4)), unit: `${fuel.currency}/km` })
  }

  return {
    ...fuel,
    value: Number(total.toFixed(2)),
    steps,
    assumptions,
    warnings: [
      ...fuel.warnings,
      ...(extras === 0 ? ['Only fuel is included. Maintenance, insurance, licensing and tolls are real costs we do not hold reliable data for — enter your own to include them.'] : []),
    ],
  }
}
