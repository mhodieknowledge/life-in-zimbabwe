/**
 * Ranges, confidence and completeness — the three things the redesign
 * turns on. A budget that is confidently wrong is worse than one that
 * says it does not know.
 */
import { describe, it, expect } from 'vitest'
import { computeLevers, biggestVariable } from '../lib/calc/levers'
import {
  gradeConfidence, weakest, bandAround, roundSensibly, roundRange,
  formatRange, sumRanges,
} from '../lib/calc/range'
import { computeBudget } from '../lib/calc/budget'
import { suggestHome } from '../lib/calc/housing'

const today = new Date().toISOString().slice(0, 10)
const longAgo = '2021-01-01'

describe('confidence grading', () => {
  it('trusts a current published tariff on its own', () => {
    // ZETDC's bands are the price, not a sample of it.
    expect(gradeConfidence({ observations: 1, asOf: today, sourceKind: 'tariff' })).toBe('high')
  })

  it('downgrades a tariff that has gone stale', () => {
    expect(gradeConfidence({ observations: 1, asOf: longAgo, sourceKind: 'tariff' })).toBe('low')
  })

  it('never grades an editorial reference band above low', () => {
    // These are compiled ranges, not prices anyone was charged.
    expect(gradeConfidence({ observations: 0, asOf: today, sourceKind: 'editorial' })).toBe('low')
    expect(gradeConfidence({ observations: 500, asOf: today, sourceKind: 'editorial' })).toBe('low')
  })

  it('returns none when there is nothing behind the figure', () => {
    expect(gradeConfidence({ observations: 0, asOf: null, sourceKind: 'observation' })).toBe('none')
  })

  it('rewards volume, recency and locality together', () => {
    const strong = gradeConfidence({
      observations: 20, asOf: today, spread: 0.2, localityMatch: 'exact', sourceKind: 'observation',
    })
    const weak = gradeConfidence({
      observations: 1, asOf: longAgo, spread: 1.5, localityMatch: 'national', sourceKind: 'observation',
    })
    expect(strong).toBe('high')
    expect(weak).toBe('low')
  })

  it('penalises sources that disagree with each other', () => {
    const tight = gradeConfidence({ observations: 12, asOf: today, spread: 0.2, sourceKind: 'observation' })
    const wide = gradeConfidence({ observations: 12, asOf: today, spread: 1.5, sourceKind: 'observation' })
    expect(tight).toBe('high')
    expect(wide).not.toBe('high')
  })

  it('takes the weaker grade when combining', () => {
    expect(weakest('high', 'low')).toBe('low')
    expect(weakest('moderate', 'high')).toBe('moderate')
  })
})

describe('precision', () => {
  it('never reports more precision than the evidence carries', () => {
    expect(roundSensibly(743.218)).toBe(740)
    expect(roundSensibly(1237)).toBe(1250)
    expect(roundSensibly(87.4)).toBe(85)
    expect(roundSensibly(7.4)).toBe(7)
  })

  it('keeps small figures useful rather than rounding them away', () => {
    // A $12 line must not round to $0 or $50.
    expect(roundSensibly(12)).toBe(10)
    expect(roundSensibly(4)).toBe(4)
  })

  it('collapses a band whose ends round together', () => {
    const money = (v: number) => `$${v}`
    expect(formatRange({ low: 4.1, typical: 4.2, high: 4.3 }, money)).toBe('$4')
    expect(formatRange({ low: 700, typical: 750, high: 800 }, money)).toBe('$700–$800')
  })

  it('states the currency once across a band', () => {
    const money = (v: number) => `US$${v}`
    const bare = (v: number) => String(v)
    expect(formatRange({ low: 700, typical: 750, high: 800 }, money, bare)).toBe('US$700–800')
  })
})

describe('bands', () => {
  it('widens as confidence falls', () => {
    const high = bandAround(100, 'high')
    const low = bandAround(100, 'low')
    expect(high.high - high.low).toBeLessThan(low.high - low.low)
    expect(high.typical).toBe(100)
  })

  it('sums component bands into a total band', () => {
    const total = sumRanges([
      { low: 10, typical: 20, high: 30 },
      { low: 5, typical: 10, high: 15 },
    ])
    expect(total).toEqual({ low: 15, typical: 30, high: 45 })
  })
})

describe('the budget', () => {
  it('never returns a complete-looking total with housing missing', async () => {
    const b = await computeBudget({ cityId: 'bulawayo-city', adults: 2, children: 2, lifestyle: 'balanced' })
    const housing = b.categories.find((c) => c.id === 'housing')!
    // Either housing is priced, or completeness says the total is partial.
    expect(housing.missing ? !b.completeness.complete : housing.range.typical > 0).toBe(true)
  })

  it('puts a band around the total rather than a single figure', async () => {
    const b = await computeBudget({ cityId: 'bulawayo-city', adults: 1, children: 0, lifestyle: 'balanced' })
    expect(b.total.high).toBeGreaterThan(b.total.low)
    expect(b.total.typical).toBeGreaterThanOrEqual(b.total.low)
    expect(b.total.typical).toBeLessThanOrEqual(b.total.high)
  })

  it('grades the whole budget no higher than its weakest priced part', async () => {
    const b = await computeBudget({ cityId: 'bulawayo-city', adults: 1, children: 0, lifestyle: 'balanced' })
    const order = ['none', 'low', 'moderate', 'high']
    const worst = b.categories
      .filter((c) => !c.missing)
      .reduce((acc, c) => Math.min(acc, order.indexOf(c.confidence)), 3)
    expect(order.indexOf(b.confidence)).toBe(worst)
  })

  it('costs more in a low-density suburb than a high-density one', async () => {
    const kumalo = await computeBudget({ cityId: 'bulawayo-city', suburbId: 'byo-kumalo', adults: 2, children: 2, lifestyle: 'balanced' })
    const nkulumane = await computeBudget({ cityId: 'bulawayo-city', suburbId: 'byo-nkulumane', adults: 2, children: 2, lifestyle: 'balanced' })
    expect(kumalo.total.typical).toBeGreaterThan(nkulumane.total.typical)
  })

  it('scales with the household', async () => {
    const solo = await computeBudget({ cityId: 'bulawayo-city', adults: 1, children: 0, lifestyle: 'balanced' })
    const family = await computeBudget({ cityId: 'bulawayo-city', adults: 2, children: 2, lifestyle: 'balanced' })
    expect(family.total.typical).toBeGreaterThan(solo.total.typical)
  })

  it('reports what is left when income is given', async () => {
    const b = await computeBudget({
      cityId: 'bulawayo-city', adults: 2, children: 2, lifestyle: 'balanced', incomeMonthly: 1500,
    })
    expect(b.affordability).toBeDefined()
    expect(b.affordability!.remaining.typical).toBeCloseTo(1500 - b.total.typical, 0)
  })

  it('calls a budget short when the cost exceeds the income', async () => {
    const b = await computeBudget({
      cityId: 'harare-city', suburbId: 'hre-borrowdale', adults: 2, children: 3, lifestyle: 'premium', incomeMonthly: 200,
    })
    expect(b.affordability!.pressure).toBe('deficit')
  })

  it('explains what the numbers mean in plain language', async () => {
    const b = await computeBudget({ cityId: 'bulawayo-city', adults: 2, children: 2, lifestyle: 'balanced' })
    expect(b.insights.length).toBeGreaterThan(0)
    // Every insight is a sentence, not a label or a bare figure.
    for (const i of b.insights) expect(i).toMatch(/\w+\s\w+.*\./)
  })

  it('names the category that owns the month', async () => {
    /* This used to be the first line of `insights`. It now leads the
       result as "what's driving your cost", so it is asserted where it
       actually lives — and not duplicated four lines further down. */
    const b = await computeBudget({ cityId: 'bulawayo-city', adults: 2, children: 2, lifestyle: 'balanced' })
    const driving = biggestVariable(b)
    expect(driving).not.toBeNull()
    expect(driving!.share).toBeGreaterThan(0)
    expect(driving!.share).toBeLessThanOrEqual(1)

    // It must actually be the biggest, not merely the first.
    const present = b.categories.filter((c) => !c.missing && c.range.typical > 0)
    const max = Math.max(...present.map((c) => c.range.typical))
    expect(driving!.range.typical).toBe(max)

    // And insights must no longer repeat it.
    expect(b.insights.some((i) => /largest cost/i.test(i))).toBe(false)
  })

  it('prices levers against the household, and never offers one that saves nothing', async () => {
    const profile = {
      cityId: 'harare-city',
      suburbId: 'hre-borrowdale',
      adults: 2,
      children: 2,
      lifestyle: 'balanced' as const,
      transportMode: 'car' as const,
      bedrooms: 3,
      propertyType: 'house' as const,
    }
    const b = await computeBudget(profile)
    const levers = await computeLevers(profile, b)

    expect(levers.length).toBeGreaterThan(0)
    for (const l of levers) {
      // A lever that moves nothing is noise.
      expect(Math.abs(l.saving)).toBeGreaterThanOrEqual(8)
      // The resulting month must agree with the saving it claims.
      expect(l.range.typical).toBeCloseTo(b.total.typical - l.saving, 0)
      expect(l.href).toContain('/plan?')
    }
    // Biggest saving first, so the page leads with the real decision.
    for (let i = 1; i < levers.length; i++) {
      expect(levers[i - 1].saving).toBeGreaterThanOrEqual(levers[i].saving)
    }
  })

  it('does not offer to give up a car the household never had', async () => {
    const profile = {
      cityId: 'harare-city',
      adults: 1,
      children: 0,
      lifestyle: 'balanced' as const,
      transportMode: 'public' as const,
    }
    const b = await computeBudget(profile)
    const levers = await computeLevers(profile, b)
    expect(levers.some((l) => l.id === 'no-car')).toBe(false)
  })

  it('names missing categories rather than silently zeroing them', async () => {
    const b = await computeBudget({ cityId: 'bulawayo-city', adults: 1, children: 0, lifestyle: 'balanced' })
    // Water and home internet are not collected; they must be declared.
    const ids = b.completeness.missing.map((m) => m.id)
    expect(ids).toContain('water')
    expect(ids).toContain('internet')
  })
})

describe('home suggestion', () => {
  it('reads a family of four as a three-bedroom house', () => {
    expect(suggestHome(2, 2)).toEqual({ propertyType: 'house', bedrooms: 3 })
  })

  it('puts one person in a one-bedroom flat', () => {
    expect(suggestHome(1, 0)).toEqual({ propertyType: 'flat', bedrooms: 1 })
  })
})
