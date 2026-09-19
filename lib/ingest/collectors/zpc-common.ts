/**
 * Shared parsing for ZimPriceCheck price pages.
 *
 * Their pages render "price cards" with a stable structure: a keyed wrapper
 * carrying a freshness timestamp, a caption describing the table, and typed
 * value cells. We parse that structure rather than scraping loose text, so
 * a layout change fails loudly instead of producing wrong numbers.
 */
import { decodeEntities, stripTags } from '../parse-html'

export type PriceCard = {
  key: string
  title: string
  /** Unix seconds, from data-zpc-price-freshness. */
  freshness: number | null
  /** "as of <date>" parsed from the card title. */
  asOf: string | null
  tables: PriceTable[]
  note: string | null
}

export type PriceTable = {
  caption: string
  headers: string[]
  rows: string[][]
}

function parseTables(html: string): PriceTable[] {
  const tables: PriceTable[] = []
  for (const t of html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)) {
    const inner = t[1]
    const capM = inner.match(/<caption[^>]*>([\s\S]*?)<\/caption>/i)
    const caption = capM ? stripTags(capM[1]) : ''

    const headers: string[] = []
    const theadM = inner.match(/<thead[^>]*>([\s\S]*?)<\/thead>/i)
    if (theadM) {
      for (const th of theadM[1].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)) headers.push(stripTags(th[1]))
    }

    const rows: string[][] = []
    const bodyHtml = inner.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i)?.[1] ?? inner
    for (const tr of bodyHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells: string[] = []
      for (const td of tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)) cells.push(stripTags(td[1]))
      if (cells.length) rows.push(cells)
    }

    if (rows.length) tables.push({ caption, headers, rows })
  }
  return tables
}

/** Parse "as of 18 September 2026" / "on 18 September 2026" from a title. */
function parseAsOf(title: string): string | null {
  const m = title.match(/(?:as of|on)\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i)
  if (!m) return null
  const d = new Date(m[1] + ' UTC')
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

export function parsePriceCards(html: string): PriceCard[] {
  const cards: PriceCard[] = []

  // Cards are delimited by their data-zpc-price-key attribute. Splitting on
  // the class name would also match the inner `zpc-price-card__body`
  // wrapper and orphan the tables from their card.
  const boundaries: { key: string; start: number }[] = []
  for (const m of html.matchAll(/data-zpc-price-key="([^"]+)"/gi)) {
    boundaries.push({ key: m[1], start: m.index })
  }
  /* Older pages predate the price-card markup and are a plain table in
     the post body. Returning nothing there silently drops real, current
     prices — the supermarket grocery table among them — so the whole
     body becomes one card instead. */
  if (!boundaries.length) {
    const tables = parseTables(html)
    if (!tables.length) return cards
    return [{
      key: 'body',
      title: '',
      freshness: null,
      asOf: null,
      tables,
      note: null,
    }]
  }

  for (let i = 0; i < boundaries.length; i++) {
    const start = boundaries[i].start
    const end = i + 1 < boundaries.length ? boundaries[i + 1].start : html.length
    const chunk = html.slice(start, end)

    const freshRaw = chunk.match(/data-zpc-price-freshness="(\d+)"/i)?.[1]
    const title = decodeEntities(chunk.match(/class="zpc-price-card__title"[^>]*>([\s\S]*?)<\/h3>/i)?.[1] ?? '')
      .replace(/<[^>]+>/g, '')
      .trim()
    const noteM = chunk.match(/class="zpc-price-card__note"[^>]*>([\s\S]*?)<\/p>/i)

    cards.push({
      key: boundaries[i].key,
      title,
      freshness: freshRaw ? Number(freshRaw) : null,
      asOf: parseAsOf(title),
      tables: parseTables(chunk),
      note: noteM ? stripTags(noteM[1]) : null,
    })
  }
  return cards
}

/** "1–50 units" / "401 units and above" -> numeric band bounds. */
export function parseBand(label: string): { from: number; to: number | null } | null {
  const t = decodeEntities(label).replace(/–|—/g, '-')
  const range = t.match(/(\d[\d,]*)\s*-\s*(\d[\d,]*)/)
  if (range) return { from: Number(range[1].replace(/,/g, '')), to: Number(range[2].replace(/,/g, '')) }
  const open = t.match(/(\d[\d,]*)\s*(?:units)?\s*(?:and above|\+|or more)/i)
  if (open) return { from: Number(open[1].replace(/,/g, '')), to: null }
  const single = t.match(/(\d[\d,]*)/)
  if (single) {
    const n = Number(single[1].replace(/,/g, ''))
    return { from: n, to: n }
  }
  return null
}

/**
 * Extract a unit descriptor from a produce unit cell, e.g. "Sandak (30 kg (Avg.))".
 *
 * `explicit` is true when the source stated the size, in which case that
 * size is authoritative and the fallback conversion factor must NOT also be
 * applied — doing both divides by the weight twice.
 */
export function parseUnit(cell: string): { unit: string; quantity: number; explicit: boolean; baseUnit: 'kg' | 'l' | 'count' } {
  const t = decodeEntities(cell).trim()
  /* "1 litre" and "500 grams" are as common as "1L" and "500g" in these
     tables. Missing the spelled-out forms files a litre of milk as a
     countable thing, which then cannot be priced per litre. */
  const qty = t.match(/([\d.]+)\s*(kg|kilograms?|kilos?|g|grams?|l|litres?|liters?|ml|millilitres?|milliliters?)\b/i)
  const head = t.match(/^([A-Za-z][A-Za-z ]*?)\s*\(/)
  const unitWord = (head?.[1] ?? t.split('(')[0] ?? t).trim().toLowerCase()

  if (qty) {
    const n = Number(qty[1])
    const raw = qty[2].toLowerCase()
    const u =
      /^(kg|kilogram|kilograms|kilo|kilos)$/.test(raw) ? 'kg'
      : /^(g|gram|grams)$/.test(raw) ? 'g'
      : /^(l|litre|litres|liter|liters)$/.test(raw) ? 'l'
      : 'ml'
    const isVolume = u === 'l' || u === 'ml'
    const inBase = u === 'g' || u === 'ml' ? n / 1000 : n
    return {
      unit: unitWord || u,
      quantity: inBase,
      explicit: true,
      baseUnit: isVolume ? 'l' : 'kg',
    }
  }
  return { unit: unitWord || 'each', quantity: 1, explicit: false, baseUnit: 'count' }
}
