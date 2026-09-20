/**
 * The appliance model.
 *
 * Two things here have already been wrong in production, so both are
 * pinned: the household multiplier must not touch hours a person stated
 * themselves, and a window that crosses midnight must not come out
 * negative.
 */
import { describe, it, expect } from 'vitest'
import { applianceKwh, windowHours, fmtClock, describeUsage } from '../lib/calc/appliances'

describe('household size scales a guess, never an answer', () => {
  /* The regression: someone set their geyser to two hours, we multiplied
     it by the square root of the household and billed them for four,
     while the page went on showing the two hours they had chosen. */
  it('leaves stated hours alone however many people there are', () => {
    const stated = { geyser: 2 } as const
    const one = applianceKwh(['geyser'], 1, 0, stated)
    const six = applianceKwh(['geyser'], 6, 0, stated)
    expect(six.kwhPerMonth).toBeCloseTo(one.kwhPerMonth, 5)
  })

  it('still scales a default nobody has corrected', () => {
    const one = applianceKwh(['geyser'], 1, 0)
    const six = applianceKwh(['geyser'], 6, 0)
    expect(six.kwhPerMonth).toBeGreaterThan(one.kwhPerMonth)
  })

  it('scales a default while leaving a stated sibling alone', () => {
    /* Mixed case: the stove was answered, the kettle was not. */
    const a = applianceKwh(['stove', 'kettle'], 4, 0, { stove: 1.5 })
    const stove = a.breakdown.find((b) => b.id === 'stove')!
    const oneStove = applianceKwh(['stove'], 1, 0, { stove: 1.5 }).kwhPerMonth
    expect(stove.kwhPerMonth).toBeCloseTo(oneStove, 5)
  })

  it('never scales an appliance that does not scale with people', () => {
    const one = applianceKwh(['fridge'], 1, 0)
    const six = applianceKwh(['fridge'], 6, 0)
    expect(six.kwhPerMonth).toBeCloseTo(one.kwhPerMonth, 5)
  })
})

describe('a window that crosses midnight', () => {
  it('reads 8pm to 6am as ten hours', () => {
    expect(windowHours({ from: 20, to: 6 })).toBe(10)
  })

  it('reads a same-day window plainly', () => {
    expect(windowHours({ from: 18, to: 22 })).toBe(4)
  })

  it('treats from equal to to as the whole day', () => {
    expect(windowHours({ from: 0, to: 0 })).toBe(24)
    expect(windowHours({ from: 7, to: 7 })).toBe(24)
  })

  it('never returns a negative span', () => {
    for (let from = 0; from < 24; from++) {
      for (let to = 0; to < 24; to++) {
        const h = windowHours({ from, to })
        expect(h).toBeGreaterThan(0)
        expect(h).toBeLessThanOrEqual(24)
      }
    }
  })
})

describe('saying the time the way a person says it', () => {
  it('names the two that have names', () => {
    expect(fmtClock(0)).toBe('midnight')
    expect(fmtClock(12)).toBe('midday')
  })

  it('reads morning and evening', () => {
    expect(fmtClock(6)).toBe('6am')
    expect(fmtClock(20)).toBe('8pm')
  })

  it('describes a clock appliance by its window', () => {
    expect(describeUsage('clock', 10, { from: 20, to: 6 })).toBe('8pm – 6am')
    expect(describeUsage('clock', 24, { from: 0, to: 0 })).toBe('always on')
  })

  it('keeps the tile text short enough not to truncate', () => {
    /* Half a phone wide, sharing its line with the Adjust button. */
    for (const s of [
      describeUsage('clock', 10, { from: 20, to: 6 }),
      describeUsage('spells', 0.5),
      describeUsage('spells', 1.5),
      describeUsage('clock', 24, { from: 0, to: 0 }),
    ]) expect(s.length).toBeLessThanOrEqual(12)
  })

  it('describes a burst appliance by its total', () => {
    expect(describeUsage('spells', 0.25)).toBe('15 min')
    expect(describeUsage('spells', 2)).toBe('2 h')
  })
})
