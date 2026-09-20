/**
 * What it costs to get somewhere without a car.
 *
 * This was the platform's largest hole. The transport page had a side for
 * people who catch kombis and nothing to put on it — and worse, ZINARA's
 * toll table was landing there, so "Buses US$8.00" read as the price of a
 * bus ticket when it is what a bus operator pays at a tollgate.
 *
 * No authority publishes commuter fares, which is why the coverage tool
 * listed them as uncollectable. But the aggregator maintains a fares page
 * that it genuinely refreshes — unlike its supermarket tables, which have
 * not moved in a year — and it carries the two things a traveller asks
 * for: the ZUPCO fare for a distance, and the fare between towns.
 *
 * The page is read directly rather than through a model. A structured
 * table that says "Harare | Bulawayo | 439.3 km | $15.00" needs parsing,
 * not interpretation, and parsing cannot invent a fare.
 */
import { politeFetch } from '../fetcher'
import { resolveItem } from '../items'
import { writeObservation } from '../write'
import { tableRows } from './gov-bills'

const FARES_PAGE = 'https://zimpricecheck.com/price-updates/bus-fare-and-transport-costs/'

/** "$15.00", "US$7", "13.32 ZIG" — a fare with its currency. */
export function parseFare(cell: string): { value: number; currency: string } | null {
  const zig = cell.match(/([\d,]+(?:\.\d+)?)\s*(?:zig|zwg)\b/i)
  if (zig) {
    const v = Number(zig[1].replace(/,/g, ''))
    return Number.isFinite(v) && v > 0 ? { value: v, currency: 'ZWG' } : null
  }
  const usd = cell.match(/(?:US)?\$\s*([\d,]+(?:\.\d+)?)/i)
  if (usd) {
    const v = Number(usd[1].replace(/,/g, ''))
    return Number.isFinite(v) && v > 0 ? { value: v, currency: 'USD' } : null
  }
  return null
}

/** A town name we would put in front of a reader. */
function isPlace(s: string): boolean {
  return /^[A-Z][A-Za-z'’\- ()]{2,40}$/.test(s.trim()) && !/^(from|to|distance|bus fare)$/i.test(s.trim())
}

export async function collectFares(log: (s: string) => void): Promise<number> {
  const res = await politeFetch('zimpricecheck', FARES_PAGE, { maxAgeMs: 12 * 60 * 60 * 1000 })
  if (!res.ok) {
    log(`  Fares: fetch failed — ${res.error}`)
    return 0
  }

  const today = new Date().toISOString().slice(0, 10)
  const rows = tableRows(res.body)
  let written = 0
  let skipped = 0

  const put = async (label: string, fare: { value: number; currency: string }) => {
    try {
      const item = await resolveItem(label, 'public-transport', 'count')
      const r = await writeObservation({
        itemId: item.id,
        categoryId: 'public-transport',
        retailerId: null,
        valueMin: fare.value,
        valueMax: fare.value,
        currency: fare.currency,
        rawUnit: 'each',
        rawQuantity: 1,
        canonicalUnit: item.canonicalUnit,
        quantityIsCanonical: true,
        observedUnit: 'count',
        observedAt: today,
        sourceId: 'zimpricecheck',
        sourceKind: 'aggregator',
        volatility: 'medium',
        method: 'scrape',
        domain: 'transport',
        fetchId: res.fetchId,
      })
      if (r.written) written++
      else skipped++
    } catch {
      skipped++
    }
  }

  for (const row of rows) {
    const cells = row.map((c) => c.trim()).filter(Boolean)
    if (cells.length < 2) continue

    /* The distance-band table: "1-20km | 13.32 ZIG | US$0.50".
       Both currencies are published and only the USD one is kept. An item
       holds one price, and writing both put 13.32 ZiG and US$0.50 into the
       same range — which the page then rendered as "US$13.32", a ZiG fare
       wearing a dollar sign. The ZiG equivalent is a conversion away at a
       rate we hold; a mixed range is just wrong. */
    const band = cells[0].match(/^(\d+)\s*[-–]\s*(\d+)\s*km$/i)
    if (band) {
      const fares = cells.slice(1).map(parseFare).filter((f): f is NonNullable<typeof f> => f != null)
      const fare = fares.find((f) => f.currency === 'USD') ?? fares[0]
      if (fare) await put(`ZUPCO bus fare, ${band[1]}–${band[2]} km`, fare)
      continue
    }

    /* The intercity table: "Harare | Bulawayo | 439.3 km | $15.00". */
    if (cells.length >= 3 && isPlace(cells[0]) && isPlace(cells[1])) {
      const fare = cells.map(parseFare).find((f): f is NonNullable<typeof f> => f != null)
      if (fare) await put(`Bus fare, ${cells[0]} to ${cells[1]}`, fare)
    }
  }

  if (!written && !skipped) {
    log('  Fares: no fare table found — the page structure may have changed. Nothing written.')
    return 0
  }

  log(`  Fares: ${written} written, ${skipped} skipped`)
  return written
}
