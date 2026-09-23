/**
 * The month, as it lives in a query string.
 *
 * The planner is a hub now: a total at the top and a card per part of a
 * month, each opening a panel that answers one thing and hands the
 * reader back. That shape rests entirely on this module — if a panel
 * and the hub can disagree about what was chosen, the total is wrong
 * and nothing on screen says so.
 *
 * Two rules are load-bearing and are tested hardest here. Absent and
 * empty are different answers. And a line counts only where the reader
 * supplied the thing behind it, because the budget engine will price a
 * whole household from presets whether asked to or not.
 */
import { describe, it, expect } from 'vitest'
import {
  readPlan, planParams, toProfile, transportMonthly, isSet, countedLines,
  WEEKS_PER_MONTH, DAYS_PER_MONTH, type SP,
} from '../lib/calc/plan-state'

const q = (s: string): SP => {
  const out: SP = {}
  for (const [k, v] of new URLSearchParams(s).entries()) {
    const seen = out[k]
    if (seen === undefined) out[k] = v
    else out[k] = Array.isArray(seen) ? [...seen, v] : [seen as string, v]
  }
  return out
}

const plan = (s = '') => readPlan(q(s))

describe('reading a month off the URL', () => {
  it('opens on one adult and nobody else, rather than a family', () => {
    const p = plan()
    expect(p.adults).toBe(1)
    expect(p.children).toBe(0)
  })

  it('clamps a household to something a household can be', () => {
    expect(plan('adults=0').adults).toBe(1)
    expect(plan('adults=99').adults).toBe(12)
    expect(plan('children=-4').children).toBe(0)
    expect(plan('adults=two').adults).toBe(1)
  })

  it('keeps "never asked" and "asked and cleared" apart', () => {
    /* Absent means use nothing of the reader's; empty means they took
       everything out, which is a statement and has to survive. */
    expect(plan().foodItems).toBeUndefined()
    expect(plan('foodItems=').foodItems).toEqual([])
    expect(plan('foodItems=rice,sugar').foodItems).toEqual(['rice', 'sugar'])

    expect(plan().appliances).toBeUndefined()
    expect(plan('on_none=0').appliances).toEqual([])
  })

  it('reads a shelf of checkboxes the same as a comma-joined link', () => {
    /* The picker submits one parameter per tick; a link built by
       planParams joins them. A reader who ticks fifteen things must not
       end up with a basket of one. */
    expect(plan('foodItems=rice&foodItems=sugar').foodItems).toEqual(['rice', 'sugar'])
    expect(plan('foodItems=rice,sugar&foodItems=rice').foodItems).toEqual(['rice', 'sugar'])
  })

  it('takes appliances from the picker\'s own parameters', () => {
    const p = plan('on_fridge=1&on_geyser=1&on_tv=0&h_fridge=24&h_geyser=4&w_geyser=20-6')
    expect(p.appliances).toEqual(['fridge', 'geyser'])
    expect(p.applianceHours).toEqual({ fridge: 24, geyser: 4 })
    expect(p.applianceWindows).toEqual({ geyser: '20-6' })
  })

  it('refuses hours and windows that are not hours or windows', () => {
    const p = plan('on_fridge=1&h_fridge=48&h_tv=-2&w_fridge=nonsense')
    expect(p.applianceHours).toEqual({})
    expect(p.applianceWindows).toEqual({})
  })

  it('takes only positive quantities, and only the reader\'s own', () => {
    const p = plan('foodItems=rice&q_rice=3&q_sugar=0&q_salt=-1')
    expect(p.quantities).toEqual({ rice: 3 })
  })
})

describe('what a month costs to travel', () => {
  it('turns a daily fare and the days into a month', () => {
    const p = plan('transportMode=fare&farePerDay=2&daysPerWeek=5')
    expect(transportMonthly(p, null)).toBeCloseTo(2 * 5 * WEEKS_PER_MONTH, 6)
  })

  it('counts weeks as 52/12, not as four', () => {
    // Four weeks a month loses three days a year of somebody's fares.
    const p = plan('transportMode=fare&farePerDay=1&daysPerWeek=7')
    expect(transportMonthly(p, null)).toBeGreaterThan(28)
  })

  it('prices litres at the pump price held, and at nothing else', () => {
    const p = plan('transportMode=fuel&litresPerDay=5')
    expect(transportMonthly(p, 2)).toBeCloseTo(5 * DAYS_PER_MONTH * 2, 6)
    // No price held is a missing line, never a free tank.
    expect(transportMonthly(p, null)).toBeNull()
  })

  it('says nothing where the reader has said nothing', () => {
    expect(transportMonthly(plan(), 2)).toBeNull()
    expect(transportMonthly(plan('transportMode=fare&farePerDay=2'), 2)).toBeNull()
  })
})

describe('which lines the hub may count', () => {
  it('counts nothing at all before anything is answered', () => {
    expect([...countedLines(plan())]).toEqual([])
  })

  it('does not hand somebody a phone bundle for entering a wifi bill', () => {
    /* The engine buys every adult the closest Econet bundle when no
       phone is described. On a completed interview that is a
       reasonable default; on a board of five cards it is a charge
       nobody agreed to. */
    const counted = countedLines(plan('internetMonthly=45'))
    expect([...counted]).toEqual(['internet'])
  })

  it('counts a section only once its own answer is there', () => {
    expect([...countedLines(plan('foodItems=rice'))]).toEqual(['food'])
    expect([...countedLines(plan('on_fridge=1'))]).toEqual(['electricity'])
    expect([...countedLines(plan('on_none=0'))]).toEqual([])
    expect([...countedLines(plan('transportMode=fare&farePerDay=1&daysPerWeek=5'))]).toEqual(['transport'])
    expect([...countedLines(plan('bundleItemId=econet-10gb'))]).toEqual(['mobile'])
    expect([...countedLines(plan('mobileMonthly=12'))]).toEqual(['mobile'])
  })

  it('treats a half-answered transport question as unanswered', () => {
    expect(isSet(plan('transportMode=fuel'), 'transport')).toBe(false)
    expect(isSet(plan('transportMode=fuel&litresPerDay=3'), 'transport')).toBe(true)
  })

  it('always counts the household as answered, because it has a default', () => {
    expect(isSet(plan(), 'household')).toBe(true)
  })
})

describe('handing the month on', () => {
  it('survives a round trip through the query string', () => {
    const source = 'adults=2&children=3&foodItems=rice,sugar&q_rice=4&basketId=family'
      + '&on_fridge=1&on_geyser=1&h_fridge=24&h_geyser=4&w_geyser=20-6'
      + '&transportMode=fuel&litresPerDay=5&fuelType=diesel'
      + '&network=econet&bundleItemId=econet-10gb&phoneCount=3&internetMonthly=45'

    const once = plan(source)
    const twice = readPlan(q(planParams(once).toString()))
    expect(twice).toEqual(once)
  })

  it('drops the hours of appliances that are switched off', () => {
    /* The picker submits a hidden hours field for all thirteen whether
       ticked or not. Carrying those through every link on the board
       turns a shareable URL into six hundred characters of noise. */
    const out = planParams(plan('on_fridge=1&h_fridge=24&h_geyser=4&h_tv=3'))
    expect(out.get('h_fridge')).toBe('24')
    expect(out.get('h_geyser')).toBeNull()
    expect(out.get('h_tv')).toBeNull()
  })

  it('drops a quantity for something no longer in the basket', () => {
    const p = plan('foodItems=rice,sugar&q_rice=4&q_sugar=2')
    const dropped = planParams({ ...p, foodItems: ['rice'] })
    expect(dropped.get('q_rice')).toBe('4')
    expect(dropped.get('q_sugar')).toBeNull()
  })

  it('can still say "I run nothing" after a round trip', () => {
    const emptied = plan('on_none=0')
    expect(readPlan(q(planParams(emptied).toString())).appliances).toEqual([])
  })
})

describe('the profile handed to the engine', () => {
  it('leaves out everything the reader did not say', () => {
    const p = toProfile(plan('adults=2'), 2)
    expect(p.foodItems).toBeUndefined()
    expect(p.appliances).toBeUndefined()
    expect(p.transportMonthly).toBeUndefined()
    expect(p.phones).toBeUndefined()
    expect(p.internetMonthly).toBeUndefined()
  })

  it('buys one bundle per phone, not one per household', () => {
    const p = toProfile(plan('adults=2&network=econet&bundleItemId=econet-10gb&phoneCount=3'), null)
    expect(p.phones).toHaveLength(3)
    expect(p.phones?.every((x) => x.bundleItemId === 'econet-10gb')).toBe(true)
  })

  it('does not buy a bundle from a network alone', () => {
    expect(toProfile(plan('network=econet'), null).phones).toBeUndefined()
  })

  it('carries the reader\'s own quantities through to the basket', () => {
    const p = toProfile(plan('foodItems=rice&q_rice=4'), null)
    expect(p.foodQuantities).toEqual({ rice: 4 })
  })
})

describe('a month arriving from somewhere else', () => {
  it('takes the fuel calculator\'s figure as the transport line', () => {
    /* "Use this as my transport budget" produces a month from a
       distance and a consumption figure. Recomputing it here from a
       distance band that does not match the car would throw away the
       better answer. */
    const p = plan('transportMode=given&transportMonthly=86.40')
    expect(transportMonthly(p, null)).toBe(86.4)
    expect(isSet(p, 'transport')).toBe(true)
    expect(toProfile(p, null).transportMonthly).toBe(86.4)
  })

  it('treats a zero or missing total as no answer at all', () => {
    expect(transportMonthly(plan('transportMode=given'), null)).toBeNull()
    expect(transportMonthly(plan('transportMode=given&transportMonthly=0'), null)).toBeNull()
    expect(isSet(plan('transportMode=given&transportMonthly=0'), 'transport')).toBe(false)
  })

  it('takes a basket built on the shelf, quantities and all', () => {
    /* /products hands the planner a basket in the parameters it already
       uses, so the two cannot drift apart. */
    const p = plan('adults=2&children=1&foodItems=covo,rice&q_covo=3')
    expect(p.foodItems).toEqual(['covo', 'rice'])
    expect(p.quantities).toEqual({ covo: 3 })
    expect([...countedLines(p)]).toEqual(['food'])
  })

  it('ignores the wizard\'s old parameters rather than misreading them', () => {
    const p = plan('step=result&lifestyle=premium&household=2:2&cityId=harare-city')
    expect(p.adults).toBe(1)
    expect(p.children).toBe(0)
    expect(planParams(p).toString()).not.toMatch(/step|lifestyle|household|cityId/)
  })
})
