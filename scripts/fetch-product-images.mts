/**
 * Real photographs of the products on the shelf, from a Zimbabwean shop.
 *
 * Drawings of a bottle and a box tell you nothing — every reader of the
 * shelf already knows what a bottle looks like. What they recognise is
 * Mazoe, Tanganda, Red Seal roller meal: the packet they actually pick up.
 * So the pictures come from a supermarket catalogue, matched to each of
 * our product types by a shop-floor search term.
 *
 * Nothing here touches prices. The platform's prices come from its own
 * collectors; this script only fills in what a thing looks like.
 *
 *   npx tsx scripts/fetch-product-images.mts [--only key,key] [--dry]
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { PRODUCT_KEYS, productKeyFor, type ProductKey } from '../lib/taxonomy/product-images'
import { SPAR_QUERIES } from '../lib/taxonomy/spar-queries'
import { shoppableItems } from '../lib/db/queries'
import { itemSlug } from '../lib/taxonomy/item-slug'

const API = 'https://apilive.online-spar.co.zw/api'
const OUT = join(process.cwd(), 'public/images/products')
const ITEM_OUT = join(OUT, 'items')
const SIZE = 480

type Item = { Id: string; Name: string; HasDisplayImage: boolean }

const args = process.argv.slice(2)
const dry = args.includes('--dry')
const onlyArg = args.indexOf('--only')
const only = onlyArg >= 0 ? new Set(args[onlyArg + 1].split(',')) : null

async function search(q: string): Promise<Item[]> {
  const r = await fetch(`${API}/commerce/items?q=${encodeURIComponent(q)}&pageSize=12`)
  if (!r.ok) return []
  const d = (await r.json()) as { Items?: Item[] }
  return d.Items ?? []
}

/**
 * How well a catalogue entry stands for a whole product type.
 *
 * The catalogue is a till system, so it carries the 40g sachet and the
 * pet-food variant beside the thing people actually buy. Rank by how
 * plainly the name says what it is: every word of the search term
 * present, no vetoed word, and as little brand and flavour padding as
 * possible — "TOMATOES LOOSE KG" over "SPAR ITALIAN TOMATO PASSATA 700G".
 */
function score(item: Item, q: string, rank: number, not?: RegExp): number | null {
  if (!item.HasDisplayImage) return null
  if (not?.test(item.Name)) return null

  const name = item.Name.toLowerCase()
  const words = q.toLowerCase().split(/\s+/)
  if (!words.every((w) => name.includes(w))) return null

  let s = 100 - rank * 15
  // A plain name is a plain product.
  s -= item.Name.length * 0.3
  // Loose produce is sold by weight and photographed as itself.
  if (/\b(kg|pnt|each|bunch|loose)\b/i.test(item.Name)) s += 8
  return s
}

/** Save a catalogue photograph, flattened onto the white it was shot on. */
async function save(id: string, path: string): Promise<boolean> {
  const img = await fetch(`${API}/products/image/${id}`)
  if (!img.ok) return false
  const out = await sharp(Buffer.from(await img.arrayBuffer()))
    .resize(SIZE, SIZE, { fit: 'contain', background: '#ffffff' })
    .flatten({ background: '#ffffff' })
    .webp({ quality: 82 })
    .toBuffer()
  await writeFile(path, out)
  return true
}

/* Pet food is shelved beside the thing it imitates and named for it —
   "CATMOR ADULT LIVER", "SPAR WOOF WET LIVER" — so it outranks the real
   liver on a plain name match. Nothing here is ever a pet product. */
const PETS = /\b(dog|cat|puppy|kitten|pet|catmor|bobtail|woof|pedigree|whiskas|bow wow)\b/i

/** Words that carry no identity, so matching on them means nothing. */
/* Words that mean the shop is selling something else wearing this name:
   chocolate "milk", lemon furniture polish, a ginger muffin. */
const MISMATCH = /\b(aero|smarties|lindt|cadbury|chocolates?|choc|sweets|lollipops?|jelly|muffins?|cakes?|biscuits?|olives|stuffed|pastes?|essence|flavoure?d?|crisps|chips|gravy|cordial|shampoo|pocket|doughnuts?|donuts?)\b|\bno sugar\b|sugar ?free/i

/** Types the shop sells fresh rather than packaged. */
const PRODUCE = new Set<ProductKey>(['tomato', 'onion', 'potato', 'cabbage', 'carrot', 'leafy-greens', 'apple', 'banana', 'citrus', 'pepper', 'garlic', 'avocado', 'pumpkin', 'cucumber', 'peas', 'mushroom', 'berries'])

const NOISE = new Set(['the', 'and', 'with', 'per', 'pack', 'units', 'unit', 'half', 'dozen', 'cheapest', 'original', 'refill', 'small', 'medium', 'large'])

/**
 * The photograph of this exact product, where the shop sells it by name.
 *
 * Half the catalogue is branded — Baker's Inn, Geisha, Mazoe, Cerevita,
 * Sable — and a shelf that shows the right packet beside the right name
 * is worth far more than one generic loaf repeated four times. A match is
 * only accepted when the shop's product is the same kind of thing as
 * ours, which is exactly what the aisle picture rules already decide.
 */
async function matchItem(name: string): Promise<Item | null> {
  const q = name.replace(/[^a-zA-Z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (q.length < 3) return null

  /* Three letters is enough to carry identity here — "red" is the whole
     difference between a red pepper and a pepper grinder. */
  const words = q.toLowerCase().split(' ').filter((w) => w.length >= 3 && !NOISE.has(w))
  if (!words.length) return null

  const ourKey = productKeyFor(name)
  const produce = PRODUCE.has(ourKey)
  let best: { item: Item; s: number } | null = null

  /* The catalogue search is an AND over words in the order given, so
     "Bread Baker's Inn" finds nothing while "bakers" finds the loaf.
     Try the whole name, then the words that carry the identity, then the
     longest one on its own — a brand name is usually the longest word. */
  const tries = [...new Set([q, words.join(' '), ...[...words].sort((x, y) => y.length - x.length)])]

  const seen = new Set<string>()
  for (const t of tries) {
  for (const item of await search(t)) {
    if (seen.has(item.Id)) continue
    seen.add(item.Id)
    if (MISMATCH.test(item.Name)) continue
    /* A mixed punnet is a picture of the other vegetable as much as
       this one: "CARROT AND BROCCOLI PNT" is not broccoli. */
    if (/\band\b/i.test(item.Name) && !/\band\b/i.test(q)) continue
    /* Fresh produce is sold loose, by weight or by the punnet. A name
       without one of those words is a jar or a sauce wearing the same
       word. */
    if (produce && !/\b(kg|pnt|each|bunch|loose)\b/i.test(item.Name)) continue
    if (!item.HasDisplayImage || PETS.test(item.Name)) continue
    if (productKeyFor(item.Name) !== ourKey) continue

    /* Whole words only, give or take a plural: "Flour" must not be
       satisfied by CORNFLOUR, nor "Rape" by RED GRAPE. Every word has to
       be there — a product missing one of them is a different product,
       and a wrong photograph is worse than a generic one, so anything
       short of the full name falls back to the picture for its type. */
    if (!words.every((w) => new RegExp(`\\b${w}(s|es)?\\b`, 'i').test(item.Name))) continue

    const s = -item.Name.length * 0.3 + (/\b(kg|pnt|each|bunch|loose)\b/i.test(item.Name) ? 8 : 0)
    if (!best || s > best.s) best = { item, s }
  }
  if (best) break
  }
  return best?.item ?? null
}

async function runItems() {
  await mkdir(ITEM_OUT, { recursive: true })
  const matched: { slug: string; name: string; spar: string }[] = []

  for (const row of await shoppableItems()) {
    const item = await matchItem(row.name)
    if (!item) continue
    const slug = itemSlug(row.name)
    if (!dry && !(await save(item.Id, join(ITEM_OUT, `${slug}.webp`)))) continue
    matched.push({ slug, name: row.name, spar: item.Name })
    console.log(`  ${row.name.padEnd(26)} → ${item.Name}`)
  }

  console.log(`\n${matched.length} items photographed by name`)
  if (!dry) {
    const list = matched.map((m) => `  '${m.slug}',`).join('\n')
    await writeFile(
      join(process.cwd(), 'lib/taxonomy/item-photos.ts'),
      `/**\n * Products the shop sells under the same name we price them by.\n *\n * Written by scripts/fetch-product-images.mts. A slug listed here has a\n * .webp in public/images/products/items; everything else falls back to\n * the picture for its food type.\n */\nexport const ITEM_PHOTOS = new Set<string>([\n${list}\n])\n`,
    )
  }
}

async function run() {
  await mkdir(OUT, { recursive: true })
  const found: ProductKey[] = []
  const missing: ProductKey[] = []

  for (const key of PRODUCT_KEYS) {
    const spec = SPAR_QUERIES[key]
    if (!spec) continue
    if (only && !only.has(key)) continue

    let best: { item: Item; s: number; q: string } | null = null
    for (const [rank, q] of spec.q.entries()) {
      for (const item of await search(q)) {
        const s = score(item, q, rank, spec.not)
        if (s != null && (!best || s > best.s)) best = { item, s, q }
      }
      if (best && best.s >= 90) break
    }

    if (!best) {
      console.log(`  ${key.padEnd(16)} — no match`)
      missing.push(key)
      continue
    }

    console.log(`  ${key.padEnd(16)} ${best.item.Id} ${best.item.Name}`)
    if (dry) { found.push(key); continue }

    if (!(await save(best.item.Id, join(OUT, `${key}.webp`)))) { missing.push(key); continue }
    found.push(key)
  }

  console.log(`\n${found.length} photographed, ${missing.length} still drawn: ${missing.join(', ')}`)
  if (!dry && !only) {
    const list = found.map((k) => `  '${k}',`).join('\n')
    await writeFile(
      join(process.cwd(), 'lib/taxonomy/product-photos.ts'),
      `/**\n * Which product types have a real photograph.\n *\n * Written by scripts/fetch-product-images.mts. A key listed here has a\n * .webp beside it in public/images/products; everything else falls back\n * to the drawn .svg, so the shelf never shows a broken image.\n */\nimport type { ProductKey } from './product-images'\n\nexport const PHOTOGRAPHED = new Set<ProductKey>([\n${list}\n])\n`,
    )
  }
}

await run()
await runItems()
