/**
 * The baskets: how a line is laid out, and how what is bought is said.
 *
 * The front page once printed "Brown Bread 15" and "Cabbage 4 × head":
 * fifteen of what, and four of a head? A thing counted as it comes is
 * counted in its own word.
 */
import { describe, it, expect } from 'vitest'
import { GROUPS, ALL_KINDS, PRESETS, resolveLine, shelfMatcher } from '../lib/calc/preset-baskets'
import { packOf } from '../lib/packs'
import type { PooledProduct } from '../lib/db/queries'

function product(name: string, qty: number, unit: 'kg' | 'l' | 'count', price: number, rawUnit?: string): PooledProduct {
  const pack = packOf(qty, unit, { name, rawUnit })
  return {
    id: `${name.toLowerCase().replace(/\W+/g, '-')}@${pack.key}`,
    itemId: name.toLowerCase().replace(/\W+/g, '-'),
    name,
    categoryId: 'food',
    pack: pack.label,
    packKey: pack.key,
    packQty: pack.qty,
    unit,
    median: price,
    low: price,
    high: price,
    unitPrice: price / qty,
    currency: 'USD',
    sources: 3,
    sourceIds: ['a', 'b', 'c'],
    observedAt: '2026-09-28',
  } as PooledProduct
}

const medium = PRESETS.find((p) => p.id === 'medium-family')!
const line = (kind: string) => medium.lines.find((l) => l.kind === kind)!

describe('basket groups', () => {
  it('puts every kind in exactly one aisle', () => {
    const grouped = GROUPS.flatMap((g) => g.kinds)
    expect(new Set(grouped).size).toBe(grouped.length)
    expect([...grouped].sort()).toEqual([...ALL_KINDS].sort())
  })
})

describe('what a basket line buys', () => {
  it('counts loaves, heads and bars in their own words', () => {
    const bread = resolveLine([product('Brown Bread', 1, 'count', 1)], line('bread'))
    expect(bread.buys).toBe('15 loaves')

    const cabbage = resolveLine([product('Cabbage', 1, 'count', 0.85, 'head')], line('cabbage'))
    expect(cabbage.buys).toBe('4 heads')

    const soap = resolveLine([product('PROTEX NOURISHING SOAP', 0.15, 'kg', 1.45)], line('bathSoap'))
    expect(soap.buys).toBe('4 bars of 150 g')
  })

  it('says one pack as the pack, and several as a count of it', () => {
    const rice = resolveLine([product('JASBRO P/B RICE', 5, 'kg', 5.6)], line('rice'))
    expect(rice.buys).toBe('5 kg')

    const meal = resolveLine([product('CHIBATAURA ROLLER MEAL', 10, 'kg', 5.65)], line('mealie'))
    expect(meal.buys).toBe('2 × 10 kg')
  })

  it('makes a pack up from smaller ones, and says so', () => {
    const onions = resolveLine([product('ONION LOCAL', 1, 'kg', 2.7)], line('onions'))
    expect(onions.packs).toBe(3)
    expect(onions.buys).toBe('3 × 1 kg')
  })

  it('leaves a line with nothing on the shelf unpriced rather than guessing', () => {
    const tea = resolveLine([product('SALT 1KG', 1, 'kg', 0.5)], line('tea'))
    expect(tea.product).toBeNull()
    expect(tea.buys).toBe('')
  })
})

describe('a stand-in pack', () => {
  it('says what was asked for when the shelf has only a near pack', () => {
    const tp = resolveLine([product('DINU B/ROOM TISSU WHTE/R 200 SHT', 9, 'count', 6.65)], line('toiletPaper'))
    expect(tp.wants).toBe('10-roll pack')
    expect(tp.buys).toBe('pack of 9')
    expect(tp.note).toMatch(/^nearest/)
  })
})

describe('searching the shelf', () => {
  it('matches the start of a word, not the middle of one', () => {
    const oil = shelfMatcher('oil')!
    expect(oil('RAHA STAR C/OIL')).toBe(true)
    expect(oil('ROIL COOKING OIL 2LT')).toBe(true)
    expect(oil('GOLD P BOILED RICE')).toBe(false)
    const rice = shelfMatcher('white rice')!
    expect(rice('EKONO WHITE RICE')).toBe(true)
    expect(rice('WHITE SUGAR')).toBe(false)
    expect(shelfMatcher('a')).toBeNull()
    expect(shelfMatcher('c++')!('C++ BOOK')).toBe(true)
  })
})
