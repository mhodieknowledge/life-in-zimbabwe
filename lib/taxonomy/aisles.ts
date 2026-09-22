/**
 * Shop aisles.
 *
 * Every supermarket item in the database sat under `food-staples`,
 * including bleach, nappies and shoe polish, because that is the column
 * the source table happened to live in. So a shop page was one
 * alphabetical list of eighty-one things running from All Purpose Cleaner
 * to Washing Powder, and a shopping basket offered the same undivided
 * heap.
 *
 * Nobody shops that way. These are the aisles a Zimbabwean supermarket
 * actually has, matched on the product name, which is the only signal the
 * collected rows carry. The order is the order they appear on a page, and
 * the rules are tried in order — "Bath soap" must be tested before the
 * general soap rule, or it lands in cleaning.
 */

export type AisleId =
  | 'staples'
  | 'meat'
  | 'tinned'
  | 'dairy'
  | 'produce'
  | 'cooking'
  | 'drinks'
  | 'cleaning'
  | 'personal'
  | 'household'
  | 'other'

export type Aisle = {
  id: AisleId
  label: string
  /** What a shopper is looking for when they walk down it. */
  hint: string
  /** The category these items belong in for the rest of the app. */
  categoryId: string
  icon: string
}

export const AISLES: Aisle[] = [
  { id: 'staples', label: 'Staples & bread', hint: 'Mealie-meal, rice, flour, bread', categoryId: 'food-staples', icon: 'shopping_basket' },
  { id: 'meat', label: 'Meat & chicken', hint: 'Cuts, whole birds, offals', categoryId: 'food-protein', icon: 'restaurant' },
  { id: 'tinned', label: 'Tinned & dried', hint: 'Beans, fish, kapenta', categoryId: 'food-protein', icon: 'inventory_2' },
  { id: 'dairy', label: 'Dairy & eggs', hint: 'Milk, eggs, margarine', categoryId: 'food-dairy', icon: 'egg' },
  { id: 'produce', label: 'Fruit & vegetables', hint: 'Fresh produce', categoryId: 'food-produce', icon: 'nutrition' },
  { id: 'cooking', label: 'Cooking & spreads', hint: 'Oil, peanut butter, jam', categoryId: 'food-staples', icon: 'water_drop' },
  { id: 'drinks', label: 'Drinks', hint: 'Tea, cordials, soft drinks', categoryId: 'food-staples', icon: 'local_cafe' },
  { id: 'cleaning', label: 'Cleaning', hint: 'Washing powder, bleach, polish', categoryId: 'household-goods', icon: 'local_laundry_service' },
  { id: 'personal', label: 'Bathroom & personal', hint: 'Soap, toothpaste, nappies', categoryId: 'personal-care', icon: 'self_care' },
  { id: 'household', label: 'Around the house', hint: 'Candles, matches, tissues', categoryId: 'household-goods', icon: 'home' },
  { id: 'other', label: 'Other', hint: 'Everything else', categoryId: 'food-staples', icon: 'grid_view' },
]

export const AISLE_MAP = new Map(AISLES.map((a) => [a.id, a]))

/**
 * Ordered rules. First match wins, so the specific comes before the
 * general: "bath soap" is personal care, but a bare "green bar" is
 * laundry soap, and both contain the word soap.
 */
const RULES: { aisle: AisleId; test: RegExp }[] = [
  /* No trailing word boundary. A first pass used one and every plural
     fell through to "Other" — Candles, Gizzards, Necks and Tissues all
     failed against \bcandle\b and friends. The leading boundary is kept,
     so "oil" still will not match "boiler". */

  /* Hardware wearing a food word, before anything else looks at it.
   *
   * "280X110X70MM BREAD PAN" matched the staples rule on "bread" and
   * appeared among the loaves at US$25.60 — a cost-of-living shelf
   * quoting bakeware as a grocery. Two narrow signals catch it without
   * touching real food: a name carrying millimetre or centimetre
   * dimensions, which no loaf has, and the short list of bakeware
   * phrases that genuinely contain a food word. */
  { aisle: 'household', test: /\d\s*[x×]\s*\d+\s*(mm|cm)\b|\b(bread|baking|cake|roasting|loaf|muffin|pizza)\s+(pan|tin|tray|sheet|board|bin|knife|rack|cutter)\b/i },

  // Spreads before dairy: "Peanut butter" is not a dairy product, and
  // the dairy rule's "butter" would otherwise claim it.
  { aisle: 'cooking', test: /\b(peanut butter|cooking oil|salad cream|mayonnaise|vinegar|usavi|soup mix)/i },

  // Personal care next — several contain words the cleaning rules want.
  { aisle: 'personal', test: /\b(bath soap|toothpaste|petroleum jelly|lotion|camphor|sanitary|pad|diaper|nappy|nappies|tissue|toilet roll|deodorant|shampoo|vaseline|razor)/i },

  { aisle: 'cleaning', test: /\b(washing powder|bleach|jik|dish ?wash|scouring|surface cleaner|toilet cleaner|all purpose cleaner|stasoft|fabric softener|green bar|laundry|shoe polish|detergent|cleaner)/i },

  { aisle: 'household', test: /\b(candle|match|paraffin|light bulb|batter(y|ies)|broom|bucket)/i },

  { aisle: 'drinks', test: /\b(drink|mazoe|cordial|juice|tea|coffee|soda|bally house)/i },

  { aisle: 'dairy', test: /\b(milk|egg|margarine|butter(?!nut)|cheese|yoghurt|yogurt|creamer|cremora)/i },

  { aisle: 'tinned', test: /\b(tinned|canned|kapenta|matemba|baked beans|pilchard|sardine)/i },

  /* Chicken and meat, including the brands the shops list them under —
     Irvine's, Sable, Big brother, Farmer Jays and Surrey are poultry
     brands, and the offal names appear on their own. */
  { aisle: 'meat', test: /\b(irvine|sable|big brother|farmer jays|surrey|chicken|beef|pork|mince|drumstick|breast|thigh|wing|gizzard|liver|heart|neck|feet|skin|matumbu|offal|sausage|polony|mixed cut|caterpack|mega|grade a)/i },

  { aisle: 'cooking', test: /\b(oil|jam|sauce|usavi|soup)/i },

  /* Zimbabwean produce, named the way the markets name it. A shorter
     list let three hundred items — lettuce, pumpkins, garlic, madora —
     fall through to the catch-all and be filed as staples. */
  { aisle: 'produce', test: /\b(tomato|onion|potato|cabbage|carrot|banana|apple|orange|vegetable|spinach|rape|covo|tsunga|butternut|fruit|lettuce|broccoli|cauliflower|marrow|pumpkin|garlic|ginger|pepper|cucumber|pea|beetroot|black ?jack|okra|madhumbe|taro|pineapple|lemon|pawpaw|paw ?paw|mango|strawberr|blueberr|watermelon|melon|avocado|nyemba|madora|mopane|guava|peach|grape|plum|naartjie|lime|sweet potato|yam|leaf|leaves|herb|chomolia|mushroom)/i },

  { aisle: 'staples', test: /\b(mealie|maize|meal|rice|flour|bread|chingwa|macaroni|spaghetti|pasta|sugar|salt|cereal|cerevita|porridge|bean|samp|oats|shop)/i },
]

/** Which aisle a product name belongs in. */
export function aisleFor(name: string): AisleId {
  for (const r of RULES) if (r.test.test(name)) return r.aisle
  return 'other'
}

/** Group anything with a name into aisles, keeping AISLES' order. */
export function groupByAisle<T extends { name: string }>(items: T[]): { aisle: Aisle; items: T[] }[] {
  const buckets = new Map<AisleId, T[]>()
  for (const item of items) {
    const id = aisleFor(item.name)
    const list = buckets.get(id)
    if (list) list.push(item)
    else buckets.set(id, [item])
  }
  return AISLES.map((aisle) => ({ aisle, items: buckets.get(aisle.id) ?? [] })).filter((g) => g.items.length > 0)
}
