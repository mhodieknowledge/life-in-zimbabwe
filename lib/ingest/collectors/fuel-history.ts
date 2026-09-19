/**
 * Fuel price history.
 *
 * Two sources with different strengths:
 *  - ZimPriceCheck publishes recent ZERA changes and is current;
 *  - Techzim embeds a 27-month monthly series but its "current" block was
 *    six months stale when verified (18 Mar 2026 vs 18 Sep 2026).
 *
 * We take the long series from Techzim and the recent points from
 * ZimPriceCheck, and let `observedAt` — not collection time — carry the
 * truth about how old each point is.
 */
import { fetchJson, politeFetch } from '../fetcher'
import { parsePriceCards } from './zpc-common'
import { extractJsLiteral, parseJsLiteral, parseLooseDate, parseMoneyRange } from '../parse-html'
import { resolveItem } from '../items'
import { writeObservation } from '../write'

type WpPage = { id: number; modified: string; content: { rendered: string } }

const ZPC_URL = 'https://zimpricecheck.com/wp-json/wp/v2/price_updates/5321?_fields=id,modified,content'
const TECHZIM_URL = 'https://tools.techzim.co.zw/fuel-prices/'

type TechzimPoint = { d: string; p: number; di: number }

export function parseTechzimHistory(html: string): TechzimPoint[] {
  const lit = extractJsLiteral(html, 'HISTORY')
  if (!lit) return []
  return parseJsLiteral<TechzimPoint[]>(lit) ?? []
}

export function parseTechzimCurrent(html: string): { date: string; petrol: number; diesel: number } | null {
  const lit = extractJsLiteral(html, 'CURRENT')
  if (!lit) return null
  const cur = parseJsLiteral<{ date: string; petrol: { usd: number }; diesel: { usd: number } }>(lit)
  if (!cur) return null
  const iso = parseLooseDate(cur.date)
  if (!iso) return null
  return { date: iso, petrol: cur.petrol.usd, diesel: cur.diesel.usd }
}

export async function collectFuelHistory(log: (s: string) => void): Promise<number> {
  let written = 0

  const petrol = await resolveItem('Petrol', 'fuel', 'litre')
  const diesel = await resolveItem('Diesel', 'fuel', 'litre')

  // 1. Techzim monthly series.
  const tz = await politeFetch('techzim', TECHZIM_URL, { maxAgeMs: 24 * 60 * 60 * 1000 })
  if (tz.ok) {
    const history = parseTechzimHistory(tz.body)
    for (const pt of history) {
      const iso = parseLooseDate(pt.d)
      if (!iso) continue
      for (const [item, value] of [[petrol, pt.p], [diesel, pt.di]] as const) {
        const r = await writeObservation({
          itemId: item.id, categoryId: 'fuel', valueMin: value, valueMax: value,
          currency: 'USD', rawUnit: 'litre', rawQuantity: 1, canonicalUnit: 'l',
          quantityIsCanonical: true, observedAt: iso,
          sourceId: 'techzim', sourceKind: 'aggregator', volatility: 'medium',
          method: 'scrape', fetchId: tz.fetchId,
          note: 'Monthly ZERA pump price, from the Techzim fuel series.',
        })
        if (r.written) written++
      }
    }
    log(`  techzim: ${history.length} monthly points`)

    const cur = parseTechzimCurrent(tz.body)
    if (cur) {
      const ageDays = Math.round((Date.now() - new Date(cur.date).getTime()) / 86_400_000)
      log(`  techzim current block dated ${cur.date} (${ageDays} days old) — recorded at its true observation date, not as today's price`)
    }
  } else {
    log(`  techzim fetch failed: ${tz.error}`)
  }

  // 2. ZimPriceCheck recent ZERA changes.
  const zpc = await fetchJson<WpPage>('zimpricecheck', ZPC_URL, { maxAgeMs: 6 * 60 * 60 * 1000 })
  if (zpc.data) {
    const card = parsePriceCards(zpc.data.content.rendered).find((c) => c.key === 'fuel_history')
    if (card) {
      for (const t of card.tables) {
        const petrolCol = t.headers.findIndex((h) => /petrol \(usd\)/i.test(h))
        const dieselCol = t.headers.findIndex((h) => /diesel \(usd\)/i.test(h))
        for (const row of t.rows) {
          const iso = parseLooseDate(row[0])
          if (!iso) continue
          for (const [item, col] of [[petrol, petrolCol], [diesel, dieselCol]] as const) {
            if (col < 0) continue
            const money = parseMoneyRange(row[col] ?? '')
            if (!money) continue
            const r = await writeObservation({
              itemId: item.id, categoryId: 'fuel', valueMin: money.min, valueMax: money.max,
              currency: 'USD', rawUnit: 'litre', rawQuantity: 1, canonicalUnit: 'l',
              quantityIsCanonical: true, observedAt: iso,
              sourceId: 'zimpricecheck', sourceKind: 'aggregator', volatility: 'medium',
              method: 'scrape', fetchId: zpc.fetchId,
              note: 'ZERA ceiling price change.',
            })
            if (r.written) written++
          }
        }
      }
      log(`  zimpricecheck: recent ZERA changes ingested`)
    }
  }

  return written
}
