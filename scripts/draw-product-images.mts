/**
 * Draw the product pictures.
 *
 * Three photo libraries were tried first. Commons matched a world map to
 * "cabbage" and an Arabic cartoon to "soap"; Openverse has the range but
 * answers a burst of anonymous requests with 401 and fifty-four images is
 * a burst; Open Food Facts returned French supermarket brands. A grid of
 * mismatched photographs at different crops, lighting and quality looks
 * worse than no pictures at all.
 *
 * So these are drawn. Every tile is correct by construction, they share
 * one palette and one flat style, they weigh a few hundred bytes each
 * instead of forty kilobytes, and no licence question arises.
 *
 * Most groceries share a silhouette — bottles, boxes, jars, round things,
 * long things — so a handful of shape functions and a colour per product
 * covers the catalogue.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PRODUCT_KEYS, type ProductKey } from '../lib/taxonomy/product-images'

const OUT = 'public/images/products'
const W = 160

type Shape = 'bottle' | 'box' | 'jar' | 'tin' | 'tube' | 'bar' | 'round' | 'long' | 'leaf' | 'grains' | 'meat' | 'loaf' | 'cup' | 'candle' | 'basket' | 'egg'

/** shape, main colour, accent (cap, label, detail) */
const SPEC: Record<ProductKey, [Shape, string, string]> = {
  'maize-meal': ['box', '#e8b84b', '#a9762a'],
  bread: ['loaf', '#c98a4b', '#8a5a2b'],
  rice: ['box', '#f0ece3', '#b9b0a0'],
  flour: ['box', '#f4efe6', '#c9bda8'],
  sugar: ['box', '#ffffff', '#9fb6d4'],
  salt: ['box', '#eef2f6', '#8fa3bb'],
  pasta: ['box', '#e8c46b', '#b2862f'],
  cereal: ['box', '#d8712f', '#a04b17'],
  'dried-beans': ['grains', '#9a5b3a', '#6d3b22'],
  chicken: ['meat', '#f0cda4', '#c98f5c'],
  beef: ['meat', '#c0443f', '#8d2b2a'],
  offal: ['meat', '#8e4a52', '#63313a'],
  sausage: ['long', '#b5503f', '#83342a'],
  'dried-fish': ['grains', '#a9a29a', '#6f6a63'],
  'tinned-food': ['tin', '#9aa6b1', '#5d6b78'],
  milk: ['bottle', '#f7f9fb', '#7fa8d4'],
  eggs: ['egg', '#f3e2c7', '#c9a877'],
  margarine: ['box', '#f2c94c', '#b8912a'],
  tomato: ['round', '#d8412f', '#3f8f4a'],
  onion: ['round', '#e0c9a6', '#9c7f52'],
  potato: ['round', '#c79a63', '#8e6636'],
  cabbage: ['round', '#8fc06a', '#5c8f42'],
  carrot: ['long', '#e07a2c', '#4f8f3a'],
  'leafy-greens': ['leaf', '#4f9e4a', '#2f6e2f'],
  apple: ['round', '#d64545', '#4f8f3a'],
  banana: ['long', '#f2cf4a', '#b89a1f'],
  citrus: ['round', '#f09427', '#c06d12'],
  pepper: ['long', '#d8412f', '#3f8f4a'],
  garlic: ['round', '#f1ece2', '#b9ae97'],
  avocado: ['round', '#5f8f3f', '#3c5f28'],
  pumpkin: ['round', '#e08a2c', '#a35f16'],
  cucumber: ['long', '#4f9e4a', '#2f6e2f'],
  peas: ['grains', '#6fb04a', '#43772e'],
  mushroom: ['round', '#d9c5aa', '#8a7157'],
  berries: ['grains', '#9b3358', '#66203a'],
  'cooking-oil': ['bottle', '#e8c246', '#b08c1c'],
  'peanut-butter': ['jar', '#b5793f', '#7d5026'],
  jam: ['jar', '#b23a5b', '#7d2340'],
  mayonnaise: ['jar', '#f6f0d8', '#c9bd8f'],
  tea: ['cup', '#8a5a2b', '#5d3a17'],
  juice: ['bottle', '#e8802c', '#b45a12'],
  'washing-powder': ['box', '#3f7fd8', '#245aa3'],
  bleach: ['bottle', '#5fb6d8', '#2f87a8'],
  'dish-soap': ['bottle', '#3fb07a', '#237a52'],
  'shoe-polish': ['tin', '#3d3a38', '#1f1d1c'],
  'bath-soap': ['bar', '#7fc4d8', '#4a97ad'],
  toothpaste: ['tube', '#f2f5f8', '#3f7fd8'],
  lotion: ['bottle', '#f0d9df', '#c08fa0'],
  sanitary: ['box', '#e8b7cc', '#b87d99'],
  nappies: ['box', '#8fc4ea', '#5590c0'],
  tissues: ['box', '#f2f4f6', '#b6c2ce'],
  candles: ['candle', '#f2ead6', '#c9b98e'],
  matches: ['box', '#c2452f', '#8c2b1c'],
  groceries: ['basket', '#b98a4b', '#7d5a2b'],
}

/** A soft tinted backdrop keyed to the product, so tiles differ at a glance. */
function backdrop(colour: string): string {
  return `<rect width="${W}" height="${W}" fill="${colour}" opacity="0.14"/>`
}

const draw: Record<Shape, (c: string, a: string) => string> = {
  bottle: (c, a) => `
    <rect x="70" y="26" width="20" height="16" rx="3" fill="${a}"/>
    <path d="M62 44h36c4 0 8 6 8 14v62c0 6-4 10-10 10H64c-6 0-10-4-10-10V58c0-8 4-14 8-14Z" fill="${c}" stroke="${a}" stroke-width="2.5"/>
    <rect x="60" y="74" width="40" height="26" rx="3" fill="${a}" opacity="0.85"/>`,
  box: (c, a) => `
    <path d="M44 42h72v82a6 6 0 0 1-6 6H50a6 6 0 0 1-6-6Z" fill="${c}" stroke="${a}" stroke-width="2.5"/>
    <path d="M44 42l16-14h72l-16 14Z" fill="${a}" opacity="0.6"/>
    <path d="M116 42l16-14v82a6 6 0 0 1-4 6l-12 4Z" fill="${a}" opacity="0.4"/>
    <rect x="56" y="66" width="48" height="24" rx="3" fill="#fff" opacity="0.72"/>`,
  jar: (c, a) => `
    <rect x="54" y="30" width="52" height="14" rx="4" fill="${a}"/>
    <path d="M56 46h48c3 0 6 3 6 7v67a6 6 0 0 1-6 6H56a6 6 0 0 1-6-6V53c0-4 3-7 6-7Z" fill="${c}" stroke="${a}" stroke-width="2.5"/>
    <rect x="58" y="76" width="44" height="26" rx="3" fill="#fff" opacity="0.7"/>`,
  tin: (c, a) => `
    <ellipse cx="80" cy="50" rx="34" ry="11" fill="${a}"/>
    <path d="M46 50v58c0 6 15 11 34 11s34-5 34-11V50" fill="${c}"/>
    <rect x="50" y="68" width="60" height="24" rx="3" fill="#fff" opacity="0.62"/>`,
  tube: (c, a) => `
    <rect x="70" y="24" width="20" height="14" rx="4" fill="${a}"/>
    <path d="M62 38h36v78c0 6-4 10-10 10H72c-6 0-10-4-10-10Z" fill="${c}" stroke="${a}" stroke-width="3"/>
    <rect x="68" y="62" width="24" height="30" rx="3" fill="${a}" opacity="0.8"/>`,
  bar: (c, a) => `
    <rect x="34" y="58" width="92" height="46" rx="12" fill="${c}" stroke="${a}" stroke-width="2.5"/>
    <rect x="46" y="70" width="68" height="22" rx="8" fill="${a}" opacity="0.5"/>`,
  round: (c, a) => `
    <circle cx="80" cy="88" r="40" fill="${c}" stroke="${a}" stroke-width="2.5"/>
    <path d="M80 48c0-10 8-16 16-16-2 10-6 16-16 16Z" fill="${a}"/>
    <ellipse cx="66" cy="74" rx="10" ry="7" fill="#fff" opacity="0.28"/>`,
  long: (c, a) => `
    <path d="M52 124c-8-8-6-24 6-40s30-30 44-32c6-1 10 3 9 9-2 14-16 32-32 46s-22 22-27 17Z" fill="${c}"/>
    <path d="M104 48c4-8 12-12 18-10-2 8-8 13-18 14Z" fill="${a}"/>`,
  leaf: (c, a) => `
    <path d="M80 126c-30-6-46-30-42-62 30-4 54 10 60 34 4 16-2 26-18 28Z" fill="${c}"/>
    <path d="M80 126c-4-24-16-42-34-54" stroke="${a}" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  grains: (c, a) => `
    <path d="M40 104c0-16 18-28 40-28s40 12 40 28c0 12-18 20-40 20s-40-8-40-20Z" fill="${a}" opacity="0.5"/>
    ${[
      [58, 92], [80, 86], [102, 92], [68, 76], [92, 76], [80, 66], [48, 102], [112, 102], [70, 104], [92, 104],
    ].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="11" ry="9" fill="${c}"/>`).join('')}`,
  meat: (c, a) => `
    <path d="M40 92c0-24 20-42 44-42 22 0 36 14 36 32 0 24-18 40-42 40-22 0-38-12-38-30Z" fill="${c}"/>
    <path d="M62 84c8-10 22-14 34-10" stroke="${a}" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M60 104c10-6 24-8 36-4" stroke="${a}" stroke-width="7" fill="none" stroke-linecap="round"/>`,
  loaf: (c, a) => `
    <path d="M36 96c0-26 20-44 44-44s44 18 44 44v20a6 6 0 0 1-6 6H42a6 6 0 0 1-6-6Z" fill="${c}"/>
    <path d="M52 70c6 8 6 18 0 26M80 62c6 8 6 20 0 28M108 70c-6 8-6 18 0 26" stroke="${a}" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  cup: (c, a) => `
    <path d="M44 62h60v34c0 16-14 28-30 28S44 112 44 96Z" fill="${c}"/>
    <path d="M104 72h10c8 0 14 6 14 14s-6 14-14 14h-10" stroke="${a}" stroke-width="7" fill="none"/>
    <rect x="34" y="126" width="80" height="8" rx="4" fill="${a}"/>`,
  candle: (c, a) => `
    <rect x="66" y="52" width="28" height="76" rx="5" fill="${c}" stroke="${a}" stroke-width="2.5"/>
    <rect x="78" y="40" width="4" height="12" fill="${a}"/>
    <path d="M80 18c8 10 10 16 10 20a10 10 0 0 1-20 0c0-4 2-10 10-20Z" fill="#f0a62c"/>`,
  basket: (c, a) => `
    <path d="M32 62h96l-10 58a8 8 0 0 1-8 7H50a8 8 0 0 1-8-7Z" fill="${c}"/>
    <path d="M56 62c0-16 10-28 24-28s24 12 24 28" stroke="${a}" stroke-width="7" fill="none"/>
    <path d="M62 78l4 40M98 78l-4 40" stroke="${a}" stroke-width="5" opacity="0.6"/>`,
  egg: (c, a) => `
    ${[[58, 96], [102, 96], [80, 78]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="20" ry="25" fill="${c}" stroke="${a}" stroke-width="3"/>`).join('')}`,
}

async function main() {
  await mkdir(OUT, { recursive: true })
  for (const key of PRODUCT_KEYS as readonly ProductKey[]) {
    const [shape, colour, accent] = SPEC[key]
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}" width="${W}" height="${W}" role="img"><title>${key.replace(/-/g, ' ')}</title>${backdrop(colour)}${draw[shape](colour, accent)}</svg>`
    await writeFile(join(OUT, `${key}.svg`), svg + '\n')
  }
  console.log(`${PRODUCT_KEYS.length} product illustrations written to ${OUT}`)
}

await main()
process.exit(0)
