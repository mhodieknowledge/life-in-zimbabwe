/**
 * The grounding validator.
 *
 * This is the promise the whole platform rests on: no figure reaches a
 * reader unless a tool produced it. It fails in two directions, and both
 * are serious. Letting an invented number through is the obvious one.
 * Rejecting a correct answer is the quieter one — it drops a good answer
 * on the floor and shows the reader a fallback instead, which looks
 * exactly like having no data at all.
 */
import { describe, it, expect } from 'vitest'
import { checkGrounding } from '../lib/ai/grounding'

describe('grounding: an invented figure never passes', () => {
  it('rejects a price no tool returned', () => {
    const r = checkGrounding('A loaf costs about US$2.40.', [1.5, 0.82, 4.8])
    expect(r.grounded).toBe(false)
    expect(r.unmatched).toContain(2.4)
  })

  it('rejects an invented figure sitting beside a real one', () => {
    const r = checkGrounding('Bread is US$1.50 and milk is US$9.99.', [1.5])
    expect(r.grounded).toBe(false)
    expect(r.unmatched).toContain(9.99)
  })

  it('accepts a figure a tool did return', () => {
    expect(checkGrounding('A loaf costs US$1.50.', [1.5]).grounded).toBe(true)
  })
})

describe('grounding: a dated answer is not punished for the date', () => {
  /* The system prompt requires every figure to carry the date it came
     from — in Zimbabwe a price without a date is close to meaningless. So
     the model writes the date out in words, and the day of the month must
     not read as a claim. */
  it('reads a day-first date as a date', () => {
    const r = checkGrounding('As of 20 September 2026, bread costs US$1.50.', [1.5])
    expect(r.grounded).toBe(true)
  })

  it('reads a month-first date as a date', () => {
    expect(checkGrounding('On September 20, 2026 bread cost US$1.50.', [1.5]).grounded).toBe(true)
  })

  it('reads an abbreviated month as a date', () => {
    expect(checkGrounding('As of 18 Sept. 2026, the rate was 26.6478.', [26.6478]).grounded).toBe(true)
    expect(checkGrounding('As of Sep 3 2026, the rate was 26.6478.', [26.6478]).grounded).toBe(true)
  })

  it('reads an ordinal day as a date', () => {
    expect(checkGrounding('Figures are from 20th September 2026.', []).grounded).toBe(true)
  })

  it('reads a month and year alone as a date', () => {
    expect(checkGrounding('Collected in September 2026.', []).grounded).toBe(true)
  })

  it('still reads an ISO date as a date', () => {
    expect(checkGrounding('As of 2026-09-20, bread costs US$1.50.', [1.5]).grounded).toBe(true)
  })

  it('does not let a date swallow the figure beside it', () => {
    /* The stripping must remove the date and nothing else — an invented
       price standing next to a real date is still invented. */
    const r = checkGrounding('On 20 September 2026 a loaf cost US$7.77.', [1.5])
    expect(r.grounded).toBe(false)
    expect(r.unmatched).toContain(7.77)
  })
})

describe('grounding: ranges and restatements', () => {
  it('accepts a range written with a dash', () => {
    expect(checkGrounding('Rent runs US$171–449 a month.', [171, 449]).grounded).toBe(true)
  })

  it('accepts a rounded restatement of a tool value', () => {
    expect(checkGrounding('About US$27 per USD.', [26.6478]).grounded).toBe(true)
  })

  it('ignores numbers inside a URL', () => {
    expect(checkGrounding('See https://example.com/rates/2026/09/20 for more.', []).grounded).toBe(true)
  })
})
