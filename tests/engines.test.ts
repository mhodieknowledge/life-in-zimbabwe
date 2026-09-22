/**
 * The two cost engines, held to each other.
 *
 * This platform runs two of them. `computeBudget` backs the planner, the
 * comparison and the city pages; `computeHouseholdAffordability` backs
 * the assistant's household tool and the scenario model. They are not
 * the same model and are not meant to produce the same number — they
 * differ in preset, in which categories they include, and in how they
 * band.
 *
 * What they must not do is disagree about the evidence. They did, badly
 * and invisibly: the older engine read rent from an `estimates` table
 * that has never had a row in it, so it reported "rent is not included"
 * for every household in every city and returned a total roughly a
 * third of the real one. The city pages published that as a cost of
 * living. Nothing failed, no test went red, and the number was simply
 * wrong everywhere it appeared.
 *
 * So these tests do not assert that the engines agree on a total. They
 * assert that both of them can find the rent, that neither quietly
 * prices a city at a figure with the largest line missing, and that a
 * city we genuinely hold no band for is reported as missing by both
 * rather than by neither.
 */
import { describe, it, expect } from 'vitest'
import { computeBudget } from '../lib/calc/budget'
import { computeHouseholdAffordability } from '../lib/calc/household'
import { archetypeProfile } from '../lib/calc/profile'

/** Cities we hold a rent band for, and one we do not. */
const PRICED = ['harare-city', 'bulawayo-city', 'mutare']
const UNPRICED = 'bindura'

const housingOf = async (cityId: string) => {
  const { cost } = await computeHouseholdAffordability(
    archetypeProfile('family', { locationId: cityId }),
    'USD',
  )
  return cost.lines.find((l) => l.categoryId === 'housing')
}

describe('the two cost engines', () => {
  it.each(PRICED)('both find a rent for %s', async (cityId) => {
    const budget = await computeBudget({ cityId, adults: 2, children: 2, lifestyle: 'essential' })
    const housing = budget.categories.find((c) => c.id === 'housing')
    const legacy = await housingOf(cityId)

    expect(housing?.missing).toBe(false)
    expect(housing!.range.typical).toBeGreaterThan(0)
    expect(legacy?.amount).toBeGreaterThan(0)
  })

  it.each(PRICED)('agree about rent in %s to within a fifth', async (cityId) => {
    const budget = await computeBudget({ cityId, adults: 2, children: 2, lifestyle: 'essential' })
    const housing = budget.categories.find((c) => c.id === 'housing')!
    const legacy = await housingOf(cityId)!

    /* Both read the same band; the newer engine takes its typical and
       the older one converts it, so a small gap is expected and a large
       one means they have drifted onto different evidence again. */
    const ratio = legacy!.amount / housing.range.typical
    expect(ratio).toBeGreaterThan(0.8)
    expect(ratio).toBeLessThan(1.25)
  })

  it('does not report the same total for three different cities', async () => {
    /* The symptom that made the old bug visible: identical figures for
       Harare, Bulawayo and Mutare, because the line that differs
       between them was zero in all three. */
    const totals = await Promise.all(
      PRICED.map(async (cityId) => {
        const { cost } = await computeHouseholdAffordability(
          archetypeProfile('family', { locationId: cityId }),
          'USD',
        )
        return Math.round(cost.total)
      }),
    )
    expect(new Set(totals).size).toBe(totals.length)
  })

  it('both declare housing missing where no band is held', async () => {
    const budget = await computeBudget({ cityId: UNPRICED, adults: 2, children: 2, lifestyle: 'essential' })
    const housing = budget.categories.find((c) => c.id === 'housing')
    const legacy = await housingOf(UNPRICED)

    expect(housing?.missing).toBe(true)
    expect(budget.completeness.complete).toBe(false)
    expect(legacy?.amount).toBe(0)
    expect(legacy?.warnings.length).toBeGreaterThan(0)
  })

  it('never calls a total complete while a major category is absent', async () => {
    const budget = await computeBudget({ cityId: UNPRICED, adults: 2, children: 2, lifestyle: 'essential' })
    const major = budget.completeness.missing.filter((m) => m.major)
    expect(major.length).toBeGreaterThan(0)
    expect(budget.completeness.complete).toBe(false)
  })
})
