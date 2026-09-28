/**
 * Exchange rate collector.
 *
 * Collects all rate bases, not just the official one. The spread between
 * them is the product's central insight, so a collector that captured only
 * the RBZ rate would be collecting the least useful number.
 *
 * RBZ's own site is behind a Radware bot manager (verified 2026-09-18), so
 * the official rate is taken from ZimPriceCheck and independently
 * corroborated against open.er-api.com.
 */
import { db, schema } from '../../db'
import { fetchJson, politeFetch } from '../fetcher'
import { decodeEntities, stripTags } from '../parse-html'
import type { RateBasis } from '../../currency'

const ZPC_FX_URL = 'https://zimpricecheck.com/wp-json/wp/v2/price_updates/5325?_fields=id,title,modified,content'
const ER_API_URL = 'https://open.er-api.com/v6/latest/USD'

type WpPage = { id: number; modified: string; content: { rendered: string }; title: { rendered: string } }

export type CollectedRate = {
  basis: RateBasis
  rate: number
  retailerId?: string
  sourceId: string
  fetchId: number | null
  observedAt: string
}

const RETAILER_ALIASES: Record<string, string> = {
  'ok supermarket': 'ok',
  ok: 'ok',
  'pick n pay': 'picknpay',
  'pick n pay zimbabwe': 'picknpay',
  'sai mart': 'saimart',
  'liquid home': 'liquid',
  choppies: 'choppies',
  'bon marche': 'bonmarche',
}

export function parseZpcRates(html: string): { rates: Omit<CollectedRate, 'sourceId' | 'fetchId' | 'observedAt'>[]; observedAt: string | null } {
  const text = stripTags(html)
  const rates: Omit<CollectedRate, 'sourceId' | 'fetchId' | 'observedAt'>[] = []

  const dateMatch = text.match(/rates on (\d{1,2} [A-Za-z]+ \d{4})/i)
  let observedAt: string | null = null
  if (dateMatch) {
    const d = new Date(dateMatch[1] + ' UTC')
    if (!Number.isNaN(d.getTime())) observedAt = d.toISOString().slice(0, 10)
  }

  const num = (s: string) => Number(s.replace(/,/g, ''))

  const official = text.match(/1 USD to ZiG \(Official\)\s*ZiG\s*([\d,.]+)/i)
  if (official) rates.push({ basis: 'official', rate: num(official[1]) })

  const maxBiz = text.match(/Maximum rate businesses can use\s*ZiG\s*([\d,.]+)/i)
  if (maxBiz) rates.push({ basis: 'interbank_max', rate: num(maxBiz[1]) })

  const low = text.match(/lowest informal-sector rate\s*ZiG\s*([\d,.]+)/i)
  if (low) rates.push({ basis: 'informal_low', rate: num(low[1]) })

  const high = text.match(/highest informal-sector rate\s*ZiG\s*([\d,.]+)/i)
  if (high) rates.push({ basis: 'informal_high', rate: num(high[1]) })

  const cash = text.match(/1 USD to ZiG cash rate\s*ZiG\s*([\d,.]+)/i)
  if (cash) rates.push({ basis: 'cash', rate: num(cash[1]) })

  // Retailer till rates, listed as "<Business> <rate> ZiG".
  const bizSection = text.match(/Business \/ retail rates([\s\S]{0,600}?)(Cross rates|$)/i)
  if (bizSection) {
    for (const m of bizSection[1].matchAll(/([A-Za-z][A-Za-z '&-]{2,30}?)\s+([\d]+(?:\.\d+)?)\s*ZiG/g)) {
      const key = decodeEntities(m[1]).trim().toLowerCase()
      const retailerId = RETAILER_ALIASES[key]
      if (retailerId) rates.push({ basis: 'retailer', rate: Number(m[2]), retailerId })
    }
  }

  return { rates, observedAt }
}

export async function collectExchangeRates(log: (s: string) => void): Promise<number> {
  const today = new Date().toISOString().slice(0, 10)
  let written = 0

  // 1. ZimPriceCheck — all bases including informal, cash and retailer.
  const zpc = await fetchJson<WpPage>('zimpricecheck', ZPC_FX_URL, { maxAgeMs: 30 * 60 * 1000 })
  if (zpc.data) {
    const { rates, observedAt } = parseZpcRates(zpc.data.content.rendered)
    const at = observedAt ?? today
    log(`  zimpricecheck: parsed ${rates.length} rate bases (observed ${at})`)

    // Detect the label inconsistency present in the source and attach it to
    // the affected rows. We record what the source published and flag it; we
    // do not silently "fix" a source.
    const lo = rates.find((r) => r.basis === 'informal_low')?.rate
    const hi = rates.find((r) => r.basis === 'informal_high')?.rate
    const informalInverted = lo != null && hi != null && lo > hi
    if (informalInverted) {
      log(`  ⚠ source inconsistency: informal_low (${lo}) > informal_high (${hi}) — ingested as published and flagged`)
    }

    for (const r of rates) {
      const flags =
        informalInverted && (r.basis === 'informal_low' || r.basis === 'informal_high')
          ? JSON.stringify([
              {
                code: 'label_inconsistent',
                severity: 'severe',
                message: `Source lists the lowest informal rate (${lo}) above the highest (${hi}). Recorded exactly as published and excluded from aggregates pending review.`,
              },
            ])
          : null

      const res = await db
        .insert(schema.exchangeRates)
        .values({
          base: 'USD', quote: 'ZWG', basis: r.basis, retailerId: r.retailerId ?? null,
          rate: r.rate, observedAt: at, sourceId: 'zimpricecheck', fetchId: zpc.fetchId,
          qualityFlags: flags,
        })
        .onConflictDoNothing()
        .run()
      written += res.rowsAffected
    }
  } else {
    log(`  zimpricecheck FX failed: ${zpc.error}`)
  }

  // 2. Independent corroboration of the official rate only.
  const er = await fetchJson<{ rates: Record<string, number>; time_last_update_utc: string }>(
    'er-api', ER_API_URL, { maxAgeMs: 6 * 60 * 60 * 1000, skipRobots: false },
  )
  if (er.data?.rates?.ZWG) {
    const at = new Date(er.data.time_last_update_utc).toISOString().slice(0, 10)
    const res = await db
      .insert(schema.exchangeRates)
      .values({
        base: 'USD', quote: 'ZWG', basis: 'official', rate: er.data.rates.ZWG,
        observedAt: at, sourceId: 'er-api', fetchId: er.fetchId,
        qualityFlags: JSON.stringify([{ code: 'corroboration', severity: 'info', message: 'Independent corroboration of the official rate. This source does not observe informal or cash rates.' }]),
      })
      .onConflictDoNothing()
      .run()
    written += res.rowsAffected
    log(`  er-api: official USD/ZWG ${er.data.rates.ZWG} (${at})`)
  } else {
    log(`  er-api failed: ${er.error}`)
  }

  written += await collectInasiRates(log)

  return written
}

/**
 * The official rate, from the Reserve Bank, by way of a mirror.
 *
 * rbz.co.zw sits behind a Radware challenge page, so the central bank's
 * own numbers cannot be read directly. This endpoint republishes them —
 * the daily middle rate with its bid and ask, carrying the RBZ date each
 * figure was actually set on, which matters because the bank publishes on
 * working days and the rate stands over a weekend.
 *
 * It also carries rand and pula, the two currencies Zimbabweans price
 * imports and cross-border trips in, and about nine months of history, so
 * one call backfills a series rather than adding a single point.
 */
const INASI_RATES_URL =
  process.env.INASI_RATES_URL?.trim() || 'https://inasi-exchange-rates.inasidev.workers.dev/rates'

type InasiLeg = { rate?: number; bid?: number; ask?: number; source?: string }
type InasiDay = { date?: string; base?: string } & Record<string, InasiLeg | string | undefined>
type InasiPayload = { success?: boolean; count?: number; rates?: InasiDay[] }

/** Currencies to take. Anything else in the payload is ignored. */
const INASI_QUOTES = ['ZWG', 'ZAR', 'BWP'] as const

export async function collectInasiRates(log: (s: string) => void): Promise<number> {
  const res = await fetchJson<InasiPayload>('inasi', INASI_RATES_URL, { maxAgeMs: 60 * 60 * 1000 })
  if (!res.data?.rates?.length) {
    log(`  inasi rates: nothing returned — ${res.error ?? 'empty payload'}`)
    return 0
  }

  let written = 0
  let skipped = 0
  const history: (typeof schema.exchangeRates.$inferInsert)[] = []

  for (const day of res.data.rates) {
    const at = typeof day.date === 'string' ? day.date.slice(0, 10) : null
    if (!at || !/^\d{4}-\d{2}-\d{2}$/.test(at)) { skipped++; continue }

    for (const quote of INASI_QUOTES) {
      const leg = day[quote]
      if (!leg || typeof leg === 'string') continue
      const rate = Number(leg.rate)
      if (!Number.isFinite(rate) || rate <= 0) { skipped++; continue }

      /* The bank's own date, not the date this feed republished it on.
         Without it a Monday reading looks like a fresh Monday rate when
         it is Friday's still standing. */
      const note = typeof leg.source === 'string' && leg.source ? leg.source : null

      const rows: { basis: string; rate: number }[] = [{ basis: 'official', rate }]
      /* Bid and ask are the band banks may actually deal inside, which is
         what a reader changing money meets. Only ZWG carries them. */
      if (Number.isFinite(Number(leg.bid)) && Number(leg.bid) > 0) rows.push({ basis: 'official_bid', rate: Number(leg.bid) })
      if (Number.isFinite(Number(leg.ask)) && Number(leg.ask) > 0) rows.push({ basis: 'official_ask', rate: Number(leg.ask) })

      for (const r of rows) {
        history.push({
          base: 'USD', quote, basis: r.basis, rate: r.rate,
          observedAt: at, sourceId: 'inasi', fetchId: res.fetchId,
          qualityFlags: note
            ? JSON.stringify([{ code: 'restated_source', severity: 'info', message: note }])
            : null,
        })
      }
    }
  }

  /* The whole history comes back every time, so it goes in as a few
     multi-row inserts rather than thirteen hundred single ones; the
     unique index drops the days already held. */
  for (let i = 0; i < history.length; i += 200) {
    const ins = await db.insert(schema.exchangeRates).values(history.slice(i, i + 200)).onConflictDoNothing().run()
    written += ins.rowsAffected
  }

  log(`  inasi rates: ${written} written from ${res.data.rates.length} days (${skipped} skipped)`)
  return written
}

/** Exposed for the RBZ-unavailable note shown in the public source catalogue. */
export async function probeRbz(log: (s: string) => void): Promise<void> {
  const res = await politeFetch('zimstat', 'https://www.rbz.co.zw/', { maxAgeMs: 24 * 60 * 60 * 1000 })
  if (!res.ok || /perfdrive|validate\.perfdrive/i.test(res.body)) {
    log('  rbz.co.zw: unavailable to automated collection (bot protection). Official rate sourced indirectly and corroborated.')
  }
}
