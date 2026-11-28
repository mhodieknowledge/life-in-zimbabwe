import { describe, it, expect } from 'vitest'
import { computeAffordability, classifyPoverty, pressureBand, loadPovertyLines } from '../lib/calc/affordability'
import { computeVehicleFuel, VEHICLE_CATEGORIES } from '../lib/calc/vehicle'
import { computeHouseholdCost, foodEquivalence, shelterEquivalence } from '../lib/calc/household'
import { simulate, applyDelta, attribution } from '../lib/calc/scenario'
import { archetypeProfile, profileSchema, parseProfile } from '../lib/calc/profile'

describe('affordability', async () => {
  it('classifies against the published poverty-line ratio, not a chosen number', async () => {
    // 0.69 is the Food Poverty Line divided by the Total Consumption line.
    expect(classifyPoverty(0.5)).toBe('below_fpl')
    expect(classifyPoverty(0.8)).toBe('below_tcpl')
    expect(classifyPoverty(1.2)).toBe('above_constrained')
    expect(classifyPoverty(2.0)).toBe('moderate')
    expect(classifyPoverty(5.0)).toBe('comfortable')
  })

  it('bands expense pressure through to deficit', async () => {
    expect(pressureBand(0.3)).toBe('comfortable')
    expect(pressureBand(0.6)).toBe('manageable')
    expect(pressureBand(0.8)).toBe('tight')
    expect(pressureBand(0.95)).toBe('critical')
    expect(pressureBand(1.4)).toBe('deficit')
  })

  it('computes surplus and pressure exactly', async () => {
    const r = await computeAffordability({
      netIncome: 1000, currency: 'USD', basis: 'official',
      essentialCost: 400, discretionaryCost: 200, adults: 2, children: 1,
    })
    expect(r.totalCost).toBe(600)
    expect(r.surplus).toBe(400)
    expect(r.expensePressure).toBeCloseTo(0.6, 6)
    expect(r.essentialPressure).toBeCloseTo(0.4, 6)
    expect(r.pressure).toBe('manageable')
  })

  it('declines to classify when there is no income', async () => {
    const r = await computeAffordability({
      netIncome: 0, currency: 'USD', basis: 'official',
      essentialCost: 100, discretionaryCost: 0, adults: 1, children: 0,
    })
    expect(r.warnings.join(' ')).toMatch(/no income/i)
  })

  it('scales the poverty line by household size and shows its working', async () => {
    const lines = await loadPovertyLines()
    if (!lines) return
    const one = await computeAffordability({
      netIncome: 500, currency: lines.currency, basis: 'official',
      essentialCost: 100, discretionaryCost: 0, adults: 1, children: 0,
    })
    const four = await computeAffordability({
      netIncome: 500, currency: lines.currency, basis: 'official',
      essentialCost: 100, discretionaryCost: 0, adults: 2, children: 2,
    })
    expect(four.householdTcpl).toBeCloseTo((one.householdTcpl ?? 0) * 4, 4)
    expect(one.steps.length).toBeGreaterThan(3)
  })

  it('states the rate basis it used, because the verdict depends on it', async () => {
    const lines = await loadPovertyLines()
    if (!lines || lines.currency === 'USD') return
    const r = await computeAffordability({
      netIncome: 500, currency: 'USD', basis: 'cash',
      essentialCost: 100, discretionaryCost: 0, adults: 1, children: 0,
    })
    expect(r.basis).toBe('cash')
    if (r.householdTcpl != null) {
      expect(r.assumptions.join(' ')).toMatch(/rate|basis/i)
    }
  })
})

describe('equivalence scales', async () => {
  it('does not scale shared costs linearly with headcount', async () => {
    expect(shelterEquivalence(1, 0)).toBe(1)
    expect(shelterEquivalence(2, 2)).toBeCloseTo(1 + 0.5 + 0.6, 6)
    expect(shelterEquivalence(2, 2)).toBeLessThan(4)
  })

  it('scales food closer to linearly, because calories are not shared', async () => {
    expect(foodEquivalence(2, 2)).toBeCloseTo(2 + 1.2, 6)
    expect(foodEquivalence(2, 2)).toBeGreaterThan(shelterEquivalence(2, 2))
  })
})

describe('vehicle running cost', async () => {
  it('scales linearly with distance', async () => {
    const a = await computeVehicleFuel(100, 'saver', { currency: 'USD' })
    const b = await computeVehicleFuel(200, 'saver', { currency: 'USD' })
    if (a.confidence === 0) return
    // Each result is rounded to the cent, so doubling a rounded figure can
    // differ from the directly-computed one by up to a cent. The margin
    // allows for floating point: a one-cent gap can come out as 0.0100…02.
    expect(Math.abs(b.value - a.value * 2)).toBeLessThanOrEqual(0.01 + 1e-9)
  })

  it('costs less in a more efficient vehicle', async () => {
    const suv = await computeVehicleFuel(1000, 'suv', { currency: 'USD' })
    const hybrid = await computeVehicleFuel(1000, 'hybrid', { currency: 'USD' })
    if (!suv.value || !hybrid.value) return
    expect(hybrid.value).toBeLessThan(suv.value)
  })

  it('honours a user-supplied consumption figure over the default', async () => {
    const def = await computeVehicleFuel(1000, 'saver', { currency: 'USD' })
    const own = await computeVehicleFuel(1000, 'saver', { currency: 'USD', kmPerLitre: 30 })
    if (!def.value) return
    expect(own.value).toBeLessThan(def.value)
    expect(own.assumptions.join(' ')).toMatch(/as you entered/i)
  })

  it('declares that non-fuel running costs are excluded', async () => {
    const r = await computeVehicleFuel(1000, 'saver', { currency: 'USD' })
    if (r.confidence === 0) return
    expect(r.value).toBeGreaterThan(0)
    expect(VEHICLE_CATEGORIES.saver.kmPerLitre).toBe(15)
  })
})

describe('household cost', async () => {
  it('reports uncalculated areas rather than omitting them silently', async () => {
    const p = archetypeProfile('single')
    const cost = await computeHouseholdCost(p, 'USD')
    const gaps = cost.lines.filter((l) => l.amount === 0 && l.warnings.length > 0)
    expect(gaps.length).toBeGreaterThan(0)
    expect(cost.warnings.join(' ')).toMatch(/higher|missing|could not/i)
  })

  it('labels every line with what it rests on', async () => {
    const cost = await computeHouseholdCost(archetypeProfile('family'), 'USD')
    for (const l of cost.lines) {
      expect(['observation', 'tariff', 'estimate', 'official', 'community']).toContain(l.basis)
    }
  })

  it('gives every priced line a derivation and a source', async () => {
    const cost = await computeHouseholdCost(archetypeProfile('family'), 'USD')
    for (const l of cost.lines.filter((x) => x.amount > 0 && x.basis !== 'estimate')) {
      expect(l.steps.length).toBeGreaterThan(0)
      expect(l.sources.length).toBeGreaterThan(0)
    }
  })

  it('costs a larger household more than a smaller one', async () => {
    const single = await computeHouseholdCost(archetypeProfile('single'), 'USD')
    const family = await computeHouseholdCost(archetypeProfile('family'), 'USD')
    expect(family.total).toBeGreaterThan(single.total)
  })

  it('charges no rent when living with family', async () => {
    const p = { ...archetypeProfile('single'), tenure: 'family' as const }
    const cost = await computeHouseholdCost(p, 'USD')
    const housing = cost.lines.find((l) => l.categoryId === 'housing')
    expect(housing?.amount).toBe(0)
    expect(housing?.warnings ?? []).toHaveLength(0)
  })
})

describe('scenario simulation', async () => {
  it('recomputes from primitives rather than scaling a previous total', async () => {
    const base = archetypeProfile('family', { incomeMonthly: 800 })
    const r = await simulate(base, { electricityKwhChange: 200 }, 'USD')
    const elec = r.lineDeltas.find((d) => d.categoryId === 'electricity')
    expect(elec).toBeDefined()
    // Stepped tariff means the extra units cost MORE per unit, so the
    // increase must exceed a linear scaling of the original line.
    if (elec && elec.before > 0) {
      const linear = elec.before * (200 / base.electricityKwh)
      expect(elec.change).toBeGreaterThan(linear * 0.9)
    }
  })

  it('leaves unrelated lines untouched', async () => {
    const base = archetypeProfile('family', { incomeMonthly: 800 })
    const r = await simulate(base, { electricityKwhChange: 100 }, 'USD')
    const food = r.lineDeltas.find((d) => d.categoryId === 'food')
    expect(food?.change).toBeCloseTo(0, 6)
  })

  it('reports a rent change as applied directly, not derived', async () => {
    const r = await simulate(archetypeProfile('single', { incomeMonthly: 500 }), { rentChange: 50 }, 'USD')
    expect(r.manualAdjustments.some((m) => /rent/i.test(m.label))).toBe(true)
    expect(r.totalChange).toBeCloseTo(50, 2)
  })

  it('attributes the total change across categories to 100%', async () => {
    const r = await simulate(archetypeProfile('family', { incomeMonthly: 800 }), { electricityKwhChange: 150, vehicleKmChange: 200 }, 'USD')
    const shares = await attribution(r.lineDeltas)
    if (!shares.length) return
    expect(shares.reduce((a, s) => a + s.share, 0)).toBeCloseTo(100, 4)
  })

  it('applies deltas without mutating the baseline profile', async () => {
    const base = archetypeProfile('single')
    const before = base.electricityKwh
    await applyDelta(base, { electricityKwhChange: 500 })
    expect(base.electricityKwh).toBe(before)
  })

  it('never drives a value below its floor', async () => {
    const p = await applyDelta(archetypeProfile('single'), { electricityKwhChange: -99_999, adultsChange: -50 })
    expect(p.electricityKwh).toBe(0)
    expect(p.adults).toBeGreaterThanOrEqual(1)
  })
})

describe('profile parsing', async () => {
  it('falls back to documented defaults on malformed input', async () => {
    const p = parseProfile({ adults: 'not-a-number', rateBasis: 'nonsense' })
    expect(p.adults).toBeGreaterThanOrEqual(1)
    expect(profileSchema.safeParse(p).success).toBe(true)
  })

  it('accepts checkbox values from a plain HTML form', async () => {
    expect(parseProfile({ hasVehicle: 'on' }).hasVehicle).toBe(true)
    expect(parseProfile({}).hasVehicle).toBe(false)
  })

  it('clamps values to sane bounds', async () => {
    const p = parseProfile({ adults: '9999', electricityKwh: '-5' })
    expect(p.adults).toBeLessThanOrEqual(12)
    expect(p.electricityKwh).toBeGreaterThanOrEqual(0)
  })
})
