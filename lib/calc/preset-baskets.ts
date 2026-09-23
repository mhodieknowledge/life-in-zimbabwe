/**
 * Ready-made baskets, priced from the shelf.
 *
 * Somebody who has never used this before cannot be asked to assemble
 * a month of groceries from a catalogue of five thousand items — that
 * is a blank page with a search box on it. So there are four baskets
 * to start from, and a reader can take one and edit it.
 *
 * What is chosen here is the *composition*: which kinds of thing go in
 * a one-person month versus a family's. Every price is the median we
 * observed for that product, and every total is the sum of the lines
 * shown — nothing about the money is invented, only the shopping list.
 *
 * The kinds are matched against the catalogue at request time rather
 * than pinned to item ids, because the cheapest bread on the shelf is
 * not the same product from one month to the next.
 */
import { shoppableItems } from '../db/queries'
import { pickedBasketCost } from './basket-pick'

export type PresetBasket = {
  id: string
  label: string
  /** Item kinds, matched against product names in order. */
  kinds: string[]
}

/* Word-boundary matched, so "sugar" does not take "Sugarcane" and
   "rice" does not take "Price". */
const KIND_WORDS: Record<string, string[]> = {
  'maize meal': ['mealie', 'maize meal', 'roller meal'],
  bread: ['bread'],
  rice: ['rice'],
  'cooking oil': ['cooking oil'],
  sugar: ['sugar'],
  salt: ['salt'],
  beans: ['beans'],
  milk: ['milk'],
  eggs: ['egg'],
  chicken: ['chicken'],
  beef: ['beef', 'mince'],
  vegetables: ['covo', 'rape', 'cabbage'],
  tomato: ['tomato'],
  onion: ['onion'],
  'washing powder': ['washing powder'],
  'bath soap': ['bath soap', 'green bar'],
  toothpaste: ['toothpaste'],
  'dish wash': ['dish wash'],
  tea: ['tea'],
  margarine: ['margarine'],
}

/**
 * The baskets differ by what is in them, not by how many people eat it.
 *
 * They used to be "just me", "two of us", "a family of four" — each
 * priced for its own household, so a reader who had already said there
 * were four of them was shown a one-person total and then handed a
 * different figure the moment they chose it. The household is a
 * question they have already answered. What is left to choose is what
 * a month contains, and every basket here is priced for their house.
 */
export const PRESETS: PresetBasket[] = [
  {
    id: 'bare',
    label: 'Staples only',
    kinds: ['maize meal', 'cooking oil', 'salt', 'beans', 'vegetables', 'bath soap'],
  },
  {
    id: 'one-person',
    label: 'The basics',
    kinds: ['maize meal', 'bread', 'cooking oil', 'sugar', 'salt', 'beans', 'vegetables', 'bath soap', 'washing powder'],
  },
  {
    id: 'couple',
    label: 'With meat and dairy',
    kinds: ['maize meal', 'bread', 'rice', 'cooking oil', 'sugar', 'salt', 'beans', 'milk', 'eggs', 'chicken', 'vegetables', 'tomato', 'onion', 'bath soap', 'washing powder', 'toothpaste'],
  },
  {
    id: 'family',
    label: 'A full month',
    kinds: ['maize meal', 'bread', 'rice', 'cooking oil', 'sugar', 'salt', 'beans', 'milk', 'eggs', 'chicken', 'beef', 'vegetables', 'tomato', 'onion', 'margarine', 'tea', 'bath soap', 'washing powder', 'toothpaste', 'dish wash'],
  },
]

export const presetById = (id: string) => PRESETS.find((p) => p.id === id) ?? null

const rx = (words: string[]) => new RegExp(`\\b(${words.join('|')})\\b`, 'i')

/**
 * The item ids a preset resolves to today.
 *
 * One product per kind — the cheapest we hold, because a starting
 * basket should not open on the dearest brand on the shelf. A kind we
 * cannot price is left out rather than carried as an unpriced line;
 * this is a starting point, and the reader can add what is missing.
 */
export async function resolvePreset(preset: PresetBasket): Promise<string[]> {
  const shelf = await shoppableItems(1000)
  const out: string[] = []

  for (const kind of preset.kinds) {
    const words = KIND_WORDS[kind]
    if (!words) continue
    const match = rx(words)

    const found = shelf
      .filter((i) => match.test(i.name) && i.price > 0)
      .sort((a, b) => a.price - b.price)[0]

    if (found) out.push(found.itemId)
  }
  return out
}

/** A preset, resolved and priced for the household looking at it. */
export async function priceProfile(preset: PresetBasket, adults = 1, children = 0) {
  const ids = await resolvePreset(preset)
  if (!ids.length) return null

  const shelf = await shoppableItems(1000)
  const items = ids
    .map((id) => shelf.find((i) => i.itemId === id))
    .filter((i): i is NonNullable<typeof i> => i != null)
    .map((i) => ({ itemId: i.itemId, name: i.name, unit: i.unit }))

  const priced = await pickedBasketCost(items, adults, children)
  return priced ? { ids, priced } : null
}

/**
 * The shelf a first-time picker should open on.
 *
 * `shoppableItems` is ordered by name and capped, so asking it for
 * sixty products opens the picker on "14 Stem Russel Bunch" and
 * "Abec" — an alphabet, not a shop. What somebody building a month
 * wants first is the things a month is actually made of, so the
 * default shelf is every product we hold a price for that matches one
 * of the kinds above, grouped kind by kind and cheapest first within
 * each. Everything else in the catalogue is a search away.
 */
export async function staplesShelf(limit = 48) {
  const shelf = await shoppableItems(1000)
  const out: typeof shelf = []
  const taken = new Set<string>()

  for (const words of Object.values(KIND_WORDS)) {
    const match = rx(words)
    const hits = shelf
      .filter((i) => !taken.has(i.itemId) && i.price > 0 && match.test(i.name))
      .sort((a, b) => a.price - b.price)
      .slice(0, 4)

    for (const h of hits) {
      taken.add(h.itemId)
      out.push(h)
    }
  }

  return out.slice(0, limit)
}
