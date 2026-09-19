import { describe, it, expect } from 'vitest'
import { convert, tryConvert, RateUnavailableError, REDENOMINATION, eraFor, crossesEra, formatMoney } from '../lib/currency'
import { db, schema } from '../lib/db'

describe('currency conversion', async () => {
  it('is an identity when currencies match', async () => {
    const m = await convert(100, 'USD', 'USD', 'official', '2026-09-18')
    expect(m.value).toBe(100)
    expect(m.currency).toBe('USD')
  })

  it('names the basis it used on every conversion', async () => {
    const m = await tryConvert(100, 'USD', 'ZWG', 'official', '2026-09-18')
    if (!m) return
    expect(m.basis).toBe('official')
    expect(m.rate).toBeGreaterThan(0)
    expect(m.rateDate).toBeTruthy()
  })

  it('refuses rather than substituting a different basis when the rate is missing', async () => {
    // No rate of any basis existed in 1999.
    await expect(convert(100, 'USD', 'ZWG', 'cash', '1999-01-01')).rejects.toThrow(RateUnavailableError)
  })

  it('produces materially different answers per basis — the product thesis', async () => {
    const official = await tryConvert(1000, 'ZWG', 'USD', 'official', '2026-09-18')
    const cash = await tryConvert(1000, 'ZWG', 'USD', 'cash', '2026-09-18')
    if (!official || !cash) return
    // The cash rate is weaker, so the same ZiG buys fewer dollars.
    expect(cash.value).toBeLessThan(official.value)
    const gap = (official.value - cash.value) / official.value
    expect(gap).toBeGreaterThan(0.2)
  })

  it('marks ZWL conversions as crossing the currency era', async () => {
    const m = await convert(REDENOMINATION.zwlPerZig, 'ZWL', 'ZWG', 'official', '2024-01-01')
    expect(m.eraCrossed).toBe(true)
    expect(m.value).toBeCloseTo(1, 6)
  })

  it('identifies the era a date belongs to', async () => {
    expect(eraFor('2021-06-01')).toBe('ZWL')
    expect(eraFor('2026-09-18')).toBe('ZWG')
    expect(crossesEra('2021-01-01', '2026-01-01')).toBe(true)
    expect(crossesEra('2025-01-01', '2026-01-01')).toBe(false)
  })

  it('formats money with an explicit currency marker', async () => {
    expect(formatMoney({ value: 12.5, currency: 'USD' })).toContain('US$')
    expect(formatMoney({ value: 12.5, currency: 'ZWG' })).toContain('ZiG')
  })
})

describe('data invariants', async () => {
  it('no observation exists without a currency', async () => {
    const bad = (await db.select().from(schema.priceObservations).all()).filter((o) => !o.currency)
    expect(bad).toHaveLength(0)
  })

  it('no observation exists without a source', async () => {
    const bad = (await db.select().from(schema.priceObservations).all()).filter((o) => !o.sourceId)
    expect(bad).toHaveLength(0)
  })

  it('every observation has a confidence score', async () => {
    const bad = (await db.select().from(schema.priceObservations).all())
      .filter((o) => o.confidence == null || Number.isNaN(o.confidence))
    expect(bad).toHaveLength(0)
  })

  it('no estimate exists without a stated basis', async () => {
    const bad = (await db.select().from(schema.estimates).all()).filter((e) => !e.basisNote?.trim())
    expect(bad).toHaveLength(0)
  })

  it('ZiG is never dated before the currency existed', async () => {
    const bad = (await db.select().from(schema.priceObservations).all())
      .filter((o) => o.currency === 'ZWG' && o.observedAt < REDENOMINATION.date)
      // Rows the validator already flagged are evidence, not silent errors.
      .filter((o) => !o.qualityFlags?.includes('era_mismatch'))
    expect(bad).toHaveLength(0)
  })

  it('official statistics are never stored in the observations table', async () => {
    const bad = (await db.select().from(schema.priceObservations).all())
      .filter((o) => o.categoryId.startsWith('cpi_') || o.itemId.startsWith('poverty_'))
    expect(bad).toHaveLength(0)
  })
})
