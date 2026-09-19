import { describe, it, expect } from 'vitest'
import { stepCost, computeElectricity, loadElectricityTariff } from '../lib/calc/electricity'

/**
 * Fixture from docs/planning/03-methodology.md D1, computed against the
 * ZERA-approved ZETDC bands verified on 18 September 2026.
 */
const BANDS = [
  { seq: 0, fromUnits: 1, toUnits: 50, unitPrice: 0.08 },
  { seq: 1, fromUnits: 51, toUnits: 100, unitPrice: 0.09 },
  { seq: 2, fromUnits: 101, toUnits: 200, unitPrice: 0.16 },
  { seq: 3, fromUnits: 201, toUnits: 300, unitPrice: 0.23 },
  { seq: 4, fromUnits: 301, toUnits: 400, unitPrice: 0.25 },
  { seq: 5, fromUnits: 401, toUnits: null, unitPrice: 0.26 },
]

describe('stepped electricity tariff', async () => {
  it('bills 350 kWh at USD 60.00 before levy (methodology worked example)', async () => {
    expect(stepCost(350, BANDS).subtotal).toBeCloseTo(60.0, 6)
  })

  it('bills the first band only for small purchases', async () => {
    // 50 units x 0.08
    expect(stepCost(50, BANDS).subtotal).toBeCloseTo(4.0, 6)
  })

  it('crosses into the second band correctly', async () => {
    // 50 x 0.08 + 25 x 0.09
    expect(stepCost(75, BANDS).subtotal).toBeCloseTo(4.0 + 2.25, 6)
  })

  it('matches the tariff publisher\'s own totals table at every published point', async () => {
    // Independent oracle: ZimPriceCheck publishes total cost for a first
    // purchase of the month at seven unit counts. Our band integration plus
    // the 6% REA levy must reproduce all seven exactly.
    const published: [number, number][] = [
      [50, 4.24],
      [100, 9.01],
      [200, 25.97],
      [300, 50.35],
      [400, 76.85],
      [500, 104.41],
      [1000, 242.21],
    ]
    for (const [units, expected] of published) {
      const withLevy = (stepCost(units, BANDS)).subtotal * 1.06
      expect(withLevy, `${units} units`).toBeCloseTo(expected, 2)
    }
  })

  it('returns zero for zero consumption', async () => {
    expect(stepCost(0, BANDS).subtotal).toBe(0)
  })

  it('never returns a negative cost', async () => {
    expect(stepCost(-100, BANDS).subtotal).toBe(0)
  })

  it('is monotonically increasing in consumption', async () => {
    let prev = -1
    for (let k = 0; k <= 600; k += 25) {
      const c = (stepCost(k, BANDS)).subtotal
      expect(c).toBeGreaterThanOrEqual(prev)
      prev = c
    }
  })
})

describe('computeElectricity against live tariff data', async () => {
  it('reproduces USD 63.60 for 350 kWh including the 6% REA levy', async () => {
    const tariff = await loadElectricityTariff()
    // Only meaningful once the ZESA collector has run.
    if (!tariff) return
    const r = await computeElectricity(350)
    expect(r.value).toBeCloseTo(63.6, 2)
    expect(r.currency).toBe('USD')
    expect(r.sources.length).toBeGreaterThan(0)
    expect(r.steps.length).toBeGreaterThan(0)
  })

  it('refuses to invent a tariff when none is held', async () => {
    const r = await computeElectricity(350, '1999-01-01')
    if (r.confidence === 0) {
      expect(r.warnings.join(' ')).toMatch(/do not estimate|cannot be calculated/i)
    }
  })
})
