/**
 * The five baskets, priced from the shelf.
 *
 * Somebody who has never used this before cannot be asked to assemble a
 * month of groceries from ten thousand products, so there are five
 * baskets to start from, written the way a household shops: mealie-meal
 * in a 10 kg bag, cooking oil in a 2 litre bottle, sugar in 2 kg, eggs by
 * the tray of thirty. Each line is a kind of thing, the pack it comes in
 * and how many of them.
 *
 * What is chosen here is the list. Every price is what the shops charge
 * for that pack today, and every total is the sum of the lines shown.
 *
 * Kinds are matched against the shelf at request time rather than pinned
 * to products, because the brands on the shelf change month to month.
 * Within a kind and a pack the middle-priced product is taken, not the
 * cheapest: one shop's mistyped price (a 5 kg bag of flour for twenty
 * cents) should not become the price of a household's month.
 */
import { pooledProducts, type PooledProduct } from '../db/queries'
import { packsText, sizeLabel } from '../packs'
import { pickedBasketCost } from './basket-pick'

type Unit = 'kg' | 'l' | 'count'

/**
 * A kind of thing a basket asks for, and how to recognise it on a till
 * roll. `not` is where the work is: "sugar" is in sugar beans, "tomato"
 * is in tomato sauce, "salt" is in salt and vinegar crisps.
 */
type Kind = {
  label: string
  match: RegExp
  /** A second word the name must also have, for kinds named in two parts. */
  also?: RegExp
  not?: RegExp
  /** The units its packs are measured in. A spread may be sold by the gram or the millilitre. */
  units: Unit[]
  /** For things counted as they come (a bar, a loaf): the packs that count as one. */
  each?: { unit: Unit; min: number; max: number }[]
}

const KINDS = {
  mealie: {
    label: 'Mealie-meal',
    match: /\b(roller meal|r\/meal|mealie[- ]?meal|maize meal|m-meal|s\/roller|super ?refined|s\/ref)\b/i,
    not: /\b(muffin|cake|biscuit|porridge|instant|mixed grain|multi ?gr\w*|samp)\b/i,
    units: ['kg'],
  },
  oil: {
    label: 'Cooking oil',
    match: /\b(cooking oil|c\/oil|sunflower oil|vegetable oil|soya oil)\b/i,
    not: /\b(spray|canola|olive|coconut|avocado|infused)\b/i,
    units: ['l'],
  },
  brownSugar: {
    label: 'Brown sugar',
    match: /\b(brown sugar|brn sugar|brown sug)\b/i,
    not: /\b(icing|castor|caster|cinnamon|syrup|beans?|free|less)\b/i,
    units: ['kg'],
  },
  sugar: {
    label: 'Sugar',
    match: /\b(brown sugar|white sugar|wht sug\w*|brown sug|brn sugar|sugar)\b/i,
    not: /\b(icing|castor|caster|cinnamon|syrup|beans?|free|less|zero|no|without|coke|pepsi|fanta|mazoe|stevia|doughnuts?|peanuts|coconut|air|snap|cane|sugarlean|choc\w*)\b/i,
    units: ['kg'],
  },
  whiteSugar: {
    label: 'White sugar',
    match: /\b(white sugar|wht sug\w*|white sug)\b/i,
    not: /\b(icing|castor|caster|cinnamon|syrup|beans?|free|less)\b/i,
    units: ['kg'],
  },
  rice: {
    label: 'Rice',
    match: /\brice\b/i,
    not: /\b(cakes?|crackers?|krispies|flour|noodles?|spice|sauce|plates?|baby|cereal|pudding|vinegar|bran|mix|soya|puffs|chips|paper|basmati|biryani|jasmine|kitten|puppy|dog|cat|epol|milk|wine)\b/i,
    units: ['kg'],
  },
  basmati: {
    label: 'Basmati rice',
    match: /\bbasmati\b/i,
    not: /\b(biryani|flavou?r\w*|mix)\b/i,
    units: ['kg'],
  },
  flour: {
    label: 'Self-raising flour',
    match: /\b(self[- ]?raising|s\/raising|s\/r)\b/i,
    also: /\bflour\b/i,
    units: ['kg'],
  },
  salt: {
    label: 'Salt',
    match: /\bsalt\b/i,
    not: /\b(salted|vinegar|vin|braai|pepper|garlic|lemon|celery|onion|chilli|grinder|shaker|flask|epsom|bath|lupins|chips|crisps|popticorn|grissini|lite|low|pink|himalayan|rock|seasoning|spice|water|dark|combo)\b/i,
    units: ['kg'],
  },
  tea: {
    label: 'Tea leaves',
    match: /\b(tea leaves|leaf tea|leaves tea|tea leaf|value tea|loose tea)\b/i,
    not: /\b(bags?|teabags?|green|rooibos|chai|herbal|iced|instant|spoons?|set|lemon|chamomile)\b/i,
    units: ['kg'],
  },
  sugarBeans: {
    label: 'Sugar beans',
    match: /\bsugar beans?\b/i,
    not: /\b(speckled|tin|tinned|in tomato)\b/i,
    units: ['kg'],
  },
  soya: {
    label: 'Soya chunks',
    match: /\bsoya (chunks|mince)\b/i,
    not: /\b(chilli|curry|flavou?r\w*|mix|savoury)\b/i,
    units: ['kg'],
  },
  cabbage: {
    label: 'Cabbage',
    match: /\bcabbage\b/i,
    not: /\b(1\/2|1\/4|half|quarter|red|chinese|pack choi|shredded|dried|mix|coleslaw|slaw)\b/i,
    units: ['count', 'kg'],
    each: [{ unit: 'count', min: 1, max: 1 }],
  },
  tomatoes: {
    label: 'Tomatoes',
    match: /\btomato(es)?\b/i,
    not: /\b(sauce|paste|ketchup|puree|soup|flav\w*|mince|chutney|salsa|cherry|juice|mix|beans?|onion|pasta|chips|crisps|snacks|noodles?|tin|peeled|chopped|sun ?dried|in|polpa|cubettato|romanita|crackers?|biscuits?|relish|jam)\b/i,
    units: ['kg'],
  },
  onions: {
    label: 'Onions',
    match: /\bonions?\b/i,
    not: /\b(spring|green|soup|rings|crisps|chips|flav\w*|cheese|mince|mix|gravy|dried|pickled|vinegar|vin|salt|garlic|tomato|powder|sauce|red|bunch|beef|crackers?|biscuits?|pepper|relish|jam)\b/i,
    units: ['kg'],
  },
  potatoes: {
    label: 'Potatoes',
    match: /\bpotato(es)?\b/i,
    not: /\b(sweet|chips|crisps|wedges|salad|mash|bake|spice|seas\w*|gnocchi|puree|baby|purity|rhodes|flav\w*|tub)\b/i,
    units: ['kg'],
  },
  greenBar: {
    label: 'Green bar laundry soap',
    match: /\b(green bar|laundry (bar|soap)|bar soap (un)?wrapped|blue bar|washing bar)\b/i,
    not: /\b(marker|starch|liquid|powder)\b/i,
    units: ['kg'],
  },
  washingPowder: {
    label: 'Washing powder',
    match: /\b(washing powder|w\/powder|w\/pwd)\b/i,
    /* Hand-wash, which is what most households buy; automatic powders
       cost twice as much and are a different product. */
    not: /\b(auto|automatic|machine|satc)\b/i,
    units: ['kg'],
  },
  bathSoap: {
    label: 'Bath soap',
    match: /\b(bath soap|t\/soap|toilet soap|beauty bar|soap)\b/i,
    not: /\b(laundry|green bar|bar soap (un)?wrapped|dish|liquid|holder|hand ?wash|h\/soap|body wash|shower|powder|baby|dog|banded|pack|dispenser|dish|tissue oil)\b/i,
    units: ['kg', 'count'],
    each: [{ unit: 'kg', min: 0.05, max: 0.3 }, { unit: 'count', min: 1, max: 1 }],
  },
  toiletPaper: {
    label: 'Toilet paper',
    match: /\b(toilet (tissues?|rolls?|paper)|t\/tissue|bathroom tissue|b\/room tissu\w*|bthr?o*m tissue)\b/i,
    not: /\b(clean\w*|gel|duck|block|insert|holder|wet|facial|oil)\b/i,
    units: ['count'],
  },
  milk: {
    label: 'Long-life milk',
    match: /\b(uht|long ?life|sterili[sz]ed)\b/i,
    also: /\bmilk\b/i,
    not: /\b(choc\w*|flav\w*|strawberry|banana|lactose|low fat|2%|skim\w*|cream|maheu|buttermilk|mini|coffee|lemon|krush)\b/i,
    units: ['l'],
  },
  bread: {
    label: 'Bread',
    match: /\bbread\b/i,
    not: /\b(crumbs|sticks|grissini|pan|short|rolls?|provita|mix|flour|garlic|pita|naan|bin|knife|board|half|toast\w*|bis|biscuits?)\b/i,
    units: ['count', 'kg'],
    each: [{ unit: 'count', min: 1, max: 1 }, { unit: 'kg', min: 0.6, max: 0.8 }],
  },
  margarine: {
    label: 'Margarine',
    match: /\b(margarine|marg)\b/i,
    units: ['kg'],
  },
  peanutButter: {
    label: 'Peanut butter',
    match: /\b(peanut butter|p\/butter)\b/i,
    not: /\b(biscuits?|bites|porridge|instant|cookies|dog|bobtail)\b/i,
    units: ['l', 'kg'],
  },
  kapenta: {
    label: 'Matemba (kapenta)',
    match: /\b(kapenta|matemba)\b/i,
    units: ['kg'],
  },
  chicken: {
    label: 'Mixed chicken portions',
    match: /\b(mixed portions?|m\/portions|chicken (mixed )?portions?|c\/portion|braai pack)\b/i,
    not: /\b(mozzarella|cheese)\b/i,
    units: ['kg'],
  },
  eggs: {
    label: 'Eggs',
    match: /\beggs?\b/i,
    not: /\b(easter|choc\w*|lindt|mallow|marshmallow|speckled|ring|lifter|scotch|boiled|omelette|noodles?|lasagn\w*|colour|free|cup|poacher|timer|cooker|beacon)\b/i,
    units: ['count'],
  },
  toothpaste: {
    label: 'Toothpaste',
    match: /\b(toothpaste|tooth paste|t\/paste?|t\/past)\b/i,
    not: /\b(brush|toothbrush|kids)\b/i,
    units: ['l', 'kg'],
  },
  beef: {
    label: 'Beef (stewing)',
    match: /\b(stewing beef|beef stew|stew(ing)? beef|beef shin|brisket|beef chuck|chuck|stewing steak|beef cubes|braising)\b/i,
    not: /\b(soup|flav\w*|seas\w*|spice|tin|tinned|dog|cat|pie)\b/i,
    units: ['kg'],
  },
  sausages: {
    label: 'Sausages',
    match: /\b(sausages?|boerewors|wors)\b/i,
    not: /\b(rolls?|dog|bites|cocktail|chipolata|frankfurt\w*|vienna|droewors|care)\b/i,
    units: ['kg'],
  },
  pasta: {
    label: 'Macaroni or pasta',
    match: /\b(macaroni|spaghetti|pasta|penne|fusilli|quills|elbow)\b/i,
    not: /\b(sauce|in tomato|salad|tin|ready|meal|noodles?|purity|paarmans|bolog\w*|lasagn\w*)\b/i,
    units: ['kg'],
  },
  mazoe: {
    label: 'Mazoe Orange Crush',
    match: /\bmazoe\b/i,
    also: /\borange\b/i,
    not: /\b(light|lite|less sugar|zero)\b/i,
    units: ['l'],
  },
} satisfies Record<string, Kind>

export type KindId = keyof typeof KINDS

/**
 * One line of a basket: a kind, the pack it comes in and how many.
 * `size` null means counted as it comes: two heads of cabbage, ten
 * loaves, three bars of soap. A size without a count ("beef, 5 kg") is
 * a count of one.
 */
type Line = { kind: KindId; size: { qty: number; unit: Unit } | null; count: number }

export type PresetBasket = {
  id: string
  label: string
  /** Who it is for, in a few words. */
  blurb: string
  /** The household it is sized for, for choosing one by household. */
  people: [number, number]
  lines: Line[]
}

const kg = (qty: number) => ({ qty, unit: 'kg' as const })
const l = (qty: number) => ({ qty, unit: 'l' as const })
const n = (qty: number) => ({ qty, unit: 'count' as const })
const each = null

export const PRESETS: PresetBasket[] = [
  {
    id: 'survival',
    label: 'Survival',
    blurb: 'The bare minimum',
    people: [1, 2],
    lines: [
      { kind: 'mealie', size: kg(10), count: 1 },
      { kind: 'oil', size: l(2), count: 1 },
      { kind: 'brownSugar', size: kg(2), count: 1 },
      { kind: 'rice', size: kg(2), count: 1 },
      { kind: 'salt', size: kg(0.5), count: 1 },
      { kind: 'tea', size: kg(0.25), count: 1 },
      { kind: 'sugarBeans', size: kg(0.5), count: 1 },
      { kind: 'soya', size: kg(0.5), count: 2 },
      { kind: 'cabbage', size: each, count: 2 },
      { kind: 'tomatoes', size: kg(2), count: 1 },
      { kind: 'onions', size: kg(2), count: 1 },
      { kind: 'greenBar', size: kg(1), count: 1 },
      { kind: 'bathSoap', size: each, count: 2 },
      { kind: 'toiletPaper', size: n(4), count: 1 },
    ],
  },
  {
    id: 'small-family',
    label: 'Small family',
    blurb: 'Standard monthly basics',
    people: [2, 3],
    lines: [
      { kind: 'mealie', size: kg(10), count: 1 },
      { kind: 'oil', size: l(2), count: 1 },
      { kind: 'brownSugar', size: kg(2), count: 1 },
      { kind: 'rice', size: kg(5), count: 1 },
      { kind: 'flour', size: kg(2), count: 1 },
      { kind: 'salt', size: kg(1), count: 1 },
      { kind: 'tea', size: kg(0.25), count: 1 },
      { kind: 'milk', size: l(1), count: 3 },
      { kind: 'bread', size: each, count: 10 },
      { kind: 'margarine', size: kg(0.5), count: 1 },
      { kind: 'sugarBeans', size: kg(1), count: 1 },
      { kind: 'soya', size: kg(0.5), count: 2 },
      { kind: 'kapenta', size: kg(0.5), count: 1 },
      { kind: 'chicken', size: kg(2), count: 1 },
      { kind: 'eggs', size: n(30), count: 1 },
      { kind: 'tomatoes', size: kg(3), count: 1 },
      { kind: 'onions', size: kg(3), count: 1 },
      { kind: 'cabbage', size: each, count: 2 },
      { kind: 'greenBar', size: kg(1), count: 1 },
      { kind: 'washingPowder', size: kg(1), count: 1 },
      { kind: 'bathSoap', size: each, count: 3 },
      { kind: 'toothpaste', size: l(0.1), count: 1 },
      { kind: 'toiletPaper', size: n(10), count: 1 },
    ],
  },
  {
    id: 'medium-family',
    label: 'Medium family',
    blurb: 'Standard essentials and vegetables',
    people: [4, 5],
    lines: [
      { kind: 'mealie', size: kg(10), count: 2 },
      { kind: 'oil', size: l(2), count: 2 },
      { kind: 'brownSugar', size: kg(2), count: 2 },
      { kind: 'rice', size: kg(5), count: 1 },
      { kind: 'flour', size: kg(2), count: 2 },
      { kind: 'salt', size: kg(1), count: 1 },
      { kind: 'tea', size: kg(0.25), count: 1 },
      { kind: 'milk', size: l(1), count: 6 },
      { kind: 'bread', size: each, count: 15 },
      { kind: 'margarine', size: kg(0.5), count: 1 },
      { kind: 'peanutButter', size: l(0.375), count: 1 },
      { kind: 'sugarBeans', size: kg(2), count: 1 },
      { kind: 'soya', size: kg(0.5), count: 2 },
      { kind: 'kapenta', size: kg(0.5), count: 1 },
      { kind: 'chicken', size: kg(5), count: 1 },
      { kind: 'eggs', size: n(30), count: 2 },
      { kind: 'tomatoes', size: kg(3), count: 1 },
      { kind: 'onions', size: kg(3), count: 1 },
      { kind: 'cabbage', size: each, count: 4 },
      { kind: 'potatoes', size: kg(10), count: 1 },
      { kind: 'greenBar', size: kg(1), count: 2 },
      { kind: 'washingPowder', size: kg(2), count: 1 },
      { kind: 'bathSoap', size: each, count: 4 },
      { kind: 'toothpaste', size: l(0.1), count: 2 },
      { kind: 'toiletPaper', size: n(10), count: 1 },
    ],
  },
  {
    id: 'large-family',
    label: 'Large family',
    blurb: 'Bulk essentials',
    people: [6, 12],
    lines: [
      { kind: 'mealie', size: kg(10), count: 3 },
      { kind: 'oil', size: l(2), count: 3 },
      { kind: 'brownSugar', size: kg(2), count: 3 },
      { kind: 'whiteSugar', size: kg(2), count: 1 },
      { kind: 'rice', size: kg(5), count: 2 },
      { kind: 'flour', size: kg(2), count: 4 },
      { kind: 'salt', size: kg(1), count: 2 },
      { kind: 'tea', size: kg(0.25), count: 2 },
      { kind: 'milk', size: l(1), count: 12 },
      { kind: 'bread', size: each, count: 30 },
      { kind: 'margarine', size: kg(0.5), count: 2 },
      { kind: 'peanutButter', size: l(0.375), count: 2 },
      { kind: 'sugarBeans', size: kg(2), count: 2 },
      { kind: 'soya', size: kg(0.5), count: 4 },
      { kind: 'kapenta', size: kg(0.5), count: 2 },
      { kind: 'chicken', size: kg(5), count: 2 },
      { kind: 'beef', size: kg(5), count: 1 },
      { kind: 'eggs', size: n(30), count: 3 },
      { kind: 'tomatoes', size: kg(5), count: 1 },
      { kind: 'onions', size: kg(5), count: 1 },
      { kind: 'cabbage', size: each, count: 6 },
      { kind: 'potatoes', size: kg(15), count: 1 },
      { kind: 'greenBar', size: kg(1), count: 3 },
      { kind: 'washingPowder', size: kg(2), count: 2 },
      { kind: 'bathSoap', size: each, count: 8 },
      { kind: 'toothpaste', size: l(0.1), count: 3 },
      { kind: 'toiletPaper', size: n(10), count: 2 },
    ],
  },
  {
    id: 'premium',
    label: 'Premium',
    blurb: 'Essentials, pantry extras and more meat',
    people: [4, 5],
    lines: [
      { kind: 'mealie', size: kg(10), count: 2 },
      { kind: 'oil', size: l(2), count: 2 },
      { kind: 'brownSugar', size: kg(2), count: 2 },
      { kind: 'basmati', size: kg(5), count: 1 },
      { kind: 'flour', size: kg(2), count: 2 },
      { kind: 'salt', size: kg(1), count: 1 },
      { kind: 'tea', size: kg(0.25), count: 1 },
      { kind: 'milk', size: l(1), count: 6 },
      { kind: 'bread', size: each, count: 15 },
      { kind: 'margarine', size: kg(0.5), count: 2 },
      { kind: 'peanutButter', size: l(0.375), count: 2 },
      { kind: 'sugarBeans', size: kg(2), count: 1 },
      { kind: 'kapenta', size: kg(0.5), count: 1 },
      { kind: 'chicken', size: kg(5), count: 1 },
      { kind: 'beef', size: kg(3), count: 1 },
      { kind: 'sausages', size: kg(2), count: 1 },
      { kind: 'eggs', size: n(30), count: 2 },
      { kind: 'tomatoes', size: kg(3), count: 1 },
      { kind: 'onions', size: kg(3), count: 1 },
      { kind: 'cabbage', size: each, count: 4 },
      { kind: 'potatoes', size: kg(10), count: 1 },
      { kind: 'pasta', size: kg(0.5), count: 4 },
      { kind: 'mazoe', size: l(2), count: 2 },
      { kind: 'greenBar', size: kg(1), count: 2 },
      { kind: 'washingPowder', size: kg(2), count: 1 },
      { kind: 'bathSoap', size: each, count: 4 },
      { kind: 'toothpaste', size: l(0.1), count: 2 },
      { kind: 'toiletPaper', size: n(10), count: 2 },
    ],
  },
]

export const presetById = (id: string) => PRESETS.find((p) => p.id === id) ?? null

/** The basket sized for a household: the family baskets by head count. */
export function presetForHousehold(people: number): PresetBasket {
  const families = PRESETS.filter((p) => p.id.endsWith('-family'))
  return families.find((p) => people >= p.people[0] && people <= p.people[1])
    ?? (people < 2 ? families[0] : families[families.length - 1])
}

/* What a thing counted as it comes is counted in: loaves, heads, bars. */
const COUNT_WORD: Partial<Record<KindId, [string, string]>> = {
  bread: ['loaf', 'loaves'],
  cabbage: ['head', 'heads'],
  bathSoap: ['bar', 'bars'],
}

/** "15 loaves", "1 head". */
function countOf(kind: KindId, n: number): string {
  const [one, many] = COUNT_WORD[kind] ?? ['item', 'items']
  return `${n} ${n === 1 ? one : many}`
}

/** "Mealie-meal", "10 kg" or "2 heads". */
export function lineWants(line: Line): string {
  if (!line.size) return countOf(line.kind, line.count)
  const size = line.size.unit === 'count'
    ? `${line.size.qty}${line.kind === 'eggs' ? '-egg tray' : line.kind === 'toiletPaper' ? '-roll pack' : '-pack'}`
    : sizeLabel(line.size.qty, line.size.unit)
  return line.count === 1 ? size : `${line.count} × ${size}`
}

export function kindLabel(kind: KindId): string {
  return KINDS[kind].label
}

/**
 * The aisles a basket is laid out in, in the order a list is read.
 * Every kind is in exactly one (tests/preset-baskets.test.ts).
 */
export const GROUPS: { id: string; label: string; kinds: KindId[] }[] = [
  { id: 'staples', label: 'Staples', kinds: ['mealie', 'rice', 'basmati', 'flour', 'pasta', 'bread'] },
  { id: 'pantry', label: 'Oil, sugar and spreads', kinds: ['oil', 'sugar', 'brownSugar', 'whiteSugar', 'salt', 'tea', 'margarine', 'peanutButter', 'mazoe'] },
  { id: 'protein', label: 'Meat, fish and beans', kinds: ['chicken', 'beef', 'sausages', 'kapenta', 'sugarBeans', 'soya'] },
  { id: 'dairy', label: 'Milk and eggs', kinds: ['milk', 'eggs'] },
  { id: 'veg', label: 'Vegetables', kinds: ['cabbage', 'tomatoes', 'onions', 'potatoes'] },
  { id: 'home', label: 'Cleaning and toiletries', kinds: ['greenBar', 'washingPowder', 'bathSoap', 'toothpaste', 'toiletPaper'] },
]

export const ALL_KINDS = Object.keys(KINDS) as KindId[]

/**
 * The basket kinds a product belongs to, by the same rules the baskets
 * are priced with. For analysis that has to classify products exactly as
 * the baskets do (research/beyond-inflation).
 */
export function kindsOf(p: { name: string; unit: string | null }): KindId[] {
  return ALL_KINDS.filter((k) => {
    const kind = KINDS[k] as Kind
    return kind.match.test(p.name) && (!kind.also || kind.also.test(p.name)) && !kind.not?.test(p.name) && kind.units.includes((p.unit ?? 'count') as Unit)
  })
}

/* ------------------------------------------------------------------ */
/* Resolving a line against the shelf                                  */
/* ------------------------------------------------------------------ */

export type ResolvedLine = {
  kind: KindId
  label: string
  /** What the basket asks for: "2 × 2 kg". */
  wants: string
  product: PooledProduct | null
  /** How many of the product's pack make up the line. */
  packs: number
  /** What is bought, in a shopper's words: "2 × 10 kg", "5 kg", "15 loaves". Empty when unpriced. */
  buys: string
  /** Said when the shelf could not supply the pack asked for exactly. */
  note: string | null
}

/**
 * What is bought, the way it is said at a till.
 *
 * A thing counted as it comes is counted in its own word — fifteen
 * loaves, four heads of cabbage — not as a bare "15", which read as a
 * price or a pack size. One pack is just the pack: "5 kg", not
 * "1 × 5 kg".
 */
function buysText(line: Line, product: PooledProduct, packs: number): string {
  if (!line.size) {
    const words = countOf(line.kind, packs)
    const unit = product.unit
    return unit === 'kg' || unit === 'l' ? `${words} of ${sizeLabel(product.packQty, unit)}` : words
  }
  if (!product.pack) return countOf(line.kind, packs)
  return packs === 1 ? product.pack : packsText(packs, product.pack)
}

const near = (a: number, b: number) => Math.abs(a - b) <= 0.02 * Math.max(a, b)
/* Ten 1 kg bags make a 10 kg one; twenty 500 g packets do not make a
   bag of mealie-meal anyone buys. */
const MAX_MAKE_UP = 10
/* How far a stand-in pack may be from the one asked for, either way. */
const MAX_NEAREST = 2.5

/**
 * The typical product of a group: the lower of the two middles, so
 * never the dearest of two.
 *
 * A price a third of the group's middle or three times it is somebody's
 * till error (a 5 kg bag of flour at twenty cents), not a cheap brand,
 * and is set aside first. Only within one pack size: across a kind, a
 * 200 g snack and a 10 kg pocket are not comparable per kilogram.
 */
function middle(list: PooledProduct[]): PooledProduct {
  const byPrice = list.slice().sort((a, b) => a.median - b.median || b.sources - a.sources)
  const mid = byPrice[Math.floor((byPrice.length - 1) / 2)].median
  const sane = byPrice.filter((p) => p.median >= mid / 3 && p.median <= mid * 3)
  const pool = sane.length ? sane : byPrice
  return pool[Math.floor((pool.length - 1) / 2)]
}

function candidates(shelf: PooledProduct[], kind: Kind): PooledProduct[] {
  return shelf.filter(
    (p) =>
      p.median > 0 &&
      kind.match.test(p.name) &&
      (!kind.also || kind.also.test(p.name)) &&
      !kind.not?.test(p.name) &&
      kind.units.includes((p.unit ?? 'count') as Unit),
  )
}

export function resolveLine(shelf: PooledProduct[], line: Line): ResolvedLine {
  const r = resolveProduct(shelf, line)
  return { ...r, buys: r.product ? buysText(line, r.product, r.packs) : '' }
}

function resolveProduct(shelf: PooledProduct[], line: Line): Omit<ResolvedLine, 'buys'> {
  const kind = KINDS[line.kind] as Kind
  const base = { kind: line.kind, label: kind.label, wants: lineWants(line) }
  const found = candidates(shelf, kind)
  if (!found.length) return { ...base, product: null, packs: 0, note: null }

  /* Counted as it comes: a loaf, a head, a bar of soap. */
  if (!line.size) {
    const ones = kind.each
      ? found.filter((p) => kind.each!.some((e) => p.unit === e.unit && p.packQty >= e.min && p.packQty <= e.max))
      : found
    if (!ones.length) return { ...base, product: null, packs: 0, note: null }
    return { ...base, product: middle(ones), packs: line.count, note: null }
  }

  const want = line.size
  /* A 375 ml jar of peanut butter and a 375 g one are the same jar. */
  const sameUnit = found.filter((p) => p.unit === want.unit || (want.unit !== 'count' && p.unit !== 'count'))

  const exact = sameUnit.filter((p) => near(p.packQty, want.qty))
  if (exact.length) return { ...base, product: middle(exact), packs: line.count, note: null }

  /* Packs that add up to it: 2 kg of tomatoes as two 1 kg packs. The
     largest such pack, because buying a 10 kg bag as ten 1 kg ones is
     not what anybody does. */
  const divides = sameUnit
    .filter((p) => p.packQty < want.qty && want.qty / p.packQty <= MAX_MAKE_UP && near(Math.round(want.qty / p.packQty) * p.packQty, want.qty))
    .sort((a, b) => b.packQty - a.packQty)
  if (divides.length) {
    const size = divides[0].packQty
    const pick = middle(divides.filter((p) => p.packQty === size))
    const packs = Math.round(want.qty / size) * line.count
    return { ...base, product: pick, packs, note: `as ${packsText(packs, pick.pack)}` }
  }

  /* The nearest pack on the shelf, as many as come closest, if it is
     near enough to stand for what was asked: a 9-roll pack for a
     10-roll one, not a 20 kg market bucket for a 500 g bag. Nothing
     near enough, and the line is named as unpriced rather than priced
     as something else. */
  const close = sameUnit.filter((p) => Math.max(p.packQty / want.qty, want.qty / p.packQty) <= MAX_NEAREST)
  if (!close.length) return { ...base, product: null, packs: 0, note: null }
  const nearest = close.slice().sort((a, b) => Math.abs(Math.log(a.packQty / want.qty)) - Math.abs(Math.log(b.packQty / want.qty)))[0]
  const pick = middle(close.filter((p) => p.packQty === nearest.packQty))
  const packs = Math.max(1, Math.round((want.qty * line.count) / pick.packQty))
  return { ...base, product: pick, packs, note: `nearest on the shelf: ${packsText(packs, pick.pack)}` }
}

export type PricedPreset = {
  preset: PresetBasket
  lines: ResolvedLine[]
  total: number
  /** Lines the shelf could not price, by name. */
  missing: string[]
}

/** A basket, resolved against today's shelf and added up. */
export async function pricePreset(preset: PresetBasket): Promise<PricedPreset> {
  const { products } = await pooledProducts({ pageSize: 1_000_000 })
  const lines = preset.lines.map((line) => resolveLine(products, line))
  const total = lines.reduce((sum, l) => sum + (l.product ? l.product.median * l.packs : 0), 0)
  return {
    preset,
    lines,
    total: Number(total.toFixed(2)),
    missing: lines.filter((l) => !l.product).map((l) => l.label),
  }
}

/**
 * A basket, as the planner holds it: the products, and how many packs of
 * each. Two lines resolving to one product (never, today) add up.
 */
export async function presetSelection(preset: PresetBasket): Promise<{ ids: string[]; quantities: Record<string, number>; priced: PricedPreset }> {
  const priced = await pricePreset(preset)
  const quantities: Record<string, number> = {}
  for (const l of priced.lines) if (l.product) quantities[l.product.id] = (quantities[l.product.id] ?? 0) + l.packs
  return { ids: Object.keys(quantities), quantities, priced }
}

/** A preset, resolved and priced the way the planner prices any basket. */
export async function priceProfile(preset: PresetBasket, adults = 1, children = 0) {
  const { ids, quantities, priced } = await presetSelection(preset)
  if (!ids.length) return null
  const shelf = new Map(priced.lines.filter((l) => l.product).map((l) => [l.product!.id, l.product!]))
  const items = ids.map((id) => ({ itemId: id, name: shelf.get(id)!.name, unit: shelf.get(id)!.unit }))
  const picked = await pickedBasketCost(items, adults, children, 'USD', quantities)
  return picked ? { ids, quantities, priced: picked, lines: priced.lines } : null
}

/**
 * The shelf a first-time picker should open on: the kinds the baskets
 * are made of, a few packs of each, the commonest first.
 */
export async function staplesShelf(limit = 48): Promise<PooledProduct[]> {
  const { products } = await pooledProducts({ pageSize: 1_000_000 })
  const out: PooledProduct[] = []
  const taken = new Set<string>()
  for (const kind of Object.values(KINDS) as Kind[]) {
    const hits = candidates(products, kind)
      .filter((p) => !taken.has(p.id))
      .sort((a, b) => b.sources - a.sources || a.median - b.median)
      .slice(0, 3)
    for (const h of hits) {
      taken.add(h.id)
      out.push(h)
    }
  }
  return out.slice(0, limit)
}

/* The aisles a household shops in. Not the government's fee schedule,
   the mobile bundles or the pump, which share the pooled shelf. */
const SHOP_CATEGORIES = new Set([
  'food-staples', 'food-produce', 'food-protein', 'food-dairy', 'personal-care', 'household-goods', 'alcohol',
])

/**
 * The picker's shelf, one page at a time.
 *
 * With no search it opens on the staples the baskets are made of and
 * carries on into the rest of the shop, most widely priced first; with
 * one it is every priced product whose name has all the words. The
 * order is fixed for a given search, so pages never repeat or skip.
 */
export async function shelfPage(query: string, offset: number, limit: number): Promise<{ items: PooledProduct[]; more: boolean }> {
  const all = await shopShelf(query)
  return { items: all.slice(offset, offset + limit), more: offset + limit < all.length }
}

/**
 * Whether a product name answers a search: every word of the search
 * starts a word of the name. "oil" finds "C/OIL" and "COOKING OIL", not
 * "BOILED RICE"; "rice" finds rice, not "PRICE". Null for a search too
 * short to mean anything.
 */
export function shelfMatcher(query: string): ((name: string) => boolean) | null {
  const words = query.trim().toLowerCase().split(/\s+/).filter((w) => w.length >= 2).slice(0, 4)
  if (!words.length) return null
  const starts = words.map((w) => new RegExp(`(?:^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i'))
  return (name) => starts.every((re) => re.test(name))
}

async function shopShelf(query: string): Promise<PooledProduct[]> {
  const { products } = await pooledProducts({ pageSize: 1_000_000 })
  const shop = products.filter((p) => p.median > 0 && SHOP_CATEGORIES.has(p.categoryId))
  const byReach = (a: PooledProduct, b: PooledProduct) => b.sources - a.sources || a.name.localeCompare(b.name) || a.packQty - b.packQty

  const match = shelfMatcher(query)
  if (match) return shop.filter((p) => match(p.name)).sort(byReach)

  const staples = await staplesShelf(Number.MAX_SAFE_INTEGER)
  const first = new Set(staples.map((p) => p.id))
  return [...staples, ...shop.filter((p) => !first.has(p.id)).sort(byReach)]
}

/* ------------------------------------------------------------------ */
/* The front page's basket                                             */
/* ------------------------------------------------------------------ */

export type HouseholdBasket = {
  /** "Medium family basket". */
  label: string
  presetId: string
  lines: { itemId: string; name: string; qty: string; monthly: number }[]
  total: number
  /** Lines the shelf could not price, named. */
  missing: string[]
  asOf: string | null
}

/** The family basket sized for a household, priced by the pack. */
export async function householdBasket(adults: number, children: number): Promise<HouseholdBasket | null> {
  const preset = presetForHousehold(adults + children)
  const priced = await pricePreset(preset)
  const lines = priced.lines
    .filter((l) => l.product)
    .map((l) => ({
      itemId: l.product!.id,
      name: l.product!.name,
      qty: l.buys,
      monthly: Number((l.product!.median * l.packs).toFixed(2)),
    }))
  if (!lines.length) return null
  return {
    label: `${preset.label} basket`,
    presetId: preset.id,
    lines,
    /* The sum of the rows as shown, so the figure above them adds up. */
    total: Number(lines.reduce((sum, l) => sum + l.monthly, 0).toFixed(2)),
    missing: priced.missing,
    asOf: priced.lines.reduce<string | null>((a, l) => (l.product?.observedAt && (!a || l.product.observedAt > a) ? l.product.observedAt : a), null),
  }
}

/* ------------------------------------------------------------------ */
/* A basket, laid out by aisle                                         */
/* ------------------------------------------------------------------ */

export type BasketViewLine = {
  kind: KindId
  /** "Mealie-meal". */
  label: string
  /** What the basket asks for. */
  wants: string
  /** What is bought, as the shelf sells it; empty when unpriced. */
  buys: string
  /** Only for a stand-in pack: what was asked for, and what was nearest. */
  note: string | null
  product: { id: string; name: string; price: number; sources: number } | null
  /** The line's cost this month, rounded to the cent; 0 when unpriced. */
  cost: number
}

export type BasketView = {
  id: string
  label: string
  blurb: string
  people: [number, number]
  /** The sum of the priced lines as shown. */
  total: number
  lineCount: number
  missing: string[]
  asOf: string | null
  groups: { id: string; label: string; subtotal: number; lines: BasketViewLine[] }[]
  /** The products and pack counts, for handing the basket to the planner. */
  plan: { ids: string[]; quantities: Record<string, number> }
}

/**
 * A basket as its own page lays it out: every line, priced, in the
 * aisles it would be shopped in, with the lines the shelf cannot price
 * today still in their place, named.
 */
export async function basketView(id: string): Promise<BasketView | null> {
  const preset = presetById(id)
  if (!preset) return null
  const priced = await pricePreset(preset)

  const lines: BasketViewLine[] = priced.lines.map((l) => ({
    kind: l.kind,
    label: l.label,
    wants: l.wants,
    buys: l.buys,
    /* "as 3 × 1 kg" is already said by what is bought; only a stand-in
       pack is worth a word of its own. */
    note: l.note?.startsWith('nearest') ? `Nearest to ${l.wants}` : null,
    product: l.product
      ? { id: l.product.id, name: l.product.name, price: Number(l.product.median.toFixed(2)), sources: l.product.sources }
      : null,
    cost: l.product ? Number((l.product.median * l.packs).toFixed(2)) : 0,
  }))

  const groups = GROUPS.map((g) => {
    const mine = lines.filter((l) => g.kinds.includes(l.kind))
    return { id: g.id, label: g.label, subtotal: Number(mine.reduce((s, l) => s + l.cost, 0).toFixed(2)), lines: mine }
  }).filter((g) => g.lines.length > 0)

  const quantities: Record<string, number> = {}
  for (const l of priced.lines) if (l.product) quantities[l.product.id] = (quantities[l.product.id] ?? 0) + l.packs

  return {
    id: preset.id,
    label: `${preset.label} basket`,
    blurb: preset.blurb,
    people: preset.people,
    total: Number(lines.reduce((s, l) => s + l.cost, 0).toFixed(2)),
    lineCount: lines.length,
    missing: priced.missing,
    asOf: priced.lines.reduce<string | null>((a, l) => (l.product?.observedAt && (!a || l.product.observedAt > a) ? l.product.observedAt : a), null),
    groups,
    plan: { ids: Object.keys(quantities), quantities },
  }
}

/* ------------------------------------------------------------------ */
/* What a kind of thing costs, for the assistant                       */
/* ------------------------------------------------------------------ */

/* The shopper's word for a thing, to the kind the baskets use. The
   assistant then answers "what does sugar cost" from the same products
   the baskets are priced from, not from a looser classifier that counts
   icing sugar and 100 ml olive oils. */
const ALIASES: [RegExp, KindId][] = [
  [/^(sugar|white sugar|brown sugar)$/, 'sugar'],
  [/^(cooking oil|oil|vegetable oil|sunflower oil)$/, 'oil'],
  [/^(mealie[- ]?meal|maize[- ]?meal|roller meal|mealie)$/, 'mealie'],
  [/^(bread|a loaf|loaf|loaf of bread)$/, 'bread'],
  [/^(eggs?|a tray of eggs)$/, 'eggs'],
  [/^rice$/, 'rice'],
  [/^basmati( rice)?$/, 'basmati'],
  [/^salt$/, 'salt'],
  [/^(flour|self[- ]raising flour)$/, 'flour'],
  [/^(milk|long[- ]life milk|uht milk)$/, 'milk'],
  [/^(tea|tea leaves)$/, 'tea'],
  [/^margarine$/, 'margarine'],
  [/^peanut butter$/, 'peanutButter'],
  [/^(kapenta|matemba)$/, 'kapenta'],
  [/^(chicken|chicken portions|mixed portions)$/, 'chicken'],
  [/^(washing powder|laundry powder)$/, 'washingPowder'],
  [/^(bath soap|soap)$/, 'bathSoap'],
  [/^(green bar|laundry soap|bar soap)$/, 'greenBar'],
  [/^toothpaste$/, 'toothpaste'],
  [/^(toilet paper|toilet rolls?|toilet tissue)$/, 'toiletPaper'],
  [/^tomato(es)?$/, 'tomatoes'],
  [/^onions?$/, 'onions'],
  [/^potato(es)?$/, 'potatoes'],
  [/^cabbages?$/, 'cabbage'],
  [/^(beans|sugar beans)$/, 'sugarBeans'],
  [/^(soya|soya chunks|soya mince)$/, 'soya'],
  [/^(pasta|macaroni|spaghetti)$/, 'pasta'],
  [/^(sausages?|boerewors|wors)$/, 'sausages'],
  [/^(beef|stewing beef|stew beef)$/, 'beef'],
]

export function kindFor(term: string): KindId | null {
  const t = term.trim().toLowerCase().replace(/\s+/g, ' ')
  return ALIASES.find(([rx]) => rx.test(t))?.[1] ?? null
}

export type KindPrices = {
  label: string
  unit: Unit
  /** Per unit: the middle, and the middle half of the shelf. */
  typical: number
  low: number
  high: number
  products: number
  /** The packs it is usually sold in, commonest first, each at its typical price. */
  packs: { pack: string; typical: number; products: number }[]
}

export async function kindPrices(kind: KindId): Promise<KindPrices | null> {
  const def = KINDS[kind] as Kind
  const { products } = await pooledProducts({ pageSize: 1_000_000 })
  const found = candidates(products, def)
  if (!found.length) return null

  /* The unit most of it is sold in: sugar by the kilogram, eggs by the egg. */
  const byUnit = new Map<Unit, PooledProduct[]>()
  for (const p of found) byUnit.set(p.unit as Unit, [...(byUnit.get(p.unit as Unit) ?? []), p])
  const [unit, list] = [...byUnit.entries()].sort((a, b) => b[1].length - a[1].length)[0]

  const per = list.map((p) => p.unitPrice).sort((a, b) => a - b)
  const at = (q: number) => per[Math.min(per.length - 1, Math.floor(q * per.length))]

  const groups = new Map<string, PooledProduct[]>()
  for (const p of list) groups.set(p.packKey, [...(groups.get(p.packKey) ?? []), p])
  const packs = [...groups.values()]
    .sort((a, b) => b.length - a.length || a[0].packQty - b[0].packQty)
    .slice(0, 3)
    .map((g) => ({ pack: g[0].pack, typical: Number(middle(g).median.toFixed(2)), products: g.length }))

  return {
    label: def.label,
    unit,
    typical: Number(at(0.5).toFixed(2)),
    low: Number(at(0.25).toFixed(2)),
    high: Number(at(0.75).toFixed(2)),
    products: list.length,
    packs,
  }
}
