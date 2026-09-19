/**
 * Scenario simulation.
 *
 * A scenario is a diff against a baseline profile. The engine recomputes
 * from primitives rather than scaling a previous total, so a change to one
 * input propagates correctly through every dependent line.
 */
import { computeHouseholdAffordability } from './household'
import type { HouseholdProfile, CostLine } from './types'
import type { AffordabilityResult } from './affordability'
import type { RateBasis } from '../currency'

export type ScenarioDelta = {
  rentChange?: number
  fuelPriceChangePct?: number
  electricityKwhChange?: number
  incomeChangePct?: number
  incomeChangeAbs?: number
  adultsChange?: number
  childrenChange?: number
  vehicleKmChange?: number
  dropVehicle?: boolean
  addVehicle?: boolean
  rateBasis?: RateBasis
  lifestyle?: HouseholdProfile['lifestyle']
  locationId?: string
}

export async function applyDelta(base: HouseholdProfile, d: ScenarioDelta): Promise<HouseholdProfile> {
  const p: HouseholdProfile = { ...base }
  if (d.electricityKwhChange) p.electricityKwh = Math.max(0, p.electricityKwh + d.electricityKwhChange)
  if (d.incomeChangeAbs) p.incomeMonthly = Math.max(0, p.incomeMonthly + d.incomeChangeAbs)
  if (d.incomeChangePct) p.incomeMonthly = Math.max(0, p.incomeMonthly * (1 + d.incomeChangePct / 100))
  if (d.adultsChange) p.adults = Math.max(1, p.adults + d.adultsChange)
  if (d.childrenChange) p.children = Math.max(0, p.children + d.childrenChange)
  if (d.vehicleKmChange) p.vehicleKmPerMonth = Math.max(0, (p.vehicleKmPerMonth ?? 800) + d.vehicleKmChange)
  if (d.dropVehicle) p.hasVehicle = false
  if (d.addVehicle) p.hasVehicle = true
  if (d.rateBasis) p.rateBasis = d.rateBasis
  if (d.lifestyle) p.lifestyle = d.lifestyle
  if (d.locationId) p.locationId = d.locationId
  return p
}

export type LineDelta = {
  categoryId: string
  categoryName: string
  before: number
  after: number
  change: number
  changePct: number | null
}

export type ScenarioResult = {
  baseline: { total: number; essential: number; affordability: AffordabilityResult; lines: CostLine[] }
  scenario: { total: number; essential: number; affordability: AffordabilityResult; lines: CostLine[] }
  currency: string
  lineDeltas: LineDelta[]
  totalChange: number
  totalChangePct: number | null
  surplusChange: number
  /** Direct price overrides applied outside the profile, e.g. a rent rise. */
  manualAdjustments: { label: string; amount: number }[]
  warnings: string[]
}

export async function simulate(
  base: HouseholdProfile,
  delta: ScenarioDelta,
  currency = 'USD',
): Promise<ScenarioResult> {
  const before = await computeHouseholdAffordability(base, currency)
  const afterProfile = await applyDelta(base, delta)
  const after = await computeHouseholdAffordability(afterProfile, currency)

  // Adjustments the data cannot express as a profile change. A rent rise is
  // applied directly because we hold no rent observations to re-derive from;
  // it is reported separately so it is never mistaken for observed data.
  const manual: { label: string; amount: number }[] = []
  if (delta.rentChange) manual.push({ label: 'Rent change you entered', amount: delta.rentChange })

  let fuelAdjustment = 0
  if (delta.fuelPriceChangePct) {
    const transportBefore = before.cost.lines.find((l) => l.categoryId === 'transport')?.amount ?? 0
    fuelAdjustment = transportBefore * (delta.fuelPriceChangePct / 100)
    if (fuelAdjustment !== 0) {
      manual.push({ label: `Fuel price ${delta.fuelPriceChangePct > 0 ? 'up' : 'down'} ${Math.abs(delta.fuelPriceChangePct)}%`, amount: fuelAdjustment })
    }
  }

  const manualTotal = manual.reduce((a, m) => a + m.amount, 0)

  const lineDeltas: LineDelta[] = before.cost.lines.map((b) => {
    const a = after.cost.lines.find((l) => l.categoryId === b.categoryId)
    let afterAmount = a?.amount ?? 0
    if (b.categoryId === 'housing' && delta.rentChange) afterAmount += delta.rentChange
    if (b.categoryId === 'transport' && fuelAdjustment) afterAmount += fuelAdjustment
    const change = afterAmount - b.amount
    return {
      categoryId: b.categoryId,
      categoryName: b.categoryName,
      before: b.amount,
      after: afterAmount,
      change,
      changePct: b.amount > 0 ? (change / b.amount) * 100 : null,
    }
  })

  const scenarioTotal = after.cost.total + manualTotal
  const totalChange = scenarioTotal - before.cost.total

  return {
    baseline: {
      total: before.cost.total,
      essential: before.cost.totalEssential,
      affordability: before.affordability,
      lines: before.cost.lines,
    },
    scenario: {
      total: scenarioTotal,
      essential: after.cost.totalEssential + manualTotal,
      affordability: after.affordability,
      lines: after.cost.lines,
    },
    currency,
    lineDeltas,
    totalChange,
    totalChangePct: before.cost.total > 0 ? (totalChange / before.cost.total) * 100 : null,
    surplusChange: (after.affordability.surplus - manualTotal) - before.affordability.surplus,
    manualAdjustments: manual,
    warnings: [...new Set([...before.cost.warnings, ...after.cost.warnings])],
  }
}

/**
 * Category contribution to a total change.
 * Answers "what is driving this" with arithmetic rather than narrative.
 */
export async function attribution(deltas: LineDelta[]): Promise<{ categoryName: string; share: number; change: number }[]> {
  const totalChange = deltas.reduce((a, d) => a + d.change, 0)
  if (totalChange === 0) return []
  return deltas
    .filter((d) => d.change !== 0)
    .map((d) => ({ categoryName: d.categoryName, share: (d.change / totalChange) * 100, change: d.change }))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
}
