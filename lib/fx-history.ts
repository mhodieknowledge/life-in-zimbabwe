/**
 * Exchange-rate history, one currency at a time.
 *
 * Every basis is kept apart. The Reserve Bank's middle rate, its buying
 * and selling rates, the most a business may charge, the street's range
 * and the price of cash are six different numbers for the same dollar,
 * and a table that blended any two of them would be the one mistake
 * this page exists to prevent. A basis we do not collect for a currency
 * is absent from its table — never filled from another basis.
 */
import { unstable_cache } from 'next/cache'
import { and, eq, gte, isNull } from 'drizzle-orm'
import { db, schema } from './db'

export type FxQuote = 'ZWG' | 'ZAR' | 'BWP'

export const FX_QUOTES: { code: FxQuote; label: string; name: string; symbol: string }[] = [
  { code: 'ZWG', label: 'ZiG', name: 'Zimbabwe Gold', symbol: 'ZiG' },
  { code: 'ZAR', label: 'Rand', name: 'South African rand', symbol: 'R' },
  { code: 'BWP', label: 'Pula', name: 'Botswana pula', symbol: 'P' },
]

/** The columns a table can have, in reading order. */
export type FxColumn = 'mid' | 'bid' | 'ask' | 'interbank' | 'informalLow' | 'informalHigh' | 'cash'

const BASIS_TO_COLUMN: Record<string, FxColumn> = {
  official: 'mid',
  official_bid: 'bid',
  official_ask: 'ask',
  interbank_max: 'interbank',
  informal_low: 'informalLow',
  informal_high: 'informalHigh',
  cash: 'cash',
}

export type FxRow = { date: string } & Partial<Record<FxColumn, number>>

export type FxHistory = {
  quote: FxQuote
  /** Newest first. */
  rows: FxRow[]
  /** Which columns this currency has any figure for. */
  columns: FxColumn[]
  /** The most recent value in each column, with its own date. */
  latest: Partial<Record<FxColumn, { value: number; date: string; previous: number | null }>>
  first: string | null
}

/**
 * Where two sources give the official rate for one day, which one wins.
 *
 * The Reserve Bank mirror carries the bank's own figure with its bid and
 * ask; the others are corroboration. Taking the mirror first means the
 * middle rate and its spread on any day come from the same publication.
 */
const OFFICIAL_PREFERENCE = ['inasi', 'zimpricecheck', 'er-api']

async function load(quote: FxQuote, since: string | null): Promise<FxHistory> {
  const rows = await db
    .select({
      basis: schema.exchangeRates.basis,
      rate: schema.exchangeRates.rate,
      at: schema.exchangeRates.observedAt,
      source: schema.exchangeRates.sourceId,
    })
    .from(schema.exchangeRates)
    .where(and(
      eq(schema.exchangeRates.base, 'USD'),
      eq(schema.exchangeRates.quote, quote),
      isNull(schema.exchangeRates.retailerId),
      ...(since ? [gte(schema.exchangeRates.observedAt, since)] : []),
    ))
    .all()

  const byDate = new Map<string, FxRow>()
  const officialFrom = new Map<string, number>()

  for (const r of rows) {
    const col = BASIS_TO_COLUMN[r.basis]
    if (!col) continue
    const date = r.at.slice(0, 10)
    const row = byDate.get(date) ?? { date }

    if (col === 'mid') {
      const rank = OFFICIAL_PREFERENCE.indexOf(r.source)
      const have = officialFrom.get(date)
      const mine = rank < 0 ? 99 : rank
      if (have != null && have <= mine) continue
      officialFrom.set(date, mine)
    } else if (row[col] != null) {
      /* One reading per basis per day. Where a source published twice,
         the higher is kept — the same rule the home page uses for the
         official rate, so the two never disagree about a date. */
      row[col] = Math.max(row[col] as number, r.rate)
      byDate.set(date, row)
      continue
    }
    row[col] = r.rate
    byDate.set(date, row)
  }

  const out = [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : -1))

  const ORDER: FxColumn[] = ['mid', 'bid', 'ask', 'interbank', 'informalLow', 'informalHigh', 'cash']
  const columns = ORDER.filter((c) => out.some((r) => r[c] != null))

  const latest: FxHistory['latest'] = {}
  for (const c of columns) {
    const held = out.filter((r) => r[c] != null)
    if (!held.length) continue
    const [now, before] = held
    latest[c] = { value: now[c] as number, date: now.date, previous: before ? (before[c] as number) : null }
  }

  return { quote, rows: out, columns, latest, first: out.length ? out[out.length - 1].date : null }
}

export const fxHistory = unstable_cache(load, ['v1', 'fx:history'], { revalidate: 21600, tags: ['home'] })

export const COLUMN_LABEL: Record<FxColumn, string> = {
  mid: 'Mid',
  bid: 'Buying',
  ask: 'Selling',
  interbank: 'Business max',
  informalLow: 'Informal low',
  informalHigh: 'Informal high',
  cash: 'Cash',
}

/**
 * The street's range, read as a range.
 *
 * ZimPriceCheck has on several dates labelled its informal pair upside
 * down — "lowest" 38, "highest" 35. The database keeps the pair exactly
 * as published, with a flag. A reader is shown the lower of the two as
 * the low and the higher as the high, because that is plainly what the
 * page meant and the figures themselves are unchanged.
 */
export function informalRange(row: FxRow): { low: number; high: number } | null {
  const a = row.informalLow
  const b = row.informalHigh
  if (a == null && b == null) return null
  if (a == null || b == null) {
    const v = (a ?? b) as number
    return { low: v, high: v }
  }
  return { low: Math.min(a, b), high: Math.max(a, b) }
}
