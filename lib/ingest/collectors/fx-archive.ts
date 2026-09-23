/**
 * Informal and cash ZiG rates from before we started collecting them.
 *
 * The exchange-rate collector reads ZimPriceCheck's rates page on every
 * run, and that page shows only today. So the database holds the
 * official rate for every working day since January — the Reserve Bank
 * publishes a history, and the mirror serves it — but the informal and
 * cash rates for exactly one day: the first day the collector ran. A
 * history table with one row is not a history.
 *
 * The Internet Archive has kept copies of that same page since 2025.
 * Each copy is the page as ZimPriceCheck published it on the day, dated
 * in its own text ("Exchange Rates on Wednesday, 23 July 2025"), so each
 * one is a real observation by the same source we read today — just
 * read later. That date, not the date the archive took its copy, is the
 * date the rate is filed under.
 *
 * Rows carry the source they always would have (zimpricecheck) and a
 * flag saying they were read from an archived copy, and when the page
 * labels its informal range upside down — the "lowest" above the
 * "highest", which it has done on several dates — the pair is recorded
 * exactly as published and flagged, as the live collector does.
 */
import { and, eq } from 'drizzle-orm'
import { db, schema } from '../../db'
import { politeFetch, fetchJson } from '../fetcher'
import { stripTags } from '../parse-html'
import type { RateBasis } from '../../currency'

const PAGE = 'zimpricecheck.com/price-updates/official-and-black-market-exchange-rates/'
const CDX = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(PAGE)}&output=json&fl=timestamp&filter=statuscode:200&collapse=timestamp:8&from=2024`

type Parsed = { observedAt: string; rates: { basis: RateBasis; rate: number }[] }

/**
 * The page as a browser saw it.
 *
 * The live collector reads the page's REST content, where each figure
 * follows "ZiG"; the rendered page puts it before. Both orders are
 * accepted here, so this reads either layout the archive holds.
 */
export function parseArchivedZpc(html: string): Parsed | null {
  const text = stripTags(html).replace(/\s+/g, ' ')

  const date = text.match(/Exchange Rates on (?:[A-Za-z]+day,?\s*)?(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i)
    ?? text.match(/rates on (\d{1,2} [A-Za-z]+ \d{4})/i)
  if (!date) return null
  const d = new Date(`${date[1]} UTC`)
  if (Number.isNaN(d.getTime())) return null
  const observedAt = d.toISOString().slice(0, 10)

  const figure = (label: string) => {
    const m = text.match(new RegExp(`${label}\\s*(?:\\(Official\\)\\s*)?(?:ZiG\\s*)?(\\d[\\d,]*\\.\\d+)`, 'i'))
    return m ? Number(m[1].replace(/,/g, '')) : null
  }

  const rates: Parsed['rates'] = []
  const add = (basis: RateBasis, v: number | null) => {
    /* Anything outside this band is a misread, not a rate: the ZiG has
       traded between the low twenties and the forties since launch. */
    if (v != null && v > 5 && v < 200) rates.push({ basis, rate: v })
  }

  add('official', figure('1 USD to ZiG'))
  add('interbank_max', figure('Maximum Rate Businesses Can Use'))
  add('informal_low', figure('Lowest Informal[- ]Sector Rate'))
  add('informal_high', figure('Highest Informal[- ]Sector Rate'))
  add('cash', figure('Cash rate'))

  return rates.length ? { observedAt, rates } : null
}

export async function collectFxArchive(log: (s: string) => void): Promise<number> {
  const list = await fetchJson<string[][]>('internet-archive', CDX, { maxAgeMs: 24 * 60 * 60 * 1000, timeoutMs: 120_000 })
  if (!list.data) {
    log(`  archive index unavailable: ${list.error}`)
    return 0
  }
  const stamps = list.data.slice(1).map((r) => r[0]).filter((t) => /^\d{14}$/.test(t))
  log(`  ${stamps.length} archived cop${stamps.length === 1 ? 'y' : 'ies'} of the rates page`)

  let written = 0
  for (const ts of stamps) {
    /* `id_` asks for the page exactly as it was served, without the
       archive's own toolbar and rewritten links around it. */
    const url = `https://web.archive.org/web/${ts}id_/https://${PAGE}`

    /* Read once. A copy already fetched successfully has nothing new to
       say, and the archive is a public service with limited capacity. */
    const seen = await db
      .select({ id: schema.fetches.id })
      .from(schema.fetches)
      .where(and(eq(schema.fetches.url, url), eq(schema.fetches.httpStatus, 200)))
      .get()
    if (seen) continue

    const res = await politeFetch('internet-archive', url, { maxAgeMs: 30 * 24 * 60 * 60 * 1000, timeoutMs: 120_000, retries: 1 })
    if (!res.ok) { log(`  ${ts}: ${res.error}`); continue }

    const parsed = parseArchivedZpc(res.body)
    if (!parsed) { log(`  ${ts}: no dated rates on the page — skipped rather than guessed`); continue }

    const lo = parsed.rates.find((r) => r.basis === 'informal_low')?.rate
    const hi = parsed.rates.find((r) => r.basis === 'informal_high')?.rate
    const inverted = lo != null && hi != null && lo > hi

    for (const r of parsed.rates) {
      const flags: { code: string; severity: string; message: string }[] = [
        { code: 'archived', severity: 'info', message: `Read from the Internet Archive copy of zimpricecheck.com taken ${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}.` },
      ]
      if (inverted && (r.basis === 'informal_low' || r.basis === 'informal_high')) {
        flags.push({
          code: 'label_inconsistent',
          severity: 'severe',
          message: `Source lists the lowest informal rate (${lo}) above the highest (${hi}). Recorded exactly as published.`,
        })
      }

      const row = await db.insert(schema.exchangeRates).values({
        base: 'USD', quote: 'ZWG', basis: r.basis, retailerId: null,
        rate: r.rate, observedAt: parsed.observedAt,
        sourceId: 'zimpricecheck', fetchId: res.fetchId,
        qualityFlags: JSON.stringify(flags),
      }).onConflictDoNothing().run()
      written += row.rowsAffected
    }
    log(`  ${parsed.observedAt}: ${parsed.rates.map((r) => `${r.basis} ${r.rate}`).join(', ')}${inverted ? ' (informal range labelled upside down)' : ''}`)
  }

  return written
}
