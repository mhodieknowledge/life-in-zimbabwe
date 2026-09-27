/**
 * What the front page remembers, and what a price movement means.
 *
 * Both of these feed figures to the homepage, so both are held to the
 * same rule as the rest of the engine: a malformed input produces
 * nothing rather than something plausible, and no claim is made that the
 * inputs do not support.
 */
import { describe, it, expect } from 'vitest'
import {
  encodeSituation, parseSituation, budgetProfileFor, planHref, householdLine,
  type Situation,
} from '../lib/situation'
import { basketImpact } from '../lib/calc/basket-impact'
import type { Mover } from '../lib/db/queries'

const SAMPLE: Situation = {
  adults: 2,
  children: 2,
  lifestyle: 'balanced',
  housingMonthly: 450,
}

describe('the remembered situation', () => {
  it('survives a round trip through a cookie', () => {
    expect(parseSituation(encodeSituation(SAMPLE))).toEqual(SAMPLE)
  })

  it('round-trips a household with nothing optional set', () => {
    const bare: Situation = {
      adults: 1, children: 0, lifestyle: 'essential', housingMonthly: null,
    }
    expect(parseSituation(encodeSituation(bare))).toEqual(bare)
  })

  /* A cookie is user-editable and survives deploys, so every one of these
     has to degrade to "we know nothing" rather than throw inside a render
     or, worse, produce a household nobody described. */
  it.each([
    ['absent', undefined],
    ['empty', ''],
    ['junk', 'not-a-situation'],
    ['a city id with a path in it', '../../etc|x|2|2|balanced|'],
    ['no household', 'harare-city||||balanced|'],
    ['an unknown lifestyle', 'harare-city||2|2|lavish|'],
    ['zero adults', 'harare-city||0|2|balanced|'],
    ['more children than anyone has', 'harare-city||2|99|balanced|'],
  ])('refuses %s', (_label, raw) => {
    expect(parseSituation(raw as string | undefined)).toBeNull()
  })

  it('drops a rent that is not a positive number rather than failing the whole cookie', () => {
    const s = parseSituation('2|2|balanced|abc')
    expect(s?.housingMonthly).toBeNull()
    expect(s?.adults).toBe(2)
  })

  it('feeds the budget engine the rent the reader gave', () => {
    expect(budgetProfileFor(SAMPLE)).toMatchObject({
      adults: 2, children: 2, housingMonthly: 450,
    })
  })

  it('omits rent entirely when none was given, rather than sending a zero', () => {
    const p = budgetProfileFor({ ...SAMPLE, housingMonthly: null })
    expect('housingMonthly' in p).toBe(false)
  })

  it('links back into the planner with the plan already filled in', () => {
    const href = planHref(SAMPLE)
    expect(href).toContain('adults=2')
    expect(href).toContain('children=2')
    /* Only the household. The planner is a board of cards now, with no
       housing question and no lifestyle tier, so carrying either would
       be claiming to hand over something it cannot receive. */
    expect(href).not.toMatch(/housingMonthly|lifestyle|step=/)
  })

  it('carries no place, because there is no place to carry', () => {
    /* A cookie written before cities were removed still parses to
       nothing, and nothing we write can put one back. */
    expect(planHref(SAMPLE)).not.toMatch(/cityId|suburbId/)
    expect(parseSituation('bulawayo-city|byo-hillside|2|2|balanced|450')).toBeNull()
  })

  it('counts people the way a person would say it', () => {
    expect(householdLine(1, 0)).toBe('1 adult')
    expect(householdLine(2, 0)).toBe('2 adults')
    expect(householdLine(2, 1)).toBe('2 adults · 1 child')
    expect(householdLine(2, 2)).toBe('2 adults · 2 children')
  })
})

function mover(over: Partial<Mover> = {}): Mover {
  return {
    itemId: 'mealie-meal', name: 'Mealie-meal', categoryId: 'food-staples',
    current: 1.1, previous: 1.0, changePct: 10, currency: 'USD', unit: 'kg',
    observedAt: '2026-09-18', series: [1.0, 1.1], retailer: 'OK', place: 'Harare',
    source: { name: 'ZimPriceCheck', kind: 'aggregator' },
    previousPeriod: '2026-08', currentObservations: 4, essential: true,
    ...over,
  }
}

describe('what a price movement costs a household', () => {
  it('multiplies the move by how much of it the household actually buys', () => {
    /* Mealie meal is 10 kg per adult-equivalent a month, and a family of
       four is 3.2 adult-equivalents — so 32 kg, and a 10c rise is $3.20. */
    const impact = basketImpact(mover(), 2, 2)
    expect(impact?.label).toBe('Mealie meal')
    expect(impact?.quantity).toBeCloseTo(32, 1)
    expect(impact?.monthlyDelta).toBeCloseTo(3.2, 2)
  })

  it('scales with the household rather than reporting one figure for everyone', () => {
    const family = basketImpact(mover(), 2, 2)!.monthlyDelta
    const alone = basketImpact(mover(), 1, 0)!.monthlyDelta
    expect(alone).toBeLessThan(family)
    expect(alone).toBeGreaterThan(0)
  })

  it('reports a fall as a saving, not as a smaller cost', () => {
    const impact = basketImpact(mover({ current: 0.9, previous: 1.0, changePct: -10 }), 2, 2)
    expect(impact!.monthlyDelta).toBeLessThan(0)
  })

  /* The three ways it must say nothing rather than something. */
  it('says nothing about an item that is not in the basket', () => {
    expect(basketImpact(mover({ itemId: 'gin-gordons', name: 'Gin' }), 2, 2)).toBeNull()
  })

  it('says nothing when the price is not in the unit the basket buys in', () => {
    // A price per packet cannot be multiplied by a quantity in kilograms.
    expect(basketImpact(mover({ unit: 'count' }), 2, 2)).toBeNull()
  })

  it('says nothing when the move is too small to round to a cent', () => {
    expect(basketImpact(mover({ current: 1.0001, previous: 1.0 }), 1, 0)).toBeNull()
  })
})

describe('the basket the planner was actually given', () => {
  /* The picker shows the three hundred items shoppableItems() returns;
     the planner's search covers everything we hold. Resolving the choice
     through the capped list deleted anything found by name — a reader
     who searched "matemba", ticked a US$2.10/kg price and pressed Next
     was told none of their items had a price. */
  it('prices an item that only the catalogue search can reach', async () => {
    const { searchGroceryItems, shoppableItems } = await import('../lib/db/queries')
    const { computeBudget } = await import('../lib/calc/budget')

    const hit = (await searchGroceryItems('matemba', 3))[0]
    if (!hit) return // no such item in this dataset; nothing to assert

    // The premise: it is priced, and it is NOT in the picker's list.
    expect(hit.median).toBeGreaterThan(0)
    const inPicker = (await shoppableItems()).some((i) => i.itemId === hit.id)
    // A dataset without the full shop catalogue has few enough products
    // that the picker's capped list reaches it too; the case this test is
    // about cannot arise there.
    if (inPicker) return

    const b = await computeBudget({
      adults: 2, children: 2, lifestyle: 'essential', foodItems: [hit.id],
    })
    const food = b.categories.find((c) => c.id === 'food')!
    expect(food.missing).toBe(false)
    expect(food.range.typical).toBeGreaterThan(0)
  })

  it('reports an id that does not exist rather than shrinking the basket', async () => {
    const { searchGroceryItems } = await import('../lib/db/queries')
    const { computeBudget } = await import('../lib/calc/budget')
    const hit = (await searchGroceryItems('matemba', 3))[0]
    if (!hit) return

    const b = await computeBudget({
      adults: 2, children: 2, lifestyle: 'essential',
      foodItems: [hit.id, 'zzz-not-a-real-item'],
    })
    const food = b.categories.find((c) => c.id === 'food')!
    expect(food.missing).toBe(false)
    expect(food.warnings.join(' ')).toMatch(/no longer exists/i)
  })

  it('tells a product it cannot price apart from one it has never heard of', async () => {
    /* Both used to read "could not be found in the catalogue", which
       told a reader that kapenta is unknown to us when we know it
       perfectly well and simply hold no current price. Only one of the
       two is a gap they can close by sending us a price, so only one of
       them should sound like an invitation. */
    const { computeBudget } = await import('../lib/calc/budget')
    const { itemNames } = await import('../lib/db/queries')

    const known = await itemNames(['kapenta'])
    if (!known.has('kapenta')) return

    const b = await computeBudget({
      adults: 2, children: 2, lifestyle: 'essential',
      foodItems: ['kapenta', 'zzz-not-a-real-item'],
    })
    const warnings = b.categories.find((c) => c.id === 'food')!.warnings.join(' ')

    expect(warnings).toMatch(/no current price for kapenta/i)
    expect(warnings).toMatch(/no longer exists/i)
    /* And the item we know is named, not counted. */
    expect(warnings).not.toMatch(/1 chosen item.{0,20}no current price/i)
  })
})

describe('a price series measures one thing', () => {
  /* Bucketing by period and currency alone let a per-litre price and a
     per-packet price share a monthly bucket and be medianed together, so
     the chart showed a price movement that was really a change in what
     was being measured. 38 of the 40 trendable items mix units or
     currency eras, so this was close to universal. */
  it('never mixes units or currencies within the plotted points', async () => {
    const { getSeries } = await import('../lib/calc/prices')
    const { trendCandidates } = await import('../lib/db/queries')

    const candidates = (await trendCandidates(4)).slice(0, 12)
    expect(candidates.length).toBeGreaterThan(0)

    for (const c of candidates) {
      const s = await getSeries(c.id)
      if (!s.points.length) continue
      expect(new Set(s.points.map((p) => p.currency)).size).toBe(1)
      expect(new Set(s.points.map((p) => p.unit)).size).toBe(1)
      // And the series says which measure it chose.
      expect(s.currency).toBe(s.points[0].currency)
      expect(s.unit).toBe(s.points[0].unit)
    }
  })

  it('reports the measures it left out rather than blending them in', async () => {
    const { getSeries } = await import('../lib/calc/prices')
    const { trendCandidates } = await import('../lib/db/queries')

    const candidates = (await trendCandidates(4)).slice(0, 25)
    const withOthers = []
    for (const c of candidates) {
      const s = await getSeries(c.id)
      if (s.otherBases.length) withOthers.push({ id: c.id, s })
    }
    // This dataset has items held in more than one measure; each must
    // declare the ones it is not plotting.
    expect(withOthers.length).toBeGreaterThan(0)
    for (const { s } of withOthers) {
      for (const o of s.otherBases) {
        expect(o.months).toBeGreaterThan(0)
        expect(`${o.currency}|${o.unit ?? ''}`).not.toBe(`${s.currency}|${s.unit ?? ''}`)
      }
    }
  })
})
