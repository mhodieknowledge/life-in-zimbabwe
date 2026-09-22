/**
 * Display taxonomy.
 *
 * Maps the database's COICOP-aligned categories onto the groupings a person
 * actually thinks in, with an icon for each. Presentation only — the
 * underlying category ids and data are untouched.
 */

export type ExploreGroup = {
  id: string
  name: string
  hint: string
  icon: string
  /** Category ids rolled into this group, in priority order. */
  categories: string[]
  /** Where the tile links. */
  href: string
}

export const EXPLORE_GROUPS: ExploreGroup[] = [
  {
    id: 'food',
    name: 'Food',
    hint: 'Groceries & produce',
    icon: 'shopping_basket',
    categories: ['food', 'food-produce', 'food-staples', 'food-protein', 'food-dairy'],
    /* Food goes to the shelf, not to a category page.
     *
     * /products and /cost-of-living/food-produce showed the same items
     * from the same table, and only one of them can put a quantity in a
     * basket and hand the total to a budget. Sending a reader who
     * clicked "Food" to the page that cannot do that was the clearest
     * symptom of the two surfaces overlapping. */
    href: '/products',
  },
  {
    id: 'housing',
    name: 'Housing',
    hint: 'Rent & rates',
    icon: 'home_work',
    categories: ['housing'],
    href: '/cost-of-living/housing',
  },
  {
    id: 'transport',
    name: 'Transport',
    hint: 'Fuel & fares',
    icon: 'directions_car',
    categories: ['transport', 'fuel', 'public-transport', 'vehicle-ownership'],
    href: '/cost-of-living/transport',
  },
  {
    id: 'utilities',
    name: 'Utilities',
    hint: 'Power & water',
    icon: 'bolt',
    categories: ['electricity', 'water', 'gas'],
    href: '/cost-of-living/electricity',
  },
  {
    id: 'communications',
    name: 'Connectivity',
    hint: 'Data & internet',
    icon: 'wifi',
    categories: ['communications', 'mobile', 'internet'],
    href: '/cost-of-living/mobile',
  },
  {
    id: 'government',
    name: 'Government',
    hint: 'Fees & licences',
    icon: 'account_balance',
    categories: ['government-fees', 'vehicle-ownership'],
    href: '/cost-of-living/government-fees',
  },
]

/** Icon per category id, for headers and rows. */
export const CATEGORY_ICONS: Record<string, string> = {
  food: 'shopping_basket',
  'food-produce': 'nutrition',
  'food-staples': 'grocery',
  'food-protein': 'egg',
  'food-dairy': 'water_drop',
  housing: 'home_work',
  water: 'water_drop',
  electricity: 'bolt',
  gas: 'local_fire_department',
  transport: 'directions_car',
  fuel: 'local_gas_station',
  'public-transport': 'directions_bus',
  'vehicle-ownership': 'car_repair',
  communications: 'wifi',
  mobile: 'smartphone',
  internet: 'router',
  education: 'school',
  health: 'health_and_safety',
  'household-goods': 'chair',
  'personal-care': 'soap',
  clothing: 'apparel',
  alcohol: 'local_bar',
  recreation: 'sports_esports',
  restaurants: 'restaurant',
  financial: 'account_balance_wallet',
  'government-fees': 'account_balance',
  insurance: 'shield',
}

export function categoryIcon(id: string): string {
  return CATEGORY_ICONS[id] ?? 'label'
}

/** Short, concrete subtitles. One line, never a paragraph. */
export const CATEGORY_SUBTITLE: Record<string, string> = {
  electricity: 'Current ZETDC tariff',
  'food-produce': 'Mbare Musika market prices',
  fuel: 'ZERA ceiling prices',
  'government-fees': 'Statutory fees & fines',
  mobile: 'Econet bundles',
  transport: 'Fuel, tolls & licensing',
  housing: 'Rent & rates',
  gas: 'LP gas',
  alcohol: 'Beer, wine & spirits',
  'vehicle-ownership': 'Licensing & inspection',
}

export function categorySubtitle(id: string): string | undefined {
  return CATEGORY_SUBTITLE[id]
}

/* ------------------------------------------------------------------ */
/* Facets — in-category filters derived from item names                */
/* ------------------------------------------------------------------ */

export type Facet = { id: string; label: string; match: RegExp }

/**
 * Per-category filters.
 *
 * Government fees in particular mixes licences, identity documents and
 * traffic fines under one category; without facets the page is an
 * undifferentiated list of several hundred rows.
 */
export const FACETS: Record<string, Facet[]> = {
  'government-fees': [
    { id: 'fines', label: 'Fines', match: /\b(fine|offence|failure|fail to|not |permit |unlawful|contraven)/i },
    { id: 'ids', label: 'IDs & certificates', match: /\b(passport|identity|id\b|birth|death|certificate|registration)\b/i },
    { id: 'licences', label: 'Licences', match: /\b(licence|license|permit|disc|radio|tv)\b/i },
  ],
  'food-produce': [
    { id: 'vegetables', label: 'Vegetables', match: /\b(tomato|onion|cabbage|covo|rape|tsunga|carrot|potato|pepper|cucumber|pea|bean|broccoli|cauliflower|marrow|pumpkin|beetroot|okra|butternut|lettuce|garlic|ginger|spinach|taro|madhumbe)/i },
    { id: 'fruit', label: 'Fruit', match: /\b(banana|apple|orange|pineapple|mango|avocado|pawpaw|papaya|grape|lemon|naartjie|watermelon|guava|peach)/i },
    { id: 'staples', label: 'Staples & dried', match: /\b(maize|dried|kapenta|matemba|mopane|madora|worm|grain|nuts?)\b/i },
  ],
  transport: [
    { id: 'fuel', label: 'Fuel', match: /\b(petrol|diesel|paraffin|blend)\b/i },
    { id: 'tolls', label: 'Tolls', match: /\b(toll|vehicle|bus|truck|haulage|minibus)\b/i },
  ],
  mobile: [
    { id: 'data', label: 'Data', match: /\b(data|mb|gb|bundle)\b/i },
    { id: 'voice', label: 'Voice & SMS', match: /\b(voice|call|sms|minute)\b/i },
  ],
}

export function facetsFor(categoryId: string): Facet[] {
  return FACETS[categoryId] ?? []
}

/**
 * The government fees an ordinary person actually needs.
 *
 * The database holds over four hundred government-fee records, and the
 * overwhelming majority are traffic-fine schedules quoted by statute —
 * "Drive motor vehicle with a pane of safety glass which is not permanently
 * marked... S.I. 129/15 s 54 3 Level 2". Those are real records worth
 * keeping and worth searching, but leading with them answers a question
 * almost nobody came to ask.
 *
 * This is the short list of documents people actually queue for. Each id is
 * checked against the database at render time, so an entry that stops being
 * collected disappears rather than showing a blank row.
 */
export type CuratedFee = {
  id: string
  label: string
  /** What you are actually queueing for, in the words people use. */
  purpose: string
  icon: string
  /**
   * What else you pay at the same counter, on top of the gazetted fee.
   *
   * The passport is the clearest case: the fee is $150 and everybody who
   * has applied says $170, because a $20 application fee is collected
   * with it. Showing only the gazetted figure is accurate and useless —
   * it is not the number you need in your hand.
   */
  alsoPay?: { amount: number; label: string }
}

export const EVERYDAY_GOVERNMENT_FEES: CuratedFee[] = [
  { id: 'national-id-initial-registration-for-persons-above-18-years', label: 'National ID', purpose: 'Your first ID at eighteen', icon: 'label' },
  { id: 'ordinary-passport', label: 'Passport', purpose: 'Ordinary application', icon: 'public', alsoPay: { amount: 20, label: 'application fee' } },
  { id: 'emergency-passport', label: 'Emergency passport', purpose: 'When you cannot wait', icon: 'bolt', alsoPay: { amount: 20, label: 'application fee' } },
  { id: 'initial-birth-certifcate-for-persons-above-six-years', label: 'Birth certificate', purpose: 'First copy, over six years old', icon: 'receipt_long' },
  { id: 'initial-death-certificate', label: 'Death certificate', purpose: 'First copy', icon: 'receipt_long' },
  { id: 'urgent-birthdeath-certicate', label: 'Urgent certificate', purpose: 'Birth or death, same day', icon: 'schedule' },
  { id: 'replacement-of-lost-or-defaced-metal-or-plastic-id-document-resident', label: 'Replace a plastic ID', purpose: 'Lost or damaged', icon: 'label' },
  { id: 'replacement-of-lost-or-torn-paper-id-document', label: 'Replace a paper ID', purpose: 'Lost or torn', icon: 'receipt_long' },
  { id: 'for-fingerprint-clearance', label: 'Police clearance', purpose: 'Fingerprint clearance letter', icon: 'shield' },
  { id: 'home-tv-licence-includes-radio', label: 'Home TV licence', purpose: 'Includes the radio licence', icon: 'router' },
  { id: 'home-radio-licence-urban', label: 'Home radio licence', purpose: 'Urban household', icon: 'wifi' },
  { id: 'private-car-radio-licence', label: 'Car radio licence', purpose: 'Private vehicle', icon: 'directions_car' },
]

/**
 * Rows that are collection artefacts rather than Zimbabwean fees.
 *
 * The passport source carries a comparison table of neighbouring
 * countries' fees; its link text was parsed as an item name.
 */
export function isCollectionArtefact(name: string): boolean {
  return /opens official source in a new tab/i.test(name)
}

/* ------------------------------------------------------------------ */
/* Transport, split the way a household is split                       */
/* ------------------------------------------------------------------ */

/**
 * Whether you have a car is the only question that matters here.
 *
 * Someone who takes a kombi has no use for the diesel price, and someone
 * who drives has no use for the inDrive rate. Showing both to everyone
 * meant the page was half irrelevant whoever read it, and the irrelevant
 * half was usually on top.
 */
export type TransportSide = 'car' | 'no-car'

export const TRANSPORT_SIDES: { id: TransportSide; label: string; hint: string; icon: string }[] = [
  { id: 'no-car', label: 'I use public transport', hint: 'Kombis, buses, inDrive, taxis', icon: 'directions_bus' },
  { id: 'car', label: 'I drive', hint: 'Fuel, tolls, licensing', icon: 'directions_car' },
]

/**
 * What belongs on each side, matched on the item name.
 *
 * Order matters, and the toll test has to come first. A toll schedule
 * names the vehicle it applies to, so "Toll, bus" and "Toll, minibus"
 * both contain the word bus — and matching the fare words first filed
 * ZINARA's bus toll under public transport, where it read as the price
 * of a bus ticket. It is something a driver pays, never a passenger.
 */
export function transportSideFor(name: string): TransportSide {
  if (/\btoll|licence|license|inspection|registration|number plate|log ?book/i.test(name)) return 'car'
  if (/kombi|\bbus|indrive|in drive|taxi|fare|commuter/i.test(name)) return 'no-car'
  if (/petrol|diesel|fuel|litre/i.test(name)) return 'car'
  /* Anything unrecognised is a running cost of owning something. */
  return 'car'
}
