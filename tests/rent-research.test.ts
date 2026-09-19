/**
 * Parsing what a search-grounded model returns.
 *
 * This is the boundary between a model's prose and the database, so it is
 * where a bad figure would get in. Everything here is about refusing.
 */
import { describe, it, expect } from 'vitest'
import { parseResearch } from '../lib/ingest/collectors/rent-research'

const ok = '{"monthly_low_usd": 350, "monthly_high_usd": 600, "monthly_typical_usd": 450, "listings_found": 7, "note": "Seven agent listings."}'

describe('parsing researched rent', () => {
  it('reads a clean JSON reply', () => {
    const r = parseResearch(ok)
    expect(r).toMatchObject({ low: 350, high: 600, typical: 450, listings: 7 })
  })

  it('reads it out of a code fence', () => {
    expect(parseResearch('Here is what I found:\n```json\n' + ok + '\n```')?.low).toBe(350)
  })

  it('reads it out of surrounding prose', () => {
    expect(parseResearch(`I searched several sites. ${ok} Hope that helps.`)?.high).toBe(600)
  })

  it('refuses a reply that found nothing', () => {
    expect(parseResearch('{"listings_found": 0}')).toBeNull()
  })

  it('refuses a reply with no listings behind it', () => {
    // Without listings the model is recalling, not reading.
    expect(parseResearch('{"monthly_low_usd": 300, "monthly_high_usd": 500, "listings_found": 0}')).toBeNull()
  })

  it('refuses a sale price that wandered in', () => {
    expect(parseResearch('{"monthly_low_usd": 45000, "monthly_high_usd": 90000, "listings_found": 3}')).toBeNull()
  })

  it('refuses a nightly rate that wandered in', () => {
    expect(parseResearch('{"monthly_low_usd": 8, "monthly_high_usd": 15, "listings_found": 4}')).toBeNull()
  })

  it('refuses a range that runs backwards', () => {
    expect(parseResearch('{"monthly_low_usd": 800, "monthly_high_usd": 200, "listings_found": 5}')).toBeNull()
  })

  it('refuses prose with no JSON at all', () => {
    expect(parseResearch('Rent in Kumalo is usually around five hundred dollars a month.')).toBeNull()
  })

  it('refuses malformed JSON rather than guessing at it', () => {
    expect(parseResearch('{"monthly_low_usd": 350, "monthly_high_usd":')).toBeNull()
  })

  it('drops a typical outside its own range instead of trusting it', () => {
    const r = parseResearch('{"monthly_low_usd": 300, "monthly_high_usd": 500, "monthly_typical_usd": 1200, "listings_found": 6}')
    expect(r?.typical).toBeNull()
    expect(r?.low).toBe(300)
  })

  it('caps an implausible listing count', () => {
    const r = parseResearch('{"monthly_low_usd": 300, "monthly_high_usd": 500, "listings_found": 99999}')
    expect(r?.listings).toBe(200)
  })

  it('truncates a long note rather than storing an essay', () => {
    const r = parseResearch(`{"monthly_low_usd": 300, "monthly_high_usd": 500, "listings_found": 3, "note": "${'x'.repeat(900)}"}`)
    expect(r!.note.length).toBeLessThanOrEqual(300)
  })
})
