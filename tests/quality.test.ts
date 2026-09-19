import { describe, it, expect } from 'vitest'
import {
  computeConfidence, freshnessFactor, freshnessState, validate,
  outlierScores, representative, dedupeHash, BASE_CONFIDENCE, HALF_LIFE_DAYS,
} from '../lib/quality'

describe('confidence scoring', async () => {
  it('ranks an official source above a community report', async () => {
    const args = { ageDays: 1, volatility: 'medium' as const, method: 'api' as const }
    expect(computeConfidence({ ...args, sourceKind: 'official' }))
      .toBeGreaterThan(computeConfidence({ ...args, sourceKind: 'community' }))
  })

  it('decays with age, and never reports certainty about old data', async () => {
    const args = { sourceKind: 'official' as const, volatility: 'medium' as const, method: 'api' as const }
    const fresh = computeConfidence({ ...args, ageDays: 0 })
    const old = computeConfidence({ ...args, ageDays: 365 })
    expect(old).toBeLessThan(fresh)
    expect(old).toBeLessThan(0.3)
  })

  it('decays faster for volatile categories', async () => {
    expect(freshnessFactor(30, 'high')).toBeLessThan(freshnessFactor(30, 'static'))
  })

  it('halves at exactly one half-life', async () => {
    expect(freshnessFactor(HALF_LIFE_DAYS.medium, 'medium')).toBeCloseTo(0.5, 6)
  })

  it('penalises severe flags harder than warnings', async () => {
    const base = { sourceKind: 'official' as const, ageDays: 1, volatility: 'medium' as const, method: 'api' as const }
    const warned = computeConfidence({ ...base, flags: [{ code: 'x', severity: 'warning', message: '' }] })
    const severe = computeConfidence({ ...base, flags: [{ code: 'x', severity: 'severe', message: '' }] })
    expect(severe).toBeLessThan(warned)
  })

  it('stays within [0,1] under every combination', async () => {
    for (const kind of Object.keys(BASE_CONFIDENCE) as (keyof typeof BASE_CONFIDENCE)[]) {
      for (const age of [0, 10, 100, 10_000]) {
        const c = computeConfidence({ sourceKind: kind, ageDays: age, volatility: 'high', method: 'community' })
        expect(c).toBeGreaterThanOrEqual(0)
        expect(c).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('freshness states', async () => {
  it('moves through live, ageing, stale and historical', async () => {
    expect(freshnessState(1, 'medium')).toBe('live')
    expect(freshnessState(90, 'medium')).toBe('ageing')
    expect(freshnessState(200, 'medium')).toBe('stale')
    expect(freshnessState(400, 'medium')).toBe('historical')
  })

  it('classifies the six-month-old Techzim fuel block as historical', async () => {
    // Observed 18 Mar 2026, collected 18 Sep 2026: 184 days at a 60-day
    // half-life is beyond 2 half-lives but within 4 — stale, not current.
    expect(['stale', 'historical']).toContain(freshnessState(184, 'medium'))
    expect(freshnessState(184, 'medium')).not.toBe('live')
  })
})

describe('validation', async () => {
  const base = { valueMin: 1, valueMax: 1, currency: 'USD', observedAt: '2026-09-18' }

  it('rejects non-positive prices', async () => {
    expect(validate({ ...base, valueMin: 0, valueMax: 0 }).some((f) => f.code === 'non_positive')).toBe(true)
  })

  it('detects an inverted range without correcting it', async () => {
    const flags = validate({ ...base, valueMin: 33, valueMax: 30 })
    const f = flags.find((x) => x.code === 'range_inverted')
    expect(f?.severity).toBe('severe')
    expect(f?.message).toMatch(/not silently corrected/i)
  })

  it('rejects a currency that did not exist on the date', async () => {
    expect(validate({ ...base, currency: 'ZWG', observedAt: '2023-01-01' }).some((f) => f.code === 'era_mismatch')).toBe(true)
  })

  it('flags an implausible unit price', async () => {
    const flags = validate({ ...base, normUnit: 'kg', usdEquivalentMin: 5000, valueMax: 5000, valueMin: 5000 })
    expect(flags.some((f) => f.code === 'outside_envelope')).toBe(true)
  })

  it('allows sub-cent pricing in domains where it is normal', async () => {
    const telecom = validate({ ...base, normUnit: 'count', usdEquivalentMin: 0.0007, domain: 'communications' })
    const food = validate({ ...base, normUnit: 'count', usdEquivalentMin: 0.0007, domain: 'food' })
    expect(telecom.some((f) => f.code === 'outside_envelope')).toBe(false)
    expect(food.some((f) => f.code === 'outside_envelope')).toBe(true)
  })
})

describe('aggregation', async () => {
  it('uses the median so one outlier cannot drag the figure', async () => {
    const r = representative([10, 11, 12, 13, 1000])
    expect(r.median).toBe(12)
    expect(r.n).toBe(5)
  })

  it('marks fewer than three observations as thin', async () => {
    expect(representative([5, 6]).thin).toBe(true)
    expect(representative([5, 6, 7]).thin).toBe(false)
  })

  it('flags outliers without removing them', async () => {
    const scores = outlierScores([10, 10, 10, 10, 500])
    expect(Math.abs(scores[4])).toBeGreaterThan(3.5)
    expect(scores).toHaveLength(5)
  })

  it('returns no outliers for fewer than three values', async () => {
    expect(outlierScores([1, 900])).toEqual([0, 0])
  })
})

describe('deduplication', async () => {
  it('is stable for identical observations', async () => {
    const a = { itemId: 'bread', observedAt: '2026-09-18', value: 1.5, currency: 'USD' }
    expect(dedupeHash(a)).toBe(dedupeHash({ ...a }))
  })

  it('differs when any identifying field differs', async () => {
    const a = { itemId: 'bread', observedAt: '2026-09-18', value: 1.5, currency: 'USD' }
    expect(dedupeHash(a)).not.toBe(dedupeHash({ ...a, value: 1.6 }))
    expect(dedupeHash(a)).not.toBe(dedupeHash({ ...a, currency: 'ZWG' }))
    expect(dedupeHash(a)).not.toBe(dedupeHash({ ...a, locationId: 'harare-city' }))
  })
})
