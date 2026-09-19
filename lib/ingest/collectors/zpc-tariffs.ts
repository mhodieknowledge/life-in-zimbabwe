/**
 * ZESA / ZETDC electricity tariff collector.
 *
 * Stepped tariffs are structural, not a single price: the cost of a unit
 * depends on how many you have already used this month. We store the band
 * structure so the calculator integrates over it exactly, rather than
 * averaging it into a fiction.
 */
import { db, schema } from '../../db'
import { fetchJson } from '../fetcher'
import { parseBand, parsePriceCards } from './zpc-common'
import { parseMoneyRange } from '../parse-html'
import { eq } from 'drizzle-orm'

const URL = 'https://zimpricecheck.com/wp-json/wp/v2/price_updates/9870?_fields=id,title,modified,content'

type WpPage = { id: number; modified: string; content: { rendered: string }; title: { rendered: string } }

export type ParsedTariff = {
  asOf: string
  levyPct: number
  levyName: string | null
  bands: { seq: number; fromUnits: number; toUnits: number | null; unitPrice: number }[]
}

export function parseZesaTariff(html: string): ParsedTariff | null {
  const cards = parsePriceCards(html)
  const card = cards.find((c) => c.key === 'zesa' || /zesa|electricity/i.test(c.title))
  if (!card) return null

  const table = card.tables.find((t) => /stepped tariff|per kWh|consumption band/i.test(t.caption + t.headers.join(' ')))
  if (!table) return null

  // Prefer the base USD column; the levy is applied by the calculator so the
  // levy stays visible as its own line rather than being baked into the rate.
  const baseCol = table.headers.findIndex((h) => /price \(usd\)/i.test(h))
  const priceCol = baseCol >= 0 ? baseCol : 1

  const levyM = (card.tables.map((t) => t.headers.join(' ')).join(' ') + ' ' + (card.note ?? '')).match(/(\d+(?:\.\d+)?)\s*%\s*([A-Z]{2,5})/)
  const levyPct = levyM ? Number(levyM[1]) / 100 : 0
  const levyName = levyM ? levyM[2] : null

  const bands: ParsedTariff['bands'] = []
  let seq = 0
  for (const row of table.rows) {
    const band = parseBand(row[0])
    const money = parseMoneyRange(row[priceCol] ?? '')
    if (!band || !money) continue
    bands.push({ seq: seq++, fromUnits: band.from, toUnits: band.to, unitPrice: money.min })
  }

  if (!bands.length) return null
  return { asOf: card.asOf ?? new Date().toISOString().slice(0, 10), levyPct, levyName, bands }
}

export async function collectZesaTariff(log: (s: string) => void): Promise<number> {
  const res = await fetchJson<WpPage>('zimpricecheck', URL, { maxAgeMs: 12 * 60 * 60 * 1000 })
  if (!res.data) {
    log(`  zesa tariff fetch failed: ${res.error}`)
    return 0
  }

  const parsed = parseZesaTariff(res.data.content.rendered)
  if (!parsed) {
    log('  zesa tariff: structure not recognised — refusing to guess. No rows written.')
    return 0
  }

  const tariffId = `zetdc-domestic-${parsed.asOf}`
  const existing = await db.select().from(schema.tariffs).where(eq(schema.tariffs.id, tariffId)).get()
  if (existing) {
    log(`  zesa tariff ${parsed.asOf} already recorded (${parsed.bands.length} bands)`)
    return 0
  }

  await db.transaction(async (tx) => {
    // Close the previous open-ended tariff so history stays coherent.
    await tx.update(schema.tariffs)
      .set({ validTo: parsed.asOf })
      .where(eq(schema.tariffs.service, 'electricity'))
      .run()

    await tx.insert(schema.tariffs).values({
      id: tariffId,
      providerId: 'zetdc-r',
      service: 'electricity',
      name: 'ZETDC domestic stepped tariff',
      currency: 'USD',
      levyPct: parsed.levyPct,
      levyName: parsed.levyName,
      validFrom: parsed.asOf,
      validTo: null,
      sourceId: 'zimpricecheck',
      fetchId: res.fetchId,
      confidence: 0.9,
      notes:
        'ZERA-approved tariff for ZETDC domestic supply. Priced in USD per kWh with a levy applied on top of every band. Domestic customers are billed in ZiG at the prevailing rate; only exporters and large industrial users are billed directly in USD.',
    }).run()

    for (const b of parsed.bands) {
      await tx.insert(schema.tariffBands).values({
        tariffId, seq: b.seq, fromUnits: b.fromUnits, toUnits: b.toUnits, unitPrice: b.unitPrice,
      }).run()
    }
  })

  log(`  zesa tariff ${parsed.asOf}: ${parsed.bands.length} bands, levy ${(parsed.levyPct * 100).toFixed(0)}% ${parsed.levyName ?? ''}`)
  return parsed.bands.length + 1
}
