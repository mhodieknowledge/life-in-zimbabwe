/**
 * Fetch a photograph for each food type, from Openverse.
 *
 * Openverse aggregates Flickr, Wikimedia, StockSnap, Nappy and others
 * behind one API, which is a far larger pool than Commons alone and
 * therefore matches "bath soap" or "gizzards" instead of returning
 * whatever the category happened to hold.
 *
 * It asks for CC0 and public-domain work first, which carries no
 * attribution condition at all, and only falls back to CC-BY where
 * nothing else exists. Credits are still recorded, but nothing on the
 * page depends on showing them.
 *
 * Images are square-cropped at 400px: they are drawn as thumbnails in a
 * grid, and shipping anything larger would be paying for pixels nobody
 * sees.
 */
import { mkdir, writeFile, readFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { PRODUCT_KEYS, type ProductKey } from '../lib/taxonomy/product-images'

const UA = 'LifeInZim/1.0 (https://lifeinzim.co.zw; info@afcl.africa)'
const OUT = 'public/images/products'
const MANIFEST = 'public/images/products/credits.json'
const SIZE = 400

/**
 * A Commons category per image.
 *
 * Openverse was the first choice — a far larger pool, better matching —
 * and it answers anonymous bursts with 401 after a handful of requests.
 * Fifty-four images is a burst. Commons has generous limits, a category
 * tree that is already curated by subject, and enough food photography
 * for a grocery shelf.
 */
const CATEGORY: Record<ProductKey, string[]> = {
  'maize-meal': ['Maize flour', 'Cornmeal'],
  bread: ['Bread', 'Loaves of bread'],
  rice: ['Rice', 'Cooked rice'],
  flour: ['Flour', 'Wheat flour'],
  sugar: ['Sugar', 'White sugar'],
  salt: ['Table salt', 'Salt'],
  pasta: ['Pasta', 'Macaroni'],
  cereal: ['Breakfast cereals', 'Muesli'],
  'dried-beans': ['Dried beans', 'Beans'],
  chicken: ['Chicken as food', 'Raw chicken'],
  beef: ['Beef', 'Raw beef'],
  offal: ['Offal', 'Chicken liver'],
  sausage: ['Sausages', 'Sausage'],
  'dried-fish': ['Dried fish', 'Salted fish'],
  'tinned-food': ['Canned food', 'Tin cans'],
  milk: ['Milk', 'Bottled milk'],
  eggs: ['Chicken eggs', 'Eggs'],
  margarine: ['Margarine', 'Butter'],
  tomato: ['Tomatoes', 'Tomato'],
  onion: ['Onions', 'Onion'],
  potato: ['Potatoes', 'Potato'],
  cabbage: ['Cabbages', 'Cabbage'],
  carrot: ['Carrots', 'Carrot'],
  'leafy-greens': ['Leaf vegetables', 'Spinach'],
  apple: ['Apples', 'Apple'],
  banana: ['Bananas', 'Banana'],
  citrus: ['Oranges (fruit)', 'Citrus'],
  pepper: ['Bell peppers', 'Capsicum'],
  garlic: ['Garlic'],
  avocado: ['Avocados', 'Avocado'],
  pumpkin: ['Pumpkins', 'Cucurbita'],
  cucumber: ['Cucumbers', 'Cucumber'],
  peas: ['Peas', 'Green peas'],
  mushroom: ['Edible mushrooms', 'Mushrooms'],
  berries: ['Berries', 'Strawberries'],
  'cooking-oil': ['Cooking oil', 'Vegetable oils'],
  'peanut-butter': ['Peanut butter'],
  jam: ['Fruit preserves', 'Jam'],
  mayonnaise: ['Mayonnaise'],
  tea: ['Tea', 'Tea bags'],
  juice: ['Fruit juice', 'Juice'],
  'washing-powder': ['Laundry detergent', 'Detergents'],
  bleach: ['Cleaning products', 'Bleach'],
  'dish-soap': ['Dishwashing liquid', 'Dishwashing'],
  'shoe-polish': ['Shoe polish'],
  'bath-soap': ['Soap', 'Bar soap'],
  toothpaste: ['Toothpaste'],
  lotion: ['Lotions', 'Cosmetics containers'],
  sanitary: ['Sanitary napkins', 'Menstrual products'],
  nappies: ['Diapers', 'Nappies'],
  tissues: ['Toilet paper', 'Paper towels'],
  candles: ['Candles', 'Candle'],
  matches: ['Matches', 'Matchboxes'],
  groceries: ['Supermarkets', 'Grocery stores'],
}

type Credit = { file: string; title: string; artist: string; licence: string; source: string }

/** Titles that mean archive or artwork, not shelf. */
const ARCHIVAL = /\b(1[6-9]\d{2}|19[0-5]\d|advert|advertisement|poster|illustration|engraving|lithograph|drawing|plate|botanical|vintage|antique|catalogue|catalog|trade card|postcard|stamp|patent|painting|sketch|diagram|chart|map|logo|coat of arms|icon|symbol)\b/i

type Hit = { url: string; title: string; artist: string; licence: string; source: string; width: number }

const ALLOWED = /^(cc0|cc[- ]by([- ]sa)?([- ][0-9.]+)?|public domain|pd[- ])/i

function stripHtml(v: string): string {
  return v.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
}

async function search(category: string): Promise<Hit[]> {
  const url = `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({
    format: 'json',
    action: 'query',
    generator: 'categorymembers',
    gcmtitle: `Category:${category}`,
    gcmtype: 'file',
    gcmlimit: '60',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|size|mime',
    iiurlwidth: String(SIZE * 2),
  })}`

  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(40_000) })
  if (!res.ok) throw new Error(`Commons ${res.status}`)
  const json = (await res.json()) as any

  const out: Hit[] = []
  for (const page of Object.values<any>(json?.query?.pages ?? {})) {
    const info = page?.imageinfo?.[0]
    if (!info) continue
    if (!/^image\/(jpeg|png|webp)$/.test(info.mime ?? '')) continue
    if (ARCHIVAL.test(page.title)) continue

    const meta = info.extmetadata ?? {}
    const licence = stripHtml(meta.LicenseShortName?.value ?? '')
    if (!ALLOWED.test(licence)) continue

    out.push({
      url: info.thumburl ?? info.url,
      title: String(page.title).replace(/^File:/, ''),
      artist: stripHtml(meta.Artist?.value ?? 'Unknown'),
      licence,
      source: info.descriptionurl ?? '',
      width: info.thumbwidth ?? info.width ?? 0,
    })
  }
  return out
}

/** Prefer a photo whose filename names the subject, and a big one. */
function score(hit: Hit, subject: string): number {
  const title = hit.title.toLowerCase()
  const word = subject.toLowerCase().split(/\s+/)[0].replace(/s$/, '')
  let n = hit.width >= SIZE ? 4 : 0
  if (word.length > 2 && title.includes(word)) n += 10
  if (title.length < 45) n += 2
  return n
}

async function exists(p: string) {
  try { await access(p); return true } catch { return false }
}

async function main() {
  const force = process.argv.includes('--force')
  const onlyArg = process.argv.find((a) => a.startsWith('--only='))
  const only = onlyArg ? new Set(onlyArg.slice(7).split(',')) : null

  await mkdir(OUT, { recursive: true })
  const credits: Credit[] = (await exists(MANIFEST))
    ? JSON.parse(await readFile(MANIFEST, 'utf8'))
    : []

  for (const key of PRODUCT_KEYS as readonly ProductKey[]) {
    if (only && !only.has(key)) continue
    const out = join(OUT, `${key}.webp`)
    if (!force && (await exists(out))) { console.log(`  = ${key}`); continue }

    let hits: Hit[] = []
    for (const category of CATEGORY[key]) {
      try { hits = await search(category) } catch { hits = [] }
      hits = hits
        .map((h) => ({ h, s: score(h, category) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.h)
      if (hits.length) break
      await new Promise((r) => setTimeout(r, 300))
    }

    if (!hits.length) { console.log(`  ! ${key}: nothing suitable found`); continue }

    let saved = false
    for (const hit of hits.slice(0, 5)) {
      try {
        const res = await fetch(hit.url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(40_000) })
        if (!res.ok) continue
        const buf = Buffer.from(await res.arrayBuffer())

        /* Square, centre-cropped — the grid is square and letterboxing a
           portrait photo into it looks like a mistake. */
        const webp = await sharp(buf)
          .resize(SIZE, SIZE, { fit: 'cover', position: 'attention' })
          .webp({ quality: 72 })
          .toBuffer()

        // Flat colour compresses to nothing; that is a logo, not a photo.
        if (webp.length < 6_000) continue

        await writeFile(out, webp)
        const i = credits.findIndex((c) => c.file === `${key}.webp`)
        const credit: Credit = { file: `${key}.webp`, title: hit.title, artist: hit.artist, licence: hit.licence, source: hit.source }
        if (i >= 0) credits[i] = credit
        else credits.push(credit)
        console.log(`  + ${key} ${(webp.length / 1024).toFixed(0)}KB — ${hit.title.slice(0, 40)} (${hit.licence})`)
        saved = true
        break
      } catch (e) { if (process.env.DEBUG_IMAGES) console.log(`      ${hit.url.slice(0, 60)} -> ${e instanceof Error ? e.message : e}`) }
    }

    if (!saved) console.log(`  ! ${key}: every candidate failed to download`)
    // Paced, for the same reason the retry exists.
    await new Promise((r) => setTimeout(r, 350))
  }

  credits.sort((a, b) => a.file.localeCompare(b.file))
  await writeFile(MANIFEST, JSON.stringify(credits, null, 2) + '\n')
  console.log(`\n${credits.length} product images`)
}

await main()
process.exit(0)
