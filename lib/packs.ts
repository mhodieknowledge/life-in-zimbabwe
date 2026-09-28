/**
 * Packs: the size a product is sold in.
 *
 * A shop sells sugar as a 2 kg bag and cooking oil as a 2 litre bottle,
 * and a shopper thinks in those packs: "sugar is three dollars", not
 * "sugar is a dollar fifty a kilogram". Every observation already knows
 * its pack, because the collector normalised the pack price to a unit
 * price, so the pack is that ratio: 2.85 for the bag over 1.425 a
 * kilogram is a 2 kg bag. This module turns that back into something to
 * group by and something to print.
 *
 * A product on a price list is an item in one pack: Hulletts brown sugar
 * in 2 kg and in 1 kg are two lines, each with its own shelf price,
 * because they are two things on the shelf. Its id is the item's id and
 * the pack's key, `hulletts-brown-sugar@2kg`.
 */

export type BaseUnit = 'kg' | 'l' | 'count' | string

export type Pack = {
  /** Stable, URL-safe: "2kg", "0.375l", "10ct", "1ct". */
  key: string
  /** How much is in the pack, in the base unit. */
  qty: number
  unit: BaseUnit
  /** What a shopper reads: "2 kg", "375 ml", "pack of 10", "" for a single thing. */
  label: string
}

const UNIT_CODE: Record<string, string> = { kg: 'kg', l: 'l', count: 'ct' }
const CODE_UNIT: Record<string, string> = { kg: 'kg', l: 'l', ct: 'count' }

/** Four significant places: enough for 12.5 ml, and 2.85 / 1.425 still comes out exactly 2. */
export function roundQty(q: number): number {
  if (!Number.isFinite(q) || q <= 0) return 0
  return Number(q.toPrecision(4))
}

export function packKey(qty: number, unit: BaseUnit): string {
  return `${roundQty(qty)}${UNIT_CODE[unit] ?? unit}`
}

export function parsePackKey(key: string): { qty: number; unit: BaseUnit } | null {
  const m = key.match(/^(\d+(?:\.\d+)?)([a-z]+)$/)
  if (!m) return null
  return { qty: Number(m[1]), unit: CODE_UNIT[m[2]] ?? m[2] }
}

/** `hulletts-brown-sugar@2kg`. */
export function packProductId(itemId: string, key: string): string {
  return `${itemId}@${key}`
}

/** The item and the pack; a bare item id (an older link) has no pack. */
export function splitPackProductId(id: string): { itemId: string; key: string | null } {
  const at = id.lastIndexOf('@')
  if (at <= 0) return { itemId: id, key: null }
  return { itemId: id.slice(0, at), key: id.slice(at + 1) || null }
}

const trim0 = (n: number) => String(roundQty(n))

/** "2 kg", "500 g", "2 L", "375 ml". */
export function sizeLabel(qty: number, unit: BaseUnit): string {
  if (unit === 'kg') return qty < 1 ? `${trim0(qty * 1000)} g` : `${trim0(qty)} kg`
  if (unit === 'l') return qty < 1 ? `${trim0(qty * 1000)} ml` : `${trim0(qty)} L`
  if (unit === 'count') return qty === 1 ? '' : `pack of ${trim0(qty)}`
  if (unit === 'kwh') return `${trim0(qty)} kWh`
  if (unit === 'gb') return `${trim0(qty)} GB`
  if (unit === 'month') return qty === 1 ? 'month' : `${trim0(qty)} months`
  return `${trim0(qty)} ${unit}`
}

/* How a source names its own measure. A plain size is printed from the
   number; a market's word for its measure is kept, because "a pocket of
   potatoes" is what the seller at Mbare says and what the buyer asks
   for. */
const PLAIN_SIZE = /^(\d+(?:[.,]\d+)?\s*)?(kg|g|ml|l|lt|litres?|liters?|each|count|kwh|gb|month|single unit)$/i

/**
 * The words for a pack.
 *
 * `name` is the item's name, which carries a multipack's count ("REVIVE
 * TROPICAL JUICE 6X" is a six-pack): its pack is printed per bottle,
 * "6 × 1 L", which is how the shelf label reads.
 */
export function packLabel(qty: number, unit: BaseUnit, opts: { rawUnit?: string | null; name?: string | null } = {}): string {
  const multi = opts.name?.match(/\b(\d+)\s*X$/i)
  const n = multi ? Number(multi[1]) : 1
  if (n > 1 && unit !== 'count') return `${n} × ${sizeLabel(qty / n, unit)}`
  if (n > 1 && unit === 'count' && qty / n > 1) return `${n} packs of ${trim0(qty / n)}`

  const raw = opts.rawUnit?.trim()
  if (raw && !PLAIN_SIZE.test(raw)) {
    const word = raw.replace(/\s+/g, ' ').toLowerCase()
    /* "pocket", and the size it stands for when that is not obvious. */
    if ((unit === 'kg' || unit === 'l') && qty !== 1 && !/\d/.test(word)) return `${word}, ${sizeLabel(qty, unit)}`
    return word
  }
  if (unit === 'count' && /\begg/i.test(opts.name ?? '') && qty > 1) return `${trim0(qty)} eggs`
  return sizeLabel(qty, unit)
}

export function packOf(qty: number, unit: BaseUnit, opts: { rawUnit?: string | null; name?: string | null } = {}): Pack {
  const q = roundQty(qty)
  return { key: packKey(q, unit), qty: q, unit, label: packLabel(q, unit, opts) }
}

/**
 * A name fit to print.
 *
 * Till names carry the shop's own bookkeeping: "GREENS WHT BREAD 1X1",
 * "ALPHA ROLLER MEAL 1X", "TOMATOES /KG", a multipack's "6X" (said by
 * the pack label instead), and HTML entities from one shop's API. None
 * of it helps a reader, and the pack says the size.
 */
export function displayName(name: string): string {
  return decodeEntities(name)
    .replace(/\s+\d+\s*X$/i, '')
    .replace(/\b1\s*X\s*1?\b/gi, ' ')
    .replace(/\s*(?:\bP\/KG|\/\s*KG|\bPER\s+KG)\.?$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

/** "2 × 10 kg", or "3" for single things. */
export function packsText(count: number, pack: string): string {
  const n = Number.isInteger(count) ? String(count) : count.toFixed(1)
  return pack ? `${n} × ${pack}` : n
}
