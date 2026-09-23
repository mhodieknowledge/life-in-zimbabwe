/**
 * Seed reference data.
 *
 * Geography, currency eras and the category taxonomy. These are structural
 * facts about Zimbabwe, not observations — no prices live here.
 */

export const PROVINCES = [
  { id: 'harare', name: 'Harare', lat: -17.8292, lon: 31.0522 },
  { id: 'bulawayo', name: 'Bulawayo', lat: -20.1594, lon: 28.5886 },
  { id: 'manicaland', name: 'Manicaland', lat: -18.9216, lon: 32.1746 },
  { id: 'mash-central', name: 'Mashonaland Central', lat: -16.7745, lon: 31.0779 },
  { id: 'mash-east', name: 'Mashonaland East', lat: -18.1897, lon: 31.5533 },
  { id: 'mash-west', name: 'Mashonaland West', lat: -17.4833, lon: 29.8167 },
  { id: 'masvingo', name: 'Masvingo', lat: -20.0637, lon: 30.8277 },
  { id: 'mat-north', name: 'Matabeleland North', lat: -18.5333, lon: 27.45 },
  { id: 'mat-south', name: 'Matabeleland South', lat: -21.05, lon: 29.0 },
  { id: 'midlands', name: 'Midlands', lat: -19.45, lon: 29.8167 },
] as const

/**
 * `statName` matches the province label ZIMSTAT uses in its provincial
 * inflation tables, so official statistics join cleanly onto our geography.
 */
export const PROVINCE_STAT_NAMES: Record<string, string> = {
  Harare: 'harare',
  Bulawayo: 'bulawayo',
  Manicaland: 'manicaland',
  'Mash Central': 'mash-central',
  'Mash East': 'mash-east',
  'Mash West': 'mash-west',
  Masvingo: 'masvingo',
  'Mat North': 'mat-north',
  'Mat South': 'mat-south',
  Midlands: 'midlands',
}

export const CITIES = [
  { id: 'harare-city', name: 'Harare', province: 'harare', lat: -17.8292, lon: 31.0522, population: 1849600, isMajor: true },
  { id: 'bulawayo-city', name: 'Bulawayo', province: 'bulawayo', lat: -20.1594, lon: 28.5886, population: 665940, isMajor: true },
  { id: 'chitungwiza', name: 'Chitungwiza', province: 'harare', lat: -18.0128, lon: 31.0756, population: 371244, isMajor: true },
  { id: 'mutare', name: 'Mutare', province: 'manicaland', lat: -18.9707, lon: 32.6709, population: 224802, isMajor: true },
  { id: 'gweru', name: 'Gweru', province: 'midlands', lat: -19.4514, lon: 29.8154, population: 158233, isMajor: true },
  { id: 'kwekwe', name: 'Kwekwe', province: 'midlands', lat: -18.9281, lon: 29.8149, population: 107000, isMajor: true },
  { id: 'kadoma', name: 'Kadoma', province: 'mash-west', lat: -18.3333, lon: 29.9167, population: 116000, isMajor: true },
  { id: 'masvingo-city', name: 'Masvingo', province: 'masvingo', lat: -20.0637, lon: 30.8277, population: 90286, isMajor: true },
  { id: 'chinhoyi', name: 'Chinhoyi', province: 'mash-west', lat: -17.3667, lon: 30.2, population: 84000, isMajor: true },
  { id: 'victoria-falls', name: 'Victoria Falls', province: 'mat-north', lat: -17.9243, lon: 25.8572, population: 33060, isMajor: true },
  { id: 'bindura', name: 'Bindura', province: 'mash-central', lat: -17.3019, lon: 31.3306, population: 46275, isMajor: false },
  { id: 'marondera', name: 'Marondera', province: 'mash-east', lat: -18.1853, lon: 31.5514, population: 61000, isMajor: false },
  { id: 'gwanda', name: 'Gwanda', province: 'mat-south', lat: -20.9389, lon: 29.0086, population: 20227, isMajor: false },
  { id: 'hwange', name: 'Hwange', province: 'mat-north', lat: -18.3647, lon: 26.4981, population: 33201, isMajor: false },
  { id: 'redcliff', name: 'Redcliff', province: 'midlands', lat: -19.0333, lon: 29.7833, population: 33425, isMajor: false },
] as const

export const MARKETS = [
  { id: 'mbare-musika', name: 'Mbare Musika', parentId: 'harare-city', province: 'harare' },
] as const

/**
 * Zimbabwe changed currency inside our data window. ZWL observations from
 * 2020 and ZiG observations from 2026 are not comparable, and any chart
 * spanning the boundary must render a visible break rather than a line.
 */
export const CURRENCY_ERAS = [
  {
    id: 'usd',
    code: 'USD',
    name: 'United States dollar',
    validFrom: '2009-01-01',
    validTo: null,
    redenominationFactor: null,
    note: 'In continuous use through multi-currency and dual-currency periods. The stable unit of account for most durable comparisons.',
  },
  {
    id: 'zwl',
    code: 'ZWL',
    name: 'Zimbabwe dollar (RTGS)',
    validFrom: '2019-02-22',
    validTo: '2024-04-05',
    redenominationFactor: 2498.72,
    note: 'Replaced by ZiG on 5 April 2024. Values are NOT comparable across the boundary without conversion; the platform renders an explicit era break instead of interpolating.',
  },
  {
    id: 'zwg',
    code: 'ZWG',
    name: 'Zimbabwe Gold (ZiG)',
    validFrom: '2024-04-05',
    validTo: null,
    redenominationFactor: null,
    note: 'Introduced 5 April 2024 at a conversion of 2,498.72 ZWL per ZiG. ISO code ZWG, symbol ZiG.',
  },
] as const

type Cat = {
  id: string
  name: string
  slug: string
  domain: string
  isEssential: boolean
  volatility: 'high' | 'medium' | 'low' | 'static'
  coicopCode?: string
  parentId?: string
  description?: string
  sortOrder: number
}

/**
 * COICOP codes align our taxonomy to the divisions ZIMSTAT reports CPI
 * against, so official inflation can be attached to our own categories.
 */
export const CATEGORIES: Cat[] = [
  { id: 'food', name: 'Food & non-alcoholic drinks', slug: 'food', domain: 'food', isEssential: true, volatility: 'high', coicopCode: '01', sortOrder: 10,
    description: 'Groceries, fresh produce and staples — the largest and most volatile share of most Zimbabwean household budgets.' },
  { id: 'food-staples', parentId: 'food', name: 'Staples', slug: 'food-staples', domain: 'food', isEssential: true, volatility: 'medium', coicopCode: '01.1', sortOrder: 11 },
  { id: 'food-produce', parentId: 'food', name: 'Fresh produce', slug: 'food-produce', domain: 'food', isEssential: true, volatility: 'high', coicopCode: '01.1.7', sortOrder: 12 },
  { id: 'food-protein', parentId: 'food', name: 'Meat, fish & eggs', slug: 'food-protein', domain: 'food', isEssential: true, volatility: 'high', coicopCode: '01.1.2', sortOrder: 13 },
  { id: 'food-dairy', parentId: 'food', name: 'Dairy', slug: 'food-dairy', domain: 'food', isEssential: true, volatility: 'medium', coicopCode: '01.1.4', sortOrder: 14 },

  { id: 'alcohol', name: 'Alcohol & tobacco', slug: 'alcohol-tobacco', domain: 'other', isEssential: false, volatility: 'medium', coicopCode: '02', sortOrder: 20 },
  { id: 'clothing', name: 'Clothing & footwear', slug: 'clothing', domain: 'personal', isEssential: false, volatility: 'low', coicopCode: '03', sortOrder: 30 },

  { id: 'housing', name: 'Housing', slug: 'housing', domain: 'housing', isEssential: true, volatility: 'low', coicopCode: '04', sortOrder: 40,
    description: 'Rent, rates and maintenance. Typically the largest single line in a household budget, and the hardest to source — see our methodology on why we do not scrape rental listings.' },
  { id: 'water', name: 'Water', slug: 'water', domain: 'water', isEssential: true, volatility: 'low', coicopCode: '04.4', sortOrder: 41 },
  { id: 'electricity', name: 'Electricity', slug: 'electricity', domain: 'energy', isEssential: true, volatility: 'low', coicopCode: '04.5.1', sortOrder: 42,
    description: 'ZETDC domestic supply is billed on a stepped tariff, so the cost of a unit depends on how many you have already used this month.' },
  { id: 'gas', name: 'Gas & other fuels', slug: 'gas', domain: 'energy', isEssential: true, volatility: 'medium', coicopCode: '04.5.2', sortOrder: 43 },

  { id: 'household-goods', name: 'Household goods', slug: 'household-goods', domain: 'household', isEssential: false, volatility: 'low', coicopCode: '05', sortOrder: 50 },
  { id: 'health', name: 'Health', slug: 'health', domain: 'health', isEssential: true, volatility: 'low', coicopCode: '06', sortOrder: 60 },

  { id: 'transport', name: 'Transport', slug: 'transport', domain: 'transport', isEssential: true, volatility: 'medium', coicopCode: '07', sortOrder: 70,
    description: 'Fuel, public transport fares, vehicle licensing, tolls and running costs.' },
  { id: 'fuel', parentId: 'transport', name: 'Fuel', slug: 'fuel', domain: 'transport', isEssential: true, volatility: 'medium', coicopCode: '07.2.2', sortOrder: 71 },
  { id: 'public-transport', parentId: 'transport', name: 'Public transport', slug: 'public-transport', domain: 'transport', isEssential: true, volatility: 'medium', coicopCode: '07.3', sortOrder: 72 },
  { id: 'vehicle-costs', parentId: 'transport', name: 'Vehicle ownership', slug: 'vehicle-ownership', domain: 'transport', isEssential: false, volatility: 'static', coicopCode: '07.2', sortOrder: 73 },

  { id: 'communications', name: 'Communications', slug: 'communications', domain: 'communications', isEssential: true, volatility: 'low', coicopCode: '08', sortOrder: 80,
    description: 'Mobile airtime and data, and fixed internet. Increasingly non-discretionary for work, school and banking.' },
  { id: 'mobile', parentId: 'communications', name: 'Mobile', slug: 'mobile', domain: 'communications', isEssential: true, volatility: 'low', coicopCode: '08.2', sortOrder: 81 },
  { id: 'internet', parentId: 'communications', name: 'Internet', slug: 'internet', domain: 'communications', isEssential: true, volatility: 'low', coicopCode: '08.3', sortOrder: 82 },

  { id: 'recreation', name: 'Recreation & culture', slug: 'recreation', domain: 'other', isEssential: false, volatility: 'low', coicopCode: '09', sortOrder: 90 },
  { id: 'education', name: 'Education', slug: 'education', domain: 'education', isEssential: true, volatility: 'static', coicopCode: '10', sortOrder: 100 },
  { id: 'restaurants', name: 'Restaurants & takeaways', slug: 'restaurants', domain: 'other', isEssential: false, volatility: 'medium', coicopCode: '11', sortOrder: 110 },

  { id: 'personal-care', name: 'Personal care', slug: 'personal-care', domain: 'personal', isEssential: true, volatility: 'medium', coicopCode: '12.1', sortOrder: 120 },
  { id: 'financial', name: 'Financial services', slug: 'financial', domain: 'financial', isEssential: true, volatility: 'static', coicopCode: '12.6', sortOrder: 121,
    description: 'Bank charges, mobile money fees and transfer costs — a meaningful recurring expense in a cash-constrained economy.' },
  { id: 'government-fees', name: 'Government fees', slug: 'government-fees', domain: 'other', isEssential: false, volatility: 'static', sortOrder: 130,
    description: 'Passports, national IDs, licences, certificates and fines.' },
  { id: 'insurance', name: 'Insurance', slug: 'insurance', domain: 'financial', isEssential: false, volatility: 'static', coicopCode: '12.5', sortOrder: 140 },
]

export const SOURCES = [
  { id: 'zimstat', name: 'ZIMSTAT (Zimbabwe National Statistics Agency)', kind: 'official', homepageUrl: 'https://zimstat.co.zw/',
    licenceNote: 'National statistics office. Publications are public documents; we cite and link every figure to its release.',
    robotsPolicy: 'No restriction observed 2026-09-18. WordPress REST API and PDF releases.', defaultConfidence: 0.95 },
  { id: 'zimpricecheck', name: 'ZimPriceCheck', kind: 'aggregator', homepageUrl: 'https://zimpricecheck.com/',
    licenceNote: 'robots.txt carries the Cloudflare content-signal explanatory block with no directives set, so no permission is granted or restricted by signal, and no path is disallowed. Collected politely, rate-limited, cached, and attributed with a link on every figure.',
    robotsPolicy: 'No Disallow and no Content-Signal value observed 2026-09-18.', defaultConfidence: 0.75 },
  { id: 'tm-picknpay', name: 'TM Pick n Pay online', kind: 'retailer', homepageUrl: 'https://tmpnponline.co.zw/',
    licenceNote: 'The shop\u2019s own ordering catalogue, read through its public JSON endpoint. One reading among several; no price is reported as theirs.',
    robotsPolicy: 'Public ordering API, no key required (2026-09-20).', defaultConfidence: 0.85 },
  { id: 'greens', name: 'Greens Supermarket online', kind: 'retailer', homepageUrl: 'https://greensonline.co.zw/',
    licenceNote: 'WooCommerce Store API, public by design. One reading among several.',
    robotsPolicy: 'Public Store API (2026-09-20).', defaultConfidence: 0.85 },
  { id: 'spar', name: 'SPAR Zimbabwe online', kind: 'retailer', homepageUrl: 'https://www.spar.co.zw/',
    licenceNote: 'The shop\u2019s own ordering catalogue, queried by product name. Supplies product photographs as well as a second price.',
    robotsPolicy: 'Public ordering API, no key required (2026-09-20).', defaultConfidence: 0.85 },
  { id: 'inasi', name: 'iNasi exchange rates', kind: 'aggregator', homepageUrl: 'https://inasi.co.zw/',
    licenceNote: 'Republishes the Reserve Bank of Zimbabwe daily rate, with bid and ask, carrying the RBZ date each figure was set on. Used because rbz.co.zw itself is behind a challenge page and cannot be read directly. Used with the operator\u2019s permission.',
    robotsPolicy: 'Public JSON endpoint, no key required (2026-09-20).', defaultConfidence: 0.9 },
  { id: 'zinara', name: 'ZINARA', kind: 'official', homepageUrl: 'https://www.zinara.co.zw/',
    licenceNote: 'The road authority\u2019s own published toll schedule, in both currencies. Taken from the body that sets it rather than from an aggregator repeating it.',
    robotsPolicy: 'Public schedule page (2026-09-20).', defaultConfidence: 0.95 },
  { id: 'techzim', name: 'Techzim Tools', kind: 'aggregator', homepageUrl: 'https://tools.techzim.co.zw/',
    licenceNote: 'No robots.txt served (404). Used for the historical fuel series; attributed with a link.',
    robotsPolicy: 'robots.txt returns 404 (2026-09-18).', defaultConfidence: 0.7 },
  { id: 'er-api', name: 'open.er-api.com', kind: 'aggregator', homepageUrl: 'https://www.exchangerate-api.com/',
    licenceNote: 'Free public endpoint, no key required. Used to corroborate the official USD/ZWG rate only; it does not observe informal or cash rates.',
    robotsPolicy: 'Public API.', defaultConfidence: 0.8 },
  { id: 'internet-archive', name: 'Internet Archive (Wayback Machine)', kind: 'aggregator', homepageUrl: 'https://web.archive.org/',
    licenceNote: 'Used only to read archived copies of pages we already collect from, for dates before collection began. Every figure keeps the source that published it; this is the route, not the source.',
    robotsPolicy: 'robots.txt returns 404 (2026-09-23).', defaultConfidence: 0.8 },
  { id: 'zetdc', name: 'ZETDC (Zimbabwe Electricity Transmission and Distribution Company)', kind: 'official', homepageUrl: 'https://www.zetdc.co.zw/',
    licenceNote: 'State utility. Gazetted tariffs.', robotsPolicy: 'Reachable 2026-09-18.', defaultConfidence: 0.95 },
  { id: 'community', name: 'ZiMINDEX contributors', kind: 'community', homepageUrl: null,
    licenceNote: 'Submitted by users under the contribution terms. Moderated before publication.',
    robotsPolicy: null, defaultConfidence: 0.45 },
  { id: 'editorial', name: 'ZiMINDEX editorial estimate', kind: 'editorial', homepageUrl: null,
    licenceNote: 'Modelled values produced by the ZiMINDEX team where collection is not possible or not permitted. Always labelled as an estimate and never presented as an observation.',
    robotsPolicy: null, defaultConfidence: 0.4 },
]

export const RETAILERS = [
  { id: 'ok', name: 'OK Zimbabwe', kind: 'supermarket' },
  { id: 'picknpay', name: 'Pick n Pay', kind: 'supermarket' },
  { id: 'choppies', name: 'Choppies', kind: 'supermarket' },
  { id: 'foodworld', name: 'FoodWorld', kind: 'supermarket' },
  { id: 'tm', name: 'TM Pick n Pay', kind: 'supermarket' },
  { id: 'bonmarche', name: 'Bon Marché', kind: 'supermarket' },
  { id: 'saimart', name: 'Sai Mart', kind: 'supermarket' },
  /* SPAR trades here and belongs in the list. No price is taken from
     their site — SPAR prices arrive from community submissions — but
     their public catalogue is where the product photographs come from,
     one per product type, fetched by scripts/fetch-product-images.mts. */
  { id: 'spar', name: 'SPAR Zimbabwe', kind: 'supermarket' },
  { id: 'greens', name: 'Greens Supermarket', kind: 'supermarket' },
  { id: 'mbare', name: 'Mbare Musika traders', kind: 'market', locationId: 'mbare-musika' },
  { id: 'zetdc-r', name: 'ZETDC', kind: 'utility' },
  { id: 'econet', name: 'Econet', kind: 'mno' },
  { id: 'netone', name: 'NetOne', kind: 'mno' },
  { id: 'telecel', name: 'Telecel', kind: 'mno' },
  { id: 'liquid', name: 'Liquid Home (ZOL)', kind: 'isp' },
  { id: 'telone', name: 'TelOne', kind: 'isp' },
  { id: 'utande', name: 'Utande', kind: 'isp' },
  { id: 'gov', name: 'Government of Zimbabwe', kind: 'government' },
  { id: 'zinara', name: 'ZINARA', kind: 'government' },
]

/** Local trade units used by Zimbabwean markets, normalised to canonical units. */
export const UNIT_CONVERSIONS: Record<string, { unit: string; factor: number; note?: string }> = {
  kg: { unit: 'kg', factor: 1 },
  g: { unit: 'kg', factor: 0.001 },
  '500g': { unit: 'kg', factor: 0.5 },
  l: { unit: 'l', factor: 1 },
  ml: { unit: 'l', factor: 0.001 },
  sandak: { unit: 'kg', factor: 30, note: 'Mbare Musika sandak, approx 30kg average' },
  box: { unit: 'kg', factor: 9, note: 'Mbare Musika tomato box, approx 9kg average' },
  pocket: { unit: 'kg', factor: 10, note: 'Standard onion/potato pocket, 10kg' },
  bundle: { unit: 'kg', factor: 6.5, note: 'Leafy greens bundle, approx 6.5kg average' },
  crate: { unit: 'kg', factor: 20, note: 'Standard produce crate, approx 20kg' },
  head: { unit: 'count', factor: 1, note: 'Sold per head (cabbage, lettuce)' },
  cane: { unit: 'count', factor: 1, note: 'Sugarcane sold per cane, approx 2kg' },
  packet: { unit: 'kg', factor: 1, note: 'Standard 1kg packet unless stated' },
  each: { unit: 'count', factor: 1 },
  kwh: { unit: 'kwh', factor: 1 },
  gb: { unit: 'gb', factor: 1 },
  month: { unit: 'month', factor: 1 },
  litre: { unit: 'l', factor: 1 },
}
