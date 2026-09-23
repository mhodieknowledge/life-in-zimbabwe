/**
 * A picture for every product on the shelf.
 *
 * A grocery list of a hundred and thirty names is a spreadsheet. The same
 * list with a photograph beside each name is a shop, and people read a
 * shop far faster than they read a table.
 *
 * There is no photograph of "Bread Lobels" specifically, and there does
 * not need to be — a loaf is a loaf. So items map to a generic food type,
 * several items share one image, and about forty pictures cover the whole
 * catalogue. The mapping is by name, tried in order, most specific first.
 */
import { PHOTOGRAPHED } from './product-photos'
import { ITEM_PHOTOS } from './item-photos'
import { itemSlug } from './item-slug'

/** The image files, one per food type. */
export const PRODUCT_KEYS = [
  'maize-meal', 'bread', 'rice', 'flour', 'sugar', 'salt', 'pasta', 'cereal', 'dried-beans',
  'chicken', 'beef', 'offal', 'sausage', 'dried-fish', 'tinned-food',
  'milk', 'eggs', 'margarine',
  'tomato', 'onion', 'potato', 'cabbage', 'carrot', 'leafy-greens', 'apple', 'banana',
  'citrus', 'pepper', 'garlic', 'avocado', 'pumpkin', 'cucumber', 'peas', 'mushroom', 'berries',
  'cooking-oil', 'peanut-butter', 'jam', 'mayonnaise',
  'tea', 'juice',
  'washing-powder', 'bleach', 'dish-soap', 'shoe-polish',
  'bath-soap', 'toothpaste', 'lotion', 'sanitary', 'nappies', 'tissues',
  'candles', 'matches',
  /* Not a grocery, but the movers list carries fuel alongside food and a
     shopping basket beside "Diesel" is a picture of the wrong thing. */
  'fuel',
  'groceries',
] as const

export type ProductKey = (typeof PRODUCT_KEYS)[number]

/** Ordered: the first pattern that matches a product name wins. */
const RULES: { key: ProductKey; test: RegExp }[] = [
  // Personal and household first — they contain words the food rules want.
  { key: 'bath-soap', test: /\bbath soap|\bgreen bar\b|\bsoap\b/i },
  { key: 'toothpaste', test: /toothpaste|tooth ?brush/i },
  { key: 'lotion', test: /lotion|petroleum jelly|vaseline|camphor|cream\b/i },
  { key: 'sanitary', test: /sanitary|\bpads?\b/i },
  { key: 'nappies', test: /diaper|nappy|nappies/i },
  { key: 'tissues', test: /tissue|toilet roll/i },
  { key: 'washing-powder', test: /washing powder|detergent|stasoft|laundry|fabric softener/i },
  { key: 'bleach', test: /bleach|jik|toilet cleaner|surface cleaner|all purpose cleaner|scouring|cleaner/i },
  { key: 'dish-soap', test: /dish ?wash/i },
  { key: 'shoe-polish', test: /shoe polish|polish/i },
  { key: 'candles', test: /candle/i },
  { key: 'matches', test: /\bmatch/i },

  /* Before the food rules: "paraffin" and "gas" are household fuels, and
     nothing in the grocery catalogue should claim them. */
  { key: 'fuel', test: /\b(diesel|petrol|paraffin|lpg|gas cylinder)\b/i },

  // Drinks
  { key: 'tea', test: /\btea\b|coffee/i },
  { key: 'juice', test: /drink|mazoe|juice|cordial|bally house|soda/i },

  // Dairy
  { key: 'milk', test: /\bmilk\b|creamer|cremora/i },
  { key: 'eggs', test: /\begg/i },
  { key: 'margarine', test: /margarine|butter(?!nut)|cheese|yoghurt|yogurt/i },

  // Cooking
  { key: 'peanut-butter', test: /peanut butter/i },
  { key: 'cooking-oil', test: /cooking oil|\boil\b/i },
  { key: 'jam', test: /\bjam\b|honey|syrup/i },
  { key: 'mayonnaise', test: /mayonnaise|salad cream|sauce|usavi|soup/i },

  // Meat and fish
  { key: 'offal', test: /gizzard|liver|heart|matumbu|offal|feet|skin|neck/i },
  { key: 'sausage', test: /sausage|polony|boerewors/i },
  { key: 'dried-fish', test: /kapenta|matemba|dried fish/i },
  { key: 'tinned-food', test: /tinned|canned|pilchard|sardine/i },
  { key: 'chicken', test: /chicken|irvine|sable|big brother|farmer jays|surrey|drumstick|breast|thigh|wing|bird|caterpack|mega|grade a|mixed cut|family\b/i },
  { key: 'beef', test: /beef|pork|mince|steak|bones|meat/i },

  // Produce
  { key: 'tomato', test: /tomato/i },
  { key: 'onion', test: /onion/i },
  { key: 'potato', test: /potato|madhumbe|taro|yam/i },
  { key: 'cabbage', test: /cabbage|cauliflower|broccoli/i },
  { key: 'carrot', test: /carrot|beetroot/i },
  { key: 'leafy-greens', test: /spinach|\brape\b|covo|tsunga|lettuce|chomolia|leaf|leaves|black ?jack|okra/i },
  { key: 'apple', test: /apple|pear/i },
  { key: 'banana', test: /banana|pawpaw|paw ?paw|mango|pineapple|guava|melon|watermelon/i },
  { key: 'citrus', test: /orange|lemon|lime|naartjie|grapefruit/i },
  { key: 'pepper', test: /pepper|chili|chilli/i },
  { key: 'garlic', test: /garlic|ginger/i },
  { key: 'avocado', test: /avocado/i },
  { key: 'pumpkin', test: /pumpkin|butternut|marrow|squash/i },
  { key: 'cucumber', test: /cucumber/i },
  { key: 'peas', test: /\bpea|nyemba|cow ?peas/i },
  { key: 'mushroom', test: /mushroom|madora|mopane|worm/i },
  { key: 'berries', test: /strawberr|blueberr|grape|berry|berries/i },

  // Staples
  { key: 'maize-meal', test: /mealie|maize|meal\b|samp|porridge/i },
  { key: 'bread', test: /bread|chingwa|\bshop\b|bun|roll/i },
  { key: 'rice', test: /\brice\b/i },
  { key: 'flour', test: /flour/i },
  /* Sugar beans are a bean, not a sugar — and they are written with the
     sugar first, so the plain rule would claim them. */
  { key: 'sugar', test: /sugar(?! ?beans)/i },
  { key: 'salt', test: /\bsalt\b/i },
  { key: 'pasta', test: /macaroni|spaghetti|pasta|noodle/i },
  { key: 'cereal', test: /cereal|cerevita|oats|cornflake/i },
  { key: 'dried-beans', test: /bean/i },
]

/** Which picture belongs beside a product name. */
export function productKeyFor(name: string): ProductKey {
  for (const r of RULES) if (r.test.test(name)) return r.key
  return 'groceries'
}

/**
 * Where that picture lives.
 *
 * Three rungs, best first. Where the shop sells this exact product under
 * this exact name, that packet's own photograph — Lobels bread is a
 * Lobels loaf, not a loaf. Otherwise the photograph of the food type.
 * Only where the catalogue has neither does the drawing stand in, so the
 * shelf never shows a broken image.
 */
export function productImage(name: string): string {
  const slug = itemSlug(name)
  if (ITEM_PHOTOS.has(slug)) return `/images/products/items/${slug}.webp`

  const key = productKeyFor(name)
  return PHOTOGRAPHED.has(key)
    ? `/images/products/${key}.webp`
    : `/images/products/${key}.svg`
}
