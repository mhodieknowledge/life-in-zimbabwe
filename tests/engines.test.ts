/**
 * The two cost engines, held to each other.
 *
 * This platform runs two of them. `computeBudget` backs the planner;
 * `computeHouseholdAffordability` backs the assistant's household tool
 * and the scenario model. They are not the same model and are not meant
 * to produce the same number — they differ in preset, in which
 * categories they include, and in how they band.
 *
 * What they must not do is disagree about the evidence, and they have
 * form. The older engine once read rent from an `estimates` table that
 * has never had a row in it, reported "rent is not included" for every
 * household, and returned a total roughly a third of the real one,
 * which the city pages published as a cost of living. Nothing failed
 * and no test went red.
 *
 * Both engines now hold the same position, which is the only honest one
 * available: we have no rent figures for anywhere in Zimbabwe. Rental
 * listings cannot be collected, and the bands this codebase used to
 * carry were compiled rather than observed. So these tests pin the
 * thing that would be a scandal if it broke — that neither engine ever
 * produces a rent nobody gave it, and that a total missing its largest
 * line says so instead of quietly counting the gap as zero.
 */
import { describe, it, expect } from 'vitest'
import { computeBudget } from '../lib/calc/budget'
import { computeHouseholdAffordability } from '../lib/calc/household'
import { archetypeProfile } from '../lib/calc/profile'

const RENT = 480

const legacyHousing = async (housingMonthly?: number) => {
  const { cost } = await computeHouseholdAffordability(
    archetypeProfile('family', housingMonthly != null ? { housingMonthly } : {}),
    'USD',
  )
  return cost.lines.find((l) => l.categoryId === 'housing')
}

const plannerHousing = async (housingMonthly?: number) => {
  const budget = await computeBudget({
    adults: 2,
    children: 2,
    lifestyle: 'essential',
    ...(housingMonthly != null ? { housingMonthly } : {}),
  })
  return { budget, housing: budget.categories.find((c) => c.id === 'housing') }
}

describe('the two cost engines', () => {
  it('neither invents a rent when none was given', async () => {
    const { housing } = await plannerHousing()
    const legacy = await legacyHousing()

    expect(housing?.missing).toBe(true)
    expect(housing?.range.typical).toBe(0)
    expect(legacy?.amount).toBe(0)
  })

  it('says what is missing rather than calling the total complete', async () => {
    const { budget } = await plannerHousing()

    expect(budget.completeness.complete).toBe(false)
    expect(budget.completeness.missing.some((m) => m.id === 'housing' && m.major)).toBe(true)
  })

  it('both use the reader’s own figure, exactly, when they have one', async () => {
    const { housing } = await plannerHousing(RENT)
    const legacy = await legacyHousing(RENT)

    expect(housing?.missing).toBe(false)
    expect(housing?.range.typical).toBe(RENT)
    /* A band would be wrong here: the reader did not give us a range,
       they gave us a number. */
    expect(housing?.range.low).toBe(RENT)
    expect(housing?.range.high).toBe(RENT)
    expect(legacy?.amount).toBe(RENT)
  })

  it('a rent moves the total by exactly its own value', async () => {
    const withoutRent = await computeBudget({ adults: 2, children: 2, lifestyle: 'essential' })
    const withRent = await computeBudget({
      adults: 2,
      children: 2,
      lifestyle: 'essential',
      housingMonthly: RENT,
    })

    /* Nothing else may shift. A rent that also moved food or transport
       would mean some other line was being derived from it. */
    expect(withRent.total.typical - withoutRent.total.typical).toBeCloseTo(RENT, 2)
  })

  it('living with family is nothing paid, not nothing known', async () => {
    const budget = await computeBudget({
      adults: 2,
      children: 2,
      lifestyle: 'essential',
      tenure: 'family',
    })
    const housing = budget.categories.find((c) => c.id === 'housing')

    expect(housing?.missing).toBe(false)
    expect(housing?.range.typical).toBe(0)
    expect(housing?.confidence).toBe('high')
  })
})
