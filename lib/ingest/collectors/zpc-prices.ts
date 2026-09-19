/**
 * ZimPriceCheck live price pages.
 *
 * Each page is a declarative target: which WordPress page, which category
 * the rows belong to, and how to read the table. Adding a domain is a data
 * change here, not new parsing code.
 */
import { fetchJson } from '../fetcher'
import { parsePriceCards, parseUnit, type PriceTable } from './zpc-common'
import { parseMoneyRange } from '../parse-html'
import { resolveItem } from '../items'
import { writeObservation } from '../write'
import type { Volatility } from '../../quality'
import { db, schema as dbSchema } from '../../db'
import { eq } from 'drizzle-orm'

type WpPage = { id: number; modified: string; content: { rendered: string }; title: { rendered: string } }

export type PriceTarget = {
  pageId: number
  label: string
  categoryId: string
  volatility: Volatility
  locationId?: string
  retailerId?: string
  /** Restrict to specific price cards by their data-zpc-price-key. */
  matchCardKey?: RegExp
  /** Choose the table(s) on the page that carry prices. */
  matchCaption?: RegExp
  /** Column holding the item name. */
  itemCol?: number
  /** Column holding the unit, if separate. */
  unitCol?: number
  /** Preferred currency column header pattern. */
  preferCurrency?: RegExp
  /** Unit these prices are quoted per, when the table does not say. */
  unitPer?: 'kg' | 'l' | 'count'
  /**
   * For tables describing ONE product whose rows are price variants rather
   * than different products — the LP gas table lists "ZERA maximum price"
   * and "black market price" for the same commodity. Without this, the
   * price-type label becomes the item name.
   */
  singleItem?: string
}

export const PRICE_TARGETS: PriceTarget[] = [
  {
    pageId: 5281, label: 'Mbare Musika produce', categoryId: 'food-produce', volatility: 'high',
    locationId: 'mbare-musika', retailerId: 'mbare',
    matchCaption: /fruit, vegetable|produce/i, itemCol: 0, unitCol: 1, preferCurrency: /USD/i,
  },
  {
    // The page also carries a `fuel_history` card, collected separately as a
    // time series so its date column is not mistaken for product names.
    pageId: 5321, label: 'Fuel prices', categoryId: 'fuel', volatility: 'medium',
    matchCardKey: /^fuel$/, preferCurrency: /USD/i, unitPer: 'l',
  },
  {
    pageId: 18785, label: 'LP gas prices', categoryId: 'gas', volatility: 'medium',
    preferCurrency: /USD/i, unitPer: 'kg', singleItem: 'LP Gas',
  },
  {
    pageId: 9518, label: 'Alcoholic drinks', categoryId: 'alcohol', volatility: 'medium',
    preferCurrency: /USD/i,
  },

  // Statutory fees and charges. These are gazetted, change rarely, and are
  // a real recurring household cost that a groceries-only view misses
  // entirely — licences, tolls, certificates and fines.
  {
    pageId: 10696, label: 'ZINARA toll fees', categoryId: 'transport', volatility: 'static',
    retailerId: 'zinara', preferCurrency: /USD/i,
  },
  {
    pageId: 19593, label: 'Vehicle licence fees', categoryId: 'vehicle-costs', volatility: 'static',
    retailerId: 'zinara', preferCurrency: /USD/i,
  },
  {
    pageId: 17121, label: 'CVR vehicle registration fees', categoryId: 'vehicle-costs', volatility: 'static',
    retailerId: 'gov', preferCurrency: /USD/i,
  },
  {
    pageId: 10972, label: 'VID inspection fees', categoryId: 'vehicle-costs', volatility: 'static',
    retailerId: 'gov', preferCurrency: /Fee/i,
  },
  {
    pageId: 6341, label: 'Passport & certificate fees', categoryId: 'government-fees', volatility: 'static',
    retailerId: 'gov', preferCurrency: /USD/i,
  },
  {
    pageId: 19532, label: 'National ID fees', categoryId: 'government-fees', volatility: 'static',
    retailerId: 'gov', preferCurrency: /USD/i,
  },
  {
    pageId: 11445, label: 'ZBC licence fees', categoryId: 'government-fees', volatility: 'static',
    retailerId: 'gov', preferCurrency: /Current/i,
  },
  {
    pageId: 18797, label: 'Traffic fines', categoryId: 'government-fees', volatility: 'static',
    retailerId: 'gov', preferCurrency: /USD/i,
  },
  {
    pageId: 8965, label: 'Econet bundles', categoryId: 'mobile', volatility: 'low',
    retailerId: 'econet', preferCurrency: /Price/i,
  },
]

/** True when a cell is a date label rather than a product name. */
export function looksLikeDate(s: string): boolean {
  const t = s.trim()
  if (/^\d{1,2}\s+[A-Za-z]{3,}\.?\s+\d{4}$/.test(t)) return true
  if (/^[A-Za-z]{3,}\.?\s+\d{1,2},?\s+\d{4}$/.test(t)) return true
  if (/^[A-Za-z]{3,}\.?\s+\d{4}$/.test(t)) return true
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return true
  return false
}

function pickPriceColumn(t: PriceTable, prefer?: RegExp): { col: number; currency: string } | null {
  const headers = t.headers.length ? t.headers : (t.rows[0] ?? [])
  let best = -1
  let currency = 'USD'

  headers.forEach((h, i) => {
    const isPrice = /price|cost|amount|fee|rate|tariff/i.test(h)
    if (!isPrice) return
    const isPreferred = prefer ? prefer.test(h) : true
    if (best === -1 || isPreferred) {
      if (best === -1 || isPreferred) {
        best = i
        currency = /zig|zwg/i.test(h) ? 'ZWG' : 'USD'
      }
    }
  })

  if (best === -1) {
    // Fall back to the first column whose cells parse as money.
    for (let i = 1; i < (t.rows[0]?.length ?? 0); i++) {
      if (t.rows.slice(0, 3).every((r) => parseMoneyRange(r[i] ?? ''))) {
        const m = parseMoneyRange(t.rows[0][i])
        return { col: i, currency: m?.currency ?? 'USD' }
      }
    }
    return null
  }
  return { col: best, currency }
}

const domainCache = new Map<string, string | null>()
async function domainFor(categoryId: string): Promise<string | null> {
  if (!domainCache.has(categoryId)) {
    const c = await db.select().from(dbSchema.categories).where(eq(dbSchema.categories.id, categoryId)).get()
    domainCache.set(categoryId, c?.domain ?? null)
  }
  return domainCache.get(categoryId) ?? null
}

export async function collectPriceTarget(target: PriceTarget, log: (s: string) => void): Promise<number> {
  const url = `https://zimpricecheck.com/wp-json/wp/v2/price_updates/${target.pageId}?_fields=id,title,modified,content`
  const res = await fetchJson<WpPage>('zimpricecheck', url, { maxAgeMs: 6 * 60 * 60 * 1000 })
  if (!res.data) {
    log(`  ${target.label}: fetch failed — ${res.error}`)
    return 0
  }

  const cards = parsePriceCards(res.data.content.rendered)
  if (!cards.length) {
    log(`  ${target.label}: no price cards found — structure may have changed. Nothing written.`)
    return 0
  }

  let written = 0
  let skipped = 0
  let flagged = 0

  for (const card of cards) {
    if (target.matchCardKey && !target.matchCardKey.test(card.key)) continue
    const tables = target.matchCaption
      ? card.tables.filter((t) => target.matchCaption!.test(t.caption) || target.matchCaption!.test(card.title))
      : card.tables
    const observedAt = card.asOf ?? res.data.modified.slice(0, 10)

    for (const t of tables) {
      const price = pickPriceColumn(t, target.preferCurrency)
      if (!price) { skipped++; continue }

      const itemCol = target.itemCol ?? 0

      for (const row of t.rows) {
        const rawName = row[itemCol]
        if (!rawName || rawName.length < 2) continue
        // A price-history table keys its rows on a date rather than a
        // product. Those rows are a time series, not observations of an
        // item called "17 September 2026".
        if (looksLikeDate(rawName)) { skipped++; continue }
        const money = parseMoneyRange(row[price.col] ?? '')
        if (!money) continue

        const unitCell = target.unitCol != null ? row[target.unitCol] ?? '' : ''
        const parsedUnit = unitCell
          ? parseUnit(unitCell)
          : { unit: 'each', quantity: 1, explicit: false, baseUnit: 'count' as const }
        const { quantity, explicit } = parsedUnit
        const unit = target.unitPer && !unitCell ? target.unitPer : parsedUnit.unit
        const baseUnit = target.unitPer ?? parsedUnit.baseUnit

        try {
          const item = await resolveItem(target.singleItem ?? rawName, target.categoryId, unit)
          const r = await writeObservation({
            itemId: item.id,
            categoryId: target.categoryId,
            retailerId: target.retailerId ?? null,
            locationId: target.locationId ?? null,
            valueMin: money.min,
            valueMax: money.max,
            currency: money.currency ?? price.currency,
            rawUnit: unit,
            rawQuantity: quantity,
            canonicalUnit: item.canonicalUnit,
            quantityIsCanonical: explicit || (target.unitPer != null && !unitCell),
            observedUnit: baseUnit,
            observedAt,
            sourceId: 'zimpricecheck',
            sourceKind: 'aggregator',
            volatility: target.volatility,
            method: 'scrape',
            domain: await domainFor(target.categoryId),
            fetchId: res.fetchId,
            note: target.singleItem
              ? rawName
              : unitCell
                ? `Sold by ${unitCell}`
                : null,
          })
          if (r.written) written++
          else skipped++
          if (r.flags.length) flagged++
        } catch {
          skipped++
        }
      }
    }
  }

  log(`  ${target.label}: ${written} written, ${skipped} skipped/duplicate, ${flagged} flagged`)
  return written
}

export async function collectZpcPrices(log: (s: string) => void): Promise<number> {
  let total = 0
  for (const t of PRICE_TARGETS) total += await collectPriceTarget(t, log)
  return total
}
