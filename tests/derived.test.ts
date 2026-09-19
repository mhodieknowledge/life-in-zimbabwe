/**
 * The derived-input layer: appliances, bundles, travel behaviour and the
 * basket. These replace questions the old builder asked outright, so the
 * thing under test is that a plausible answer to a human question produces
 * a defensible number.
 */
import { describe, it, expect } from 'vitest'
import { applianceKwh, defaultAppliances, peopleFactor, parseApplianceList, APPLIANCES } from '../lib/calc/appliances'
import { parseGb, pickBundle, type Bundle } from '../lib/calc/mobile'
import { computeTransport } from '../lib/calc/transport'
import { parseProfile, profileToQuery } from '../lib/calc/profile'

describe('appliance consumption', () => {
  it('derives kWh from watts, hours and days', () => {
    // A 100 W television for 4 hours a day is 0.4 kWh/day, ~12.2 a month.
    const u = applianceKwh(['tv'], 1, 0)
    expect(u.kwhPerMonth).toBeCloseTo(12.2, 1)
  })

  it('applies the fridge duty cycle rather than billing it for 24 hours', () => {
    // 150 W x 24 h would be 109 kWh; the compressor runs about a third.
    const u = applianceKwh(['fridge'], 1, 0)
    expect(u.kwhPerMonth).toBeCloseTo(32.9, 1)
  })

  it('scales cooking with household size but not the fridge', () => {
    const oneFridge = applianceKwh(['fridge'], 1, 0).kwhPerMonth
    const fourFridge = applianceKwh(['fridge'], 2, 2).kwhPerMonth
    expect(fourFridge).toBe(oneFridge)

    const oneStove = applianceKwh(['stove'], 1, 0).kwhPerMonth
    const fourStove = applianceKwh(['stove'], 2, 2).kwhPerMonth
    expect(fourStove).toBeGreaterThan(oneStove)
  })

  it('grows sublinearly — a second person does not double the cooking', () => {
    expect(peopleFactor(2, 0)).toBeLessThan(2)
    expect(peopleFactor(2, 0)).toBeGreaterThan(1)
  })

  it('returns nothing for an empty selection rather than falling back', () => {
    expect(applianceKwh([], 2, 2).kwhPerMonth).toBe(0)
  })

  it('assumes no geyser or air conditioner, which would double a bill', () => {
    const d = defaultAppliances(2, 2)
    expect(d).not.toContain('geyser')
    expect(d).not.toContain('aircon')
  })

  it('distinguishes "none ticked" from "never asked"', () => {
    expect(parseApplianceList('')).toEqual([])
    expect(parseApplianceList(undefined)).toBeNull()
  })

  it('drops unknown ids instead of throwing', () => {
    expect(parseApplianceList('fridge,not-a-thing')).toEqual(['fridge'])
  })

  it('every appliance has a positive rating and duty within range', () => {
    for (const a of APPLIANCES) {
      expect(a.watts).toBeGreaterThan(0)
      expect(a.duty).toBeGreaterThan(0)
      expect(a.duty).toBeLessThanOrEqual(1)
      expect(a.hoursPerDay).toBeGreaterThan(0)
      expect(a.hoursPerDay).toBeLessThanOrEqual(24)
    }
  })
})

describe('mobile bundles', () => {
  it('reads volumes from bundle names', () => {
    expect(parseGb('Private WiFi 10GB')).toBe(10)
    expect(parseGb('Data 3000MB')).toBeCloseTo(2.93, 2)
    expect(parseGb('Caller Ring Back Tones')).toBeNull()
  })

  const bundles: Bundle[] = [
    { itemId: 'a', name: '1GB monthly', gb: 1, price: 4, currency: 'USD', observedAt: '2026-09-06' },
    { itemId: 'b', name: '1.17GB promo', gb: 1.17, price: 1, currency: 'USD', observedAt: '2026-09-06' },
    { itemId: 'c', name: '10GB', gb: 10, price: 13, currency: 'USD', observedAt: '2026-09-06' },
    { itemId: 'd', name: '10GB with minutes', gb: 10, price: 18, currency: 'USD', observedAt: '2026-09-06' },
  ]

  it('takes the closest fit, not the cheapest that covers it', () => {
    // The promo is cheaper and covers 1GB, but its validity is unknown;
    // picking it would understate the month.
    expect(pickBundle(bundles, 1)?.itemId).toBe('a')
  })

  it('takes the cheapest among equally sized bundles', () => {
    expect(pickBundle(bundles, 10)?.itemId).toBe('c')
  })

  it('falls back to the largest held when nothing covers the request', () => {
    expect(pickBundle(bundles, 50)?.itemId).toBe('c')
  })

  it('returns nothing when no bundles are held', () => {
    expect(pickBundle([], 5)).toBeNull()
  })
})

describe('transport from behaviour', () => {
  it('costs nothing for someone who walks', async () => {
    const r = await computeTransport({ mode: 'walk', distance: 'medium', frequency: 'daily-return' })
    expect(r.amount).toBe(0)
  })

  it('prices driving from distance and the observed fuel price', async () => {
    const r = await computeTransport({ mode: 'car', distance: 'medium', frequency: 'daily-return', vehicleType: 'saver' })
    // 15 km x 44 trips / 15 km per litre = 44 litres.
    expect(r.amount).toBeGreaterThan(0)
    expect(r.basis).toBe('observation')
  })

  it('never calls a fare-based total an observation', async () => {
    // Fares are not collected; a figure resting on one is the user's, and
    // labelling it "observed" would misrepresent where it came from.
    const r = await computeTransport({ mode: 'public', distance: 'medium', frequency: 'daily-return' })
    expect(r.basis).toBe('estimate')
    const mixed = await computeTransport({ mode: 'mixed', distance: 'medium', frequency: 'daily-return' })
    expect(mixed.basis).toBe('estimate')
  })

  it('multiplies fares by the number of commuters', async () => {
    const one = await computeTransport({ mode: 'public', distance: 'medium', frequency: 'daily-return', commuters: 1 })
    const two = await computeTransport({ mode: 'public', distance: 'medium', frequency: 'daily-return', commuters: 2 })
    expect(two.amount).toBeCloseTo(one.amount * 2, 2)
  })
})

describe('profile encoding', () => {
  it('round-trips a derived-input profile through the URL', () => {
    const p = parseProfile({
      adults: '2', children: '1', appliances: 'fridge,geyser',
      mobilePeople: 'econet:heavy,netone:light',
      transportMode: 'public', farePerTrip: '0.75',
    })
    const back = parseProfile(Object.fromEntries(new URLSearchParams(profileToQuery(p))))
    expect(back).toEqual(p)
  })

  it('keeps "no car" false across a shared link', () => {
    // z.coerce.boolean() reads any non-empty string as true, so the literal
    // "false" in a shared URL used to come back as a car and its fuel cost.
    const p = parseProfile({ hasVehicle: 'false' })
    expect(p.hasVehicle).toBe(false)
    const back = parseProfile(Object.fromEntries(new URLSearchParams(profileToQuery(p))))
    expect(back.hasVehicle).toBe(false)
  })

  it('keeps every ticked appliance when a checkbox group repeats the key', () => {
    const p = parseProfile({ appliances: ['fridge', 'lights', 'tv'] })
    expect(p.appliances).toEqual(['fridge', 'lights', 'tv'])
  })

  it('turns a basket include list into the complement', () => {
    const p = parseProfile({ basketInclude: 'bread,milk' })
    expect(p.basketExclude).toContain('tomatoes')
    expect(p.basketExclude).not.toContain('bread')
  })
})
