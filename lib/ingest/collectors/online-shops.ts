/**
 * Zimbabwean supermarkets that sell online.
 *
 * The aggregator tables this platform started with have stopped moving —
 * the supermarket basket page was last touched in January 2025 and the
 * chicken page in September 2024 — while the shops themselves publish
 * today's shelf through their own ordering sites. So prices come from the
 * shops directly, and the aggregator keeps only what it still maintains:
 * fuel, gas, alcohol, statutory fees and the exchange rate.
 *
 * Three shops, three shapes:
 *
 *   TM Pick n Pay  a Laravel catalogue, ten products a page, ten thousand
 *                  products, every one priced and photographed
 *   Greens         WooCommerce, whose Store API is public by design
 *   SPAR           searchable but not walkable — its listing endpoint
 *                  returns an unpriced catalogue and ignores paging, so
 *                  it is asked about products we already know of rather
 *                  than enumerated
 *
 * No shop is named anywhere a reader can see. A price here is one reading
 * among several, and what the platform reports is the middle of them.
 */
import { fetchJson } from '../fetcher'
import { resolveItem } from '../items'
import { writeObservation } from '../write'
import { aisleFor, AISLE_MAP } from '../../taxonomy/aisles'
import { db, schema as dbSchema } from '../../db'
import { eq } from 'drizzle-orm'
import { envInt, envPositiveInt } from '../../env'

/** A product as this module sees it, whatever shop it came from. */
type ShopProduct = {
  name: string
  /** USD, already in major units. */
  price: number
  /** The shop's own category name, used only as a fallback hint. */
  categoryHint?: string | null
  observedAt: string
}

const domainCache = new Map<string, string | null>()
async function domainFor(categoryId: string): Promise<string | null> {
  if (!domainCache.has(categoryId)) {
    const c = await db.select().from(dbSchema.categories).where(eq(dbSchema.categories.id, categoryId)).get()
    domainCache.set(categoryId, c?.domain ?? null)
  }
  return domainCache.get(categoryId) ?? null
}

/**
 * Pull a pack size out of a till name.
 *
 * Shop catalogues put the size at the end — "RED SEAL ROLLER MEAL 10KG",
 * "SPAR UHT FULL CREAM MILK 1L", "FARAI SANITARY PADS 10S". Without it
 * every row is a nameless "each" and a ten-kilo bag is priced against a
 * single loaf.
 */
export function splitTillName(raw: string): { name: string; unit: string; quantity: number } {
  const t = raw.trim().replace(/\s+/g, ' ')
  const m = t.match(/^(.*?)[\s,]*(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|lt|litre|liters?|s|pk|pack)\b\.?$/i)
  if (!m) return { name: t, unit: 'each', quantity: 1 }

  const [, head, num, rawUnit] = m
  const n = Number(num.replace(',', '.'))
  if (!Number.isFinite(n) || n <= 0) return { name: t, unit: 'each', quantity: 1 }

  const u = rawUnit.toLowerCase()
  /* "10S" and "6 PACK" count things; they are not a weight. */
  if (u === 's' || u === 'pk' || u === 'pack') return { name: head.trim() || t, unit: 'each', quantity: 1 }

  const unit = u === 'lt' || u === 'litre' || u.startsWith('liter') ? 'l' : u
  return { name: head.trim() || t, unit, quantity: n }
}

/**
 * Which of our categories a product belongs to.
 *
 * The shop's own category is a hint at best — one shop files butter under
 * "Dairy", another under "Spreads" — so the product name decides, using
 * the same aisle rules the shelf is drawn with. That keeps what we store
 * and what we display from ever drifting apart.
 */
function categoryFor(p: ShopProduct): string {
  const aisle = aisleFor(p.categoryHint ? `${p.name} ${p.categoryHint}` : p.name)
  return AISLE_MAP.get(aisle)?.categoryId ?? 'food-staples'
}

/** Write one shop's products, skipping anything we cannot price. */
async function writeShop(
  products: ShopProduct[],
  sourceId: string,
  retailerId: string,
  fetchId: number | null,
  log: (s: string) => void,
  label: string,
): Promise<number> {
  let written = 0
  let skipped = 0

  for (const p of products) {
    if (!(p.price > 0)) { skipped++; continue }
    const split = splitTillName(p.name)
    if (split.name.length < 3) { skipped++; continue }

    const categoryId = categoryFor(p)
    try {
      const item = await resolveItem(split.name, categoryId, split.unit)
      const r = await writeObservation({
        itemId: item.id,
        categoryId,
        retailerId,
        valueMin: p.price,
        valueMax: p.price,
        currency: 'USD',
        rawUnit: split.unit,
        rawQuantity: split.quantity,
        canonicalUnit: item.canonicalUnit,
        /* The quantity is in the till's own unit — 105 grams, 750
           millilitres — not in the canonical one. Claiming otherwise made
           the normaliser read 105 g as 105 kg, so a two-dollar packet of
           crisps came out at two cents a kilo. */
        quantityIsCanonical: false,
        /* Millilitres are a volume and grams are a mass. Folding "ml"
           into the mass branch priced a 750 ml bottle as 750 kilograms,
           so an eight-dollar wine came out at a cent per kilo. */
        observedUnit:
          split.unit === 'each' ? 'count' : split.unit === 'ml' || split.unit === 'l' ? 'l' : 'kg',
        observedAt: p.observedAt,
        sourceId,
        sourceKind: 'retailer',
        volatility: 'medium',
        method: 'scrape',
        domain: await domainFor(categoryId),
        fetchId,
      })
      if (r.written) written++
      else skipped++
    } catch {
      skipped++
    }
  }

  log(`  ${label}: ${written} written, ${skipped} skipped/duplicate`)
  return written
}

/* ------------------------------------------------------------------ */
/* TM Pick n Pay                                                       */
/* ------------------------------------------------------------------ */

const TM_API = 'https://api.tmpnponline.co.zw/api/v1/products'
/** Politeness: a few pages in flight, not a thousand. */
const TM_CONCURRENCY = 4
/** A thousand pages at one a second is twenty minutes. Four a second is
    still a gentler load than one shopper browsing the catalogue. */
const TM_INTERVAL_MS = 250

type TmProduct = {
  name: string
  price: number
  status?: string
  updated_at?: string
  product_category?: { name?: string } | null
}
type TmPage = { data: TmProduct[]; last_page: number; total: number }

export async function collectTmPickNPay(log: (s: string) => void): Promise<number> {
  const first = await fetchJson<TmPage>('tm-picknpay', `${TM_API}?page=1`, { maxAgeMs: 6 * 60 * 60 * 1000, minIntervalMs: TM_INTERVAL_MS })
  if (!first.data) {
    log(`  TM Pick n Pay: fetch failed — ${first.error}`)
    return 0
  }

  const pages = first.data.last_page ?? 1

  /* A slice per run, rotating by the day.
     The whole catalogue is about a thousand pages, and writing it to a
     network database takes longer than any sane per-collector budget —
     it was abandoned mid-crawl at eight minutes, and again at
     forty-five. Restarting from page one each time meant the early
     pages were re-read daily and the later ones never read at all.
     Now each run takes the next slice and wraps, so the catalogue is
     covered every few days and every run finishes inside its budget. */
  const perRun = envPositiveInt('TM_PAGES_PER_RUN', 350)
  const slice = Math.min(perRun, pages)
  const day = envInt('TM_OFFSET', Math.floor(Date.now() / 86_400_000))
  const startPage = pages > slice ? ((day * slice) % pages) + 1 : 1

  log(`  TM Pick n Pay: ${first.data.total} products across ${pages} pages; reading ${slice} from page ${startPage}`)

  const today = new Date().toISOString().slice(0, 10)
  const products: ShopProduct[] = []

  const take = (rows: TmProduct[]) => {
    for (const r of rows) {
      if (r.status && r.status !== 'published') continue
      products.push({
        name: r.name,
        price: Number(r.price),
        categoryHint: r.product_category?.name ?? null,
        /* The row carries when the shop last touched it, which is a
           truer observation date than the day we happened to look. */
        observedAt: r.updated_at?.slice(0, 10) ?? today,
      })
    }
  }
  /* Page one was fetched to learn the page count; only keep it if this
     run's slice actually includes it. */
  if (startPage === 1) take(first.data.data)

  /* Walk the slice in small waves. A failed page is skipped rather than
     abandoning the crawl — one bad page should not cost ten thousand
     prices. */
  let failed = 0
  const wanted: number[] = []
  for (let i = startPage === 1 ? 1 : 0; i < slice; i++) {
    wanted.push(((startPage - 1 + i) % pages) + 1)
  }

  for (let start = 0; start < wanted.length; start += TM_CONCURRENCY) {
    const wave = wanted.slice(start, start + TM_CONCURRENCY).map((p) =>
      fetchJson<TmPage>('tm-picknpay', `${TM_API}?page=${p}`, { maxAgeMs: 6 * 60 * 60 * 1000, minIntervalMs: TM_INTERVAL_MS }),
    )
    for (const res of await Promise.all(wave)) {
      if (res.data?.data) take(res.data.data)
      else failed++
    }
  }
  if (failed) log(`  TM Pick n Pay: ${failed} pages unreadable, skipped`)

  return writeShop(products, 'tm-picknpay', 'picknpay', first.fetchId, log, 'TM Pick n Pay')
}

/* ------------------------------------------------------------------ */
/* Greens Supermarket                                                  */
/* ------------------------------------------------------------------ */

const GREENS_API = 'https://greensonline.co.zw/wp-json/wc/store/v1/products'

type WcProduct = {
  name: string
  prices?: { price?: string; currency_code?: string; currency_minor_unit?: number }
  categories?: { name?: string }[]
}

export async function collectGreens(log: (s: string) => void): Promise<number> {
  const today = new Date().toISOString().slice(0, 10)
  const products: ShopProduct[] = []
  let fetchId: number | null = null

  /* WooCommerce pages properly, so walk until a page comes back short. */
  for (let page = 1; page <= 30; page++) {
    const res = await fetchJson<WcProduct[]>('greens', `${GREENS_API}?per_page=100&page=${page}`, {
      maxAgeMs: 6 * 60 * 60 * 1000,
    })
    fetchId ??= res.fetchId
    const rows = res.data
    if (!rows?.length) break

    for (const r of rows) {
      const p = r.prices
      if (!p?.price) continue
      if (p.currency_code && p.currency_code !== 'USD') continue
      /* The Store API quotes money in minor units: "500" at minor unit 2
         is five dollars, not five hundred. */
      const minor = p.currency_minor_unit ?? 2
      products.push({
        name: r.name,
        price: Number(p.price) / 10 ** minor,
        categoryHint: r.categories?.[0]?.name ?? null,
        observedAt: today,
      })
    }
    if (rows.length < 100) break
  }

  log(`  Greens: ${products.length} products read`)
  return writeShop(products, 'greens', 'greens', fetchId, log, 'Greens')
}

/* ------------------------------------------------------------------ */
/* SPAR                                                                */
/* ------------------------------------------------------------------ */

const SPAR_API = 'https://apilive.online-spar.co.zw/api/commerce/items'

type SparItem = { Id: string; Name: string; Price: number; Currency: string }
type SparPage = { Items: SparItem[] }

/**
 * SPAR, asked about what we already sell.
 *
 * Their listing endpoint hands back an unpriced catalogue and ignores
 * paging, so there is no way to walk it. Their search, though, is priced
 * and works, so the shop is asked about each product the platform already
 * knows — which is exactly the set where a second price is worth having.
 */
/**
 * How many products to ask SPAR about in one run.
 *
 * One query per product would be tens of thousands of requests. SPAR is
 * the corroborating reading, not the breadth source, so each run takes a
 * slice and the slice moves on — every product comes round in time, and
 * no run costs more than a couple of minutes.
 */
const SPAR_QUERIES_PER_RUN = envPositiveInt('SPAR_QUERIES_PER_RUN', 400)

export async function collectSpar(log: (s: string) => void): Promise<number> {
  const all = await db
    .select({ name: dbSchema.items.canonicalName })
    .from(dbSchema.items)
    .all()

  /* Rotate through the catalogue so a long list is covered over several
     runs rather than the same head being asked about every night. */
  const offset = (envInt('SPAR_OFFSET', Math.floor(Date.now() / 86_400_000)) * SPAR_QUERIES_PER_RUN) % Math.max(all.length, 1)
  const items = [...all.slice(offset), ...all.slice(0, offset)].slice(0, SPAR_QUERIES_PER_RUN)

  const today = new Date().toISOString().slice(0, 10)
  const products: ShopProduct[] = []
  const seen = new Set<string>()
  let fetchId: number | null = null

  for (const { name } of items) {
    /* Their search is an AND over every word given, so a full till name —
       "REXONA DEO ROLL ON M INVISI GERM 50" — matches nothing even where
       the shop stocks the very same roll-on. Drop the pack size, drop the
       one and two letter fragments a till line is full of, and ask for the
       first few words that actually name the thing. */
    const q = splitTillName(name)
      .name.replace(/[^a-zA-Z0-9 ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter((w) => w.length >= 3)
      .slice(0, 3)
      .join(' ')
    if (q.length < 3) continue

    const res = await fetchJson<SparPage>('spar', `${SPAR_API}?q=${encodeURIComponent(q)}&pageSize=8`, {
      maxAgeMs: 6 * 60 * 60 * 1000,
      minIntervalMs: 250,
    })
    fetchId ??= res.fetchId

    for (const it of res.data?.Items ?? []) {
      if (seen.has(it.Id)) continue
      if (it.Currency !== 'USD' || !(it.Price > 0)) continue
      seen.add(it.Id)
      products.push({ name: it.Name, price: it.Price, observedAt: today })
    }
  }

  log(`  SPAR: ${products.length} priced products found across ${items.length} of ${all.length} products asked about`)
  return writeShop(products, 'spar', 'spar', fetchId, log, 'SPAR')
}
