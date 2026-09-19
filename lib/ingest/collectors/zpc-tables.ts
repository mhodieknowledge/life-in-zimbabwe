/**
 * ZimPriceCheck historical price tables.
 *
 * 319 dated tables exposed as clean JSON at /wp-json/zpc/v1/table/{id}.
 * Most carry item x retailer panels from the ZWL era (2020-21), which give
 * the platform genuine historical depth.
 *
 * Currency era matters here: these are ZWL prices from before the April 2024
 * redenomination. They are stored with currency ZWL and will never be
 * plotted on a continuous axis with ZiG values.
 */
import { fetchJson } from '../fetcher'
import { parseLooseDate, parseMoneyRange } from '../parse-html'
import { resolveItem } from '../items'
import { writeObservation } from '../write'
import { eraFor } from '../../currency'

type TableIndex = { id: number; title: { rendered: string }; modified: string }
type TableData = {
  id: number
  title: string
  columns: { id: string; label: string; type: string }[]
  rows: Record<string, string>[]
}

const INDEX_URL = 'https://zimpricecheck.com/wp-json/wp/v2/zpc_table?per_page=100&_fields=id,title,modified&orderby=id&order=asc'

/** Map a table title to one of our categories. Unmapped tables are skipped. */
/**
 * Some tables mix domains: the "Family Basket" series lists rent and
 * transport alongside groceries. Row-level names therefore override the
 * table-level category, so a rent row is not filed under food.
 */
export function categoriseRow(name: string, tableCategory: string): string {
  const n = name.toLowerCase()
  if (/\brent\b|accommodation|lodging/.test(n)) return 'housing'
  if (/\b(bus|kombi|commuter|taxi|transport fare)\b/.test(n)) return 'public-transport'
  if (/\b(electricity|zesa|kwh|units of power)\b/.test(n)) return 'electricity'
  if (/\bwater\b/.test(n) && !/bottled|mineral/.test(n)) return 'water'
  if (/\b(school fees|tuition|levy)\b/.test(n)) return 'education'
  if (/\b(medical|clinic|consultation)\b/.test(n)) return 'health'
  return tableCategory
}

export function categoriseTable(title: string): string | null {
  const t = title.toLowerCase()
  if (/grocer|supermarket|basket|koala|food|cooking oil|mealie|maize/.test(t)) return 'food-staples'
  if (/beef|chicken|pork|meat|fish/.test(t)) return 'food-protein'
  if (/vegetable|fruit|tomato|produce|mbare/.test(t)) return 'food-produce'
  if (/milk|dairy|cheese/.test(t)) return 'food-dairy'
  if (/fuel|petrol|diesel|paraffin/.test(t)) return 'fuel'
  if (/econet|netone|telecel|bundle|airtime|data|sms|voice/.test(t)) return 'mobile'
  if (/zol|fibroniks|wibroniks|telone|utande|internet|broadband/.test(t)) return 'internet'
  if (/electricity|zesa|tariff/.test(t)) return 'electricity'
  if (/stock feed|feed prices/.test(t)) return 'household-goods'
  if (/bank|card fees|charges/.test(t)) return 'financial'
  if (/beer|lager|whiskey|brandy|vodka|alcohol/.test(t)) return 'alcohol'
  return null
}

/**
 * Not every non-item column is a price.
 *
 * The "Family Basket" tables carry "Required Quantity" and "Total Amount"
 * columns alongside unit prices; ingesting those as prices produced values
 * like a cabbage costing 166 and a quantity of 6 recorded as money.
 */
export function isPriceColumn(label: string): boolean {
  const l = label.toLowerCase()
  if (/\b(quantity|qty|weight|size|units? required|change|variance|%|percent|rank|index no)\b/.test(l)) return false
  if (/\btotal\b/.test(l) && !/total price/.test(l)) return false
  return /price|cost|amount|fee|rate|tariff|charge|\$|usd|zwl|zig/.test(l) || /^(ok|picknpay|pick n pay|choppies|foodworld|tm|bonmarche|saimart)$/.test(l)
}

/** Retailer column ids seen in these tables. */
const RETAILER_COLUMNS: Record<string, string> = {
  ok: 'ok', picknpay: 'picknpay', 'pick-n-pay': 'picknpay', choppies: 'choppies',
  foodworld: 'foodworld', tm: 'tm', bonmarche: 'bonmarche', saimart: 'saimart',
}

export async function collectZpcTables(log: (s: string) => void): Promise<number> {
  let written = 0
  let tablesRead = 0
  let skippedUncategorised = 0

  for (let page = 1; page <= 4; page++) {
    const index = await fetchJson<TableIndex[]>(
      'zimpricecheck', `${INDEX_URL}&page=${page}`, { maxAgeMs: 24 * 60 * 60 * 1000 },
    )
    if (!index.data || !index.data.length) break

    for (const entry of index.data) {
      const title = entry.title.rendered.replace(/&#\d+;/g, "'")
      const categoryId = categoriseTable(title)
      if (!categoryId) { skippedUncategorised++; continue }

      // The observation date comes from the table title, which is how this
      // source dates its data. Without a date we cannot place the row in
      // time, so we skip rather than assume "today".
      const observedAt = parseLooseDate(title)
      if (!observedAt) { skippedUncategorised++; continue }

      const t = await fetchJson<TableData>(
        'zimpricecheck', `https://zimpricecheck.com/wp-json/zpc/v1/table/${entry.id}`,
        { maxAgeMs: 30 * 24 * 60 * 60 * 1000 },
      )
      if (!t.data?.rows?.length) continue
      tablesRead++

      const currency = eraFor(observedAt) === 'ZWL' ? 'ZWL' : 'ZWG'
      const cols = t.data.columns ?? []
      const itemCol = cols.find((c) => /item|product|description|name/i.test(c.label))?.id ?? cols[0]?.id
      if (!itemCol) continue

      const valueCols = cols.filter((c) => c.id !== itemCol && isPriceColumn(c.label))

      for (const row of t.data.rows) {
        // Cells arrive as strings in most tables but occasionally as numbers.
        const cell = (id: string): string => {
          const v = (row as Record<string, unknown>)[id]
          return v == null ? '' : String(v)
        }

        const rawName = cell(itemCol).trim()
        if (rawName.length < 2) continue

        for (const col of valueCols) {
          const raw = cell(col.id)
          const money = parseMoneyRange(raw)
          if (!money) continue

          const retailerId = RETAILER_COLUMNS[col.id.toLowerCase()] ?? null
          const rowCategory = categoriseRow(rawName, categoryId)
          try {
            const item = await resolveItem(rawName, rowCategory)
            const r = await writeObservation({
              itemId: item.id,
              categoryId: rowCategory,
              retailerId,
              valueMin: money.min,
              valueMax: money.max,
              // Column currency wins when the cell itself is unmarked.
              // Cell currency when stated, otherwise the era default.
              currency: money.currency ?? currency,
              rawUnit: 'each',
              rawQuantity: 1,
              canonicalUnit: item.canonicalUnit,
              observedAt,
              sourceId: 'zimpricecheck',
              sourceKind: 'aggregator',
              volatility: 'medium',
              method: 'api',
              fetchId: t.fetchId,
              note: retailerId ? null : `Column: ${col.label}`,
            })
            if (r.written) written++
          } catch {
            /* unresolvable item name — skip, never invent */
          }
        }
      }
    }
  }

  log(`  ${tablesRead} tables read, ${written} observations, ${skippedUncategorised} skipped (uncategorised or undated)`)
  return written
}
