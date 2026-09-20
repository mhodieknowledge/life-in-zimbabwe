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
  /**
   * Take EVERY retailer column, not one.
   *
   * The supermarket tables carry one column per shop — OK, Pick N Pay,
   * Choppies, FoodWorld, tuckshops — which is the whole point of them.
   * Collecting a single column throws away the comparison and makes the
   * result depend on which shop happened to be first. Each cell becomes
   * its own observation against that retailer, and the median across shops
   * becomes the price the platform reports.
   */
  retailerColumns?: boolean
}

/**
 * Column headers to retailer ids.
 *
 * A header we do not recognise still yields observations — it is a real
 * price from a real shop — but against no retailer, so the row is not
 * silently dropped for want of a mapping.
 */
const RETAILER_PATTERNS: { re: RegExp; id: string }[] = [
  { re: /pick\s*n\s*pay|picknpay/i, id: 'picknpay' },
  { re: /\btm\b/i, id: 'tm' },
  { re: /choppies/i, id: 'choppies' },
  { re: /food\s*world/i, id: 'foodworld' },
  { re: /bon\s*march/i, id: 'bonmarche' },
  { re: /sai\s*mart/i, id: 'saimart' },
  { re: /\bok\b/i, id: 'ok' },
  /* Tuckshops are informal shops with no chain behind them. They are a
     real and much cheaper price channel, so the observation is kept, but
     against no retailer id because there is no single shop to name. */
]

/** Every column that looks like a shop's prices, with its currency. */
function retailerColumns(t: PriceTable): { col: number; currency: string; retailerId: string | null; label: string }[] {
  const headers = t.headers.length ? t.headers : (t.rows[0] ?? [])
  const out: { col: number; currency: string; retailerId: string | null; label: string }[] = []

  headers.forEach((h, i) => {
    if (i === 0) return
    // A column earns inclusion by having money in it, not by its title.
    const sample = t.rows.slice(0, 6).map((r) => r[i] ?? '')
    const moneyCells = sample.filter((c) => parseMoneyRange(c)).length
    if (moneyCells === 0) return

    const match = RETAILER_PATTERNS.find((p) => p.re.test(h))
    out.push({
      col: i,
      currency: /zig|zwg/i.test(h) ? 'ZWG' : 'USD',
      retailerId: match?.id ?? null,
      label: h.trim(),
    })
  })

  return out
}

export const PRICE_TARGETS: PriceTarget[] = [
  {
    /* The supermarket basket. This is the page that fills mealie meal,
       bread, cooking oil, sugar, rice, beans, milk and eggs — every staple
       the basket previously could not price, across five shops. */
    pageId: 4887, label: 'Supermarket groceries', categoryId: 'food-staples', volatility: 'medium',
    retailerColumns: true,
  },
  {
    pageId: 5286, label: 'Chicken & poultry', categoryId: 'food-protein', volatility: 'medium',
    retailerColumns: true,
  },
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
  /* ZINARA's toll table is NOT taken from here any more. The aggregator's
     copy carries only the vehicle class as the row name, so it arrived as
     items called "Buses" and "Minibuses" — which then read on the page as
     bus fares rather than what they are, tolls. gov-bills.ts reads
     ZINARA's own schedule, which labels the road as well as the class. */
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

/**
 * Pull a pack size out of a product name.
 *
 * The supermarket tables put the size in the name — "Mealie-meal (10kg)",
 * "Milk (1 litre)", "Bread Bakers Inn (Loaf)" — rather than in a column.
 * Without this every row lands as one nameless "each", so a 10 kg bag of
 * mealie meal and a single loaf are priced as the same thing, and the
 * basket cannot resolve either.
 *
 * Returns the name with the size removed, so "Mealie-meal (10kg)" and
 * "Mealie-meal (5kg)" resolve to one item at different quantities.
 */
export function splitPackSize(raw: string): { name: string; sizeCell: string | null } {
  const m = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/)
  if (!m) return { name: raw.trim(), sizeCell: null }

  const [, name, inner] = m
  /* Only treat the bracket as a size when it looks like one. "(Loaf)" and
     "(30/Crate)" are sizes; "(Pack of 10)" is too, but a bracket holding a
     brand or a flavour is part of the name. */
  const looksLikeSize = /\d/.test(inner) || /^(loaf|each|bunch|bottle|tin|can|pack|crate|dozen|bar|roll|bag)s?$/i.test(inner.trim())
  if (!looksLikeSize) return { name: raw.trim(), sizeCell: null }

  return { name: name.trim() || raw.trim(), sizeCell: inner.trim() }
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
      /* A supermarket table has one column per shop. Each becomes its own
         observation so the platform can report the spread across shops
         rather than whichever column came first. */
      const columns = target.retailerColumns
        ? retailerColumns(t)
        : (() => {
            const one = pickPriceColumn(t, target.preferCurrency)
            return one ? [{ ...one, retailerId: target.retailerId ?? null, label: '' }] : []
          })()

      if (!columns.length) { skipped++; continue }

      const itemCol = target.itemCol ?? 0

      for (const price of columns) {
      for (const row of t.rows) {
        const rawCell = row[itemCol]
        if (!rawCell || rawCell.length < 2) continue
        /* The size lives inside the name on these pages. */
        const split = splitPackSize(rawCell)
        const rawName = split.name
        // A price-history table keys its rows on a date rather than a
        // product. Those rows are a time series, not observations of an
        // item called "17 September 2026".
        if (looksLikeDate(rawName)) { skipped++; continue }
        const money = parseMoneyRange(row[price.col] ?? '')
        if (!money) continue

        const unitCell = target.unitCol != null
          ? row[target.unitCol] ?? ''
          : split.sizeCell ?? ''
        const parsedUnit = unitCell
          ? parseUnit(unitCell)
          : { unit: 'each', quantity: 1, explicit: false, baseUnit: 'count' as const }
        /* A loaf, a crate or a bunch is one countable thing sold at that
           price. Left unnormalised its unit stays "loaf", which no caller
           asking for a count can match, so bread and eggs drop out of the
           basket despite being priced. */
        const isCountable = (target.unitPer ?? parsedUnit.baseUnit) === 'count'
        const quantity = isCountable ? 1 : parsedUnit.quantity
        const explicit = isCountable ? true : parsedUnit.explicit
        const unit = target.unitPer && !unitCell ? target.unitPer : parsedUnit.unit
        const baseUnit = target.unitPer ?? parsedUnit.baseUnit

        try {
          const item = await resolveItem(target.singleItem ?? rawName, target.categoryId, unit)
          const r = await writeObservation({
            itemId: item.id,
            categoryId: target.categoryId,
            retailerId: price.retailerId ?? target.retailerId ?? null,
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
  }

  log(`  ${target.label}: ${written} written, ${skipped} skipped/duplicate, ${flagged} flagged`)
  return written
}

export async function collectZpcPrices(log: (s: string) => void): Promise<number> {
  let total = 0
  for (const t of PRICE_TARGETS) total += await collectPriceTarget(t, log)
  return total
}
