/**
 * A result handed from one surface to another must survive the journey.
 *
 * Every "put this in a budget" button on this platform is a promise that
 * the figure you are looking at is the figure you will get. Two of them
 * were not keeping it. The electricity calculator names a ticked
 * appliance `on_fridge=1` and the planner reads a single
 * `appliances=fridge,lights` list, so the handoff passed parameters the
 * planner ignored in their entirety: the calculator said US$34.50 and
 * the budget said US$15–25 for the same home. The fuel calculator had
 * nowhere to put its figure at all and linked to an empty first
 * question.
 *
 * These tests check the contract at the engine boundary — the shape the
 * links carry, and that the engine reads it — because the failure was
 * silent, produced a plausible number, and would be silent again.
 */
import { describe, it, expect } from 'vitest'
import { computeBudget, type BudgetProfile } from '../lib/calc/budget'
import { adviseElectricity } from '../lib/calc/electricity'
import { computeVehicleFuel } from '../lib/calc/vehicle'

const base: Omit<BudgetProfile, 'cityId'> & { cityId: string } = {
  cityId: 'harare-city',
  adults: 2,
  children: 0,
  lifestyle: 'balanced',
}

describe('the electricity calculator handing over to a budget', () => {
  const home = [
    { id: 'fridge' as const, hoursPerDay: 24 },
    { id: 'lights' as const, hoursPerDay: 9 },
    { id: 'geyser' as const, hoursPerDay: 4 },
  ]

  it('produces a budget band that contains the calculator figure', async () => {
    const calc = await adviseElectricity(home, 2, 0)
    if (calc.usd <= 0) return

    const budget = await computeBudget({
      ...base,
      appliances: home.map((a) => a.id),
      applianceHours: Object.fromEntries(home.map((a) => [a.id, a.hoursPerDay])),
    })
    const line = budget.categories.find((c) => c.id === 'electricity')!

    expect(line.missing).toBe(false)
    /* The band is consumption uncertainty around an exact tariff, so the
       calculator's point figure belongs inside it. Outside means the two
       are reading different appliances again. */
    expect(calc.usd).toBeGreaterThanOrEqual(line.range.low * 0.98)
    expect(calc.usd).toBeLessThanOrEqual(line.range.high * 1.02)
  })

  it('uses the hours it was given rather than a preset', async () => {
    const brief = await computeBudget({
      ...base,
      appliances: ['geyser'],
      applianceHours: { geyser: 1 },
    })
    const long = await computeBudget({
      ...base,
      appliances: ['geyser'],
      applianceHours: { geyser: 8 },
    })
    const of = (b: typeof brief) => b.categories.find((c) => c.id === 'electricity')!.range.typical
    expect(of(long)).toBeGreaterThan(of(brief))
  })
})

describe('the fuel calculator handing over to a budget', () => {
  it('lands as the transport line, at its own figure', async () => {
    const fuel = await computeVehicleFuel(900, 'saver', { currency: 'USD' })
    if (fuel.confidence === 0) return

    const budget = await computeBudget({ ...base, transportMonthly: fuel.value })
    const line = budget.categories.find((c) => c.id === 'transport')!

    expect(line.missing).toBe(false)
    expect(line.scope).toBe('yours')
    expect(line.range.typical).toBeCloseTo(fuel.value, 2)
  })

  it("replaces the modelled commute rather than adding to it", async () => {
    /* The reader's own total already contains their fares and fuel;
       adding a modelled commute on top would double-count. */
    const modelled = await computeBudget({ ...base, transportMode: 'car' })
    const entered = await computeBudget({ ...base, transportMode: 'car', transportMonthly: 40 })

    const of = (b: typeof entered) => b.categories.find((c) => c.id === 'transport')!.range.typical
    expect(of(entered)).toBe(40)
    expect(of(entered)).not.toBeCloseTo(of(modelled) + 40, 1)
  })
})
