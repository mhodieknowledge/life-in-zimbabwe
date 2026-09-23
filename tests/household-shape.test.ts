/**
 * The households the engine can actually describe.
 *
 * It could describe one: a tenant. Everybody else got a compiled rent
 * band for a home they were not renting — a wrong number in the largest
 * line of their budget, which is worse than a missing one. And the
 * expenses that dominate a real Zimbabwean household's month, school
 * fees above all, had no field at all, so a budget could leave out its
 * biggest line and still present itself as a cost of living.
 *
 * These tests pin the four tenures and the four user-entered lines,
 * because each was silently wrong before and would be silently wrong
 * again.
 */
import { describe, it, expect } from 'vitest'
import { computeBudget, type BudgetProfile } from '../lib/calc/budget'

const base: BudgetProfile = {

  adults: 2,
  children: 2,
  lifestyle: 'essential',
}

const housingOf = async (p: BudgetProfile) => {
  const b = await computeBudget(p)
  return { budget: b, housing: b.categories.find((c) => c.id === 'housing')! }
}

describe('tenure', () => {
  it('leaves a tenant’s rent missing until they enter it', async () => {
    /* There is no band to fall back on any more, and that is the point:
       every rent figure this codebase used to carry was compiled rather
       than observed. */
    const { budget, housing } = await housingOf(base)
    expect(housing.missing).toBe(true)
    expect(housing.range.typical).toBe(0)
    expect(budget.completeness.complete).toBe(false)
  })

  it('takes a tenant’s own figure exactly, with no band around it', async () => {
    const { housing } = await housingOf({ ...base, housingMonthly: 420 })
    expect(housing.missing).toBe(false)
    expect(housing.scope).toBe('yours')
    expect(housing.range).toEqual({ low: 420, typical: 420, high: 420 })
  })

  it('charges nothing to someone living with family, and says so', async () => {
    const { budget, housing } = await housingOf({ ...base, tenure: 'family' })
    expect(housing.range.typical).toBe(0)
    expect(housing.missing).toBe(false)
    expect(housing.scope).toBe('yours')
    /* Not missing, so the total is complete — this household really does
       pay no rent, which is different from us not knowing. */
    expect(budget.completeness.complete).toBe(true)
    expect(housing.assumptions.join(' ')).toMatch(/family/i)
  })

  it('asks an owner rather than pricing them off anything', async () => {
    const { budget, housing } = await housingOf({ ...base, tenure: 'own' })
    expect(housing.missing).toBe(true)
    expect(budget.completeness.complete).toBe(false)
  })

  it("takes an owner's own figure", async () => {
    const { housing } = await housingOf({ ...base, tenure: 'own', housingMonthly: 300 })
    expect(housing.range.typical).toBe(300)
    expect(housing.scope).toBe('yours')
  })
})

describe('the expenses only the household knows', () => {
  it('leaves water missing until it is entered', async () => {
    const before = await computeBudget(base)
    expect(before.completeness.missing.some((m) => m.id === 'water')).toBe(true)

    const after = await computeBudget({ ...base, waterMonthly: 25 })
    expect(after.completeness.missing.some((m) => m.id === 'water')).toBe(false)
    const water = after.categories.find((c) => c.id === 'water')!
    expect(water.range.typical).toBe(25)
    expect(water.scope).toBe('yours')
  })

  it('adds school, healthcare and a named extra to the total', async () => {
    const before = await computeBudget(base)
    const after = await computeBudget({
      ...base,
      schoolMonthly: 180,
      healthMonthly: 60,
      extraMonthly: 40,
      extraLabel: 'Domestic worker',
    })

    /* Against the category sum, not the total: the total is rounded to a
       step the evidence can carry (50, above a thousand), so comparing
       it exactly would be testing roundSensibly rather than the new
       lines. */
    const sum = (b: typeof after) =>
      b.categories.filter((c) => !c.missing).reduce((n, c) => n + c.range.typical, 0)
    expect(sum(after) - sum(before)).toBeCloseTo(280, 6)
    expect(after.categories.find((c) => c.id === 'extra')?.label).toBe('Domestic worker')
    for (const id of ['school', 'health', 'extra'] as const) {
      expect(after.categories.find((c) => c.id === id)?.scope).toBe('yours')
    }
  })

  it('does not show a line the reader never asked for', async () => {
    /* A "School fees — not held" row on the budget of somebody with no
       children is noise wearing the clothes of honesty. */
    const b = await computeBudget(base)
    for (const id of ['school', 'health', 'extra'] as const) {
      expect(b.categories.some((c) => c.id === id)).toBe(false)
      expect(b.completeness.missing.some((m) => m.id === id)).toBe(false)
    }
  })
})
