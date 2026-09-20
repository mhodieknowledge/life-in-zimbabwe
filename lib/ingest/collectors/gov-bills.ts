/**
 * The bills a Zimbabwean household actually gets, from the bodies that
 * set them.
 *
 * Statutory fees were reaching us second-hand through an aggregator. That
 * is fine until the aggregator drifts, and it had: fee pages it refreshes
 * weekly sit beside tables it has not touched in two years, and nothing on
 * the page says which is which.
 *
 * ZINARA publishes its own toll schedule, in both currencies, on a page
 * that parses cleanly. Where a body publishes its own numbers we take them
 * from there, and the aggregator becomes corroboration rather than the
 * source.
 *
 * Only the bills people actually meet are collected. The four hundred
 * statutory fine schedules stay where they are — real records, worth
 * keeping, not worth leading with.
 */
import { politeFetch } from '../fetcher'
import { resolveItem } from '../items'
import { writeObservation } from '../write'

const UA_PAGE = 'https://www.zinara.co.zw/services/tolling/'

/** Strip scripts and styles, then read every table row as cells. */
export function tableRows(html: string): string[][] {
  const clean = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
  return [...clean.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) =>
    [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) =>
      c[1]
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim(),
    ),
  )
}

/** "USD 4.00" and "ZWG 112" both mean a number; "Exempted" means nothing. */
export function parseFee(cell: string): { value: number; currency: string } | null {
  const m = cell.match(/(USD|ZWG|ZiG|US\$|\$)\s*([\d,]+(?:\.\d+)?)/i)
  if (!m) return null
  const value = Number(m[2].replace(/,/g, ''))
  if (!Number.isFinite(value) || value <= 0) return null
  const currency = /zwg|zig/i.test(m[1]) ? 'ZWG' : 'USD'
  return { value, currency }
}

export async function collectGovBills(log: (s: string) => void): Promise<number> {
  const res = await politeFetch('zinara', UA_PAGE, { maxAgeMs: 24 * 60 * 60 * 1000 })
  if (!res.ok) {
    log(`  ZINARA tolls: fetch failed — ${res.error}`)
    return 0
  }

  const rows = tableRows(res.body)
  /* The schedule has one header naming the columns and one row per class:
     class, premium roads, other roads, then the same two in ZiG. */
  const header = rows.find((r) => /premium/i.test(r.join(' ')) && /other/i.test(r.join(' ')))
  if (!header) {
    log('  ZINARA tolls: the schedule table was not found — page structure may have changed. Nothing written.')
    return 0
  }

  const today = new Date().toISOString().slice(0, 10)
  let written = 0
  let skipped = 0

  for (const row of rows) {
    const [vehicle, ...rest] = row
    if (!vehicle || vehicle.length < 3 || /vehicle class/i.test(vehicle)) continue

    /* Each priced column becomes its own observation, labelled by the road
       it applies to, because a four-dollar premium toll and a three-dollar
       ordinary one are different prices for different journeys. */
    for (const [i, cell] of rest.entries()) {
      const fee = parseFee(cell)
      if (!fee) { skipped++; continue }

      const road = /premium/i.test(header[i + 1] ?? '') ? 'premium roads' : 'other roads'
      const label = `Toll, ${vehicle.toLowerCase()} — ${road}`

      try {
        const item = await resolveItem(label, 'transport', 'count')
        const r = await writeObservation({
          itemId: item.id,
          categoryId: 'transport',
          retailerId: 'zinara',
          valueMin: fee.value,
          valueMax: fee.value,
          currency: fee.currency,
          rawUnit: 'each',
          rawQuantity: 1,
          canonicalUnit: item.canonicalUnit,
          quantityIsCanonical: true,
          observedUnit: 'count',
          observedAt: today,
          sourceId: 'zinara',
          sourceKind: 'official',
          volatility: 'static',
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
  }

  log(`  ZINARA tolls: ${written} written, ${skipped} skipped`)
  return written
}
