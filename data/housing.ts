/**
 * Suburbs and housing reference ranges.
 *
 * ---------------------------------------------------------------------
 * PROVENANCE — read this before trusting any figure here.
 *
 * These are NOT observed prices. Zimbabwean property portals disallow
 * crawling their residential listings, so there is no legitimate
 * observation stream for rent, and the platform holds one current rent
 * observation in total.
 *
 * Rent is also the largest line in almost every household budget. Leaving
 * it out produces a "total" that is wrong by more than everything else
 * combined, which is worse than a clearly-labelled reference band.
 *
 * So these are editorial reference bands: deliberately wide, graded LOW
 * confidence everywhere they are used, shown to the user as reference
 * rather than data, and superseded automatically by community submissions
 * and real listings as those arrive. They exist so housing appears in a
 * budget with an honest label, not so the platform can claim to know rents.
 * ---------------------------------------------------------------------
 */

/**
 * Density tier, which is how Zimbabwean urban housing actually segments —
 * a legacy of planning law, and still the strongest predictor of rent.
 */
export type Tier = 'low-density' | 'medium-density' | 'high-density'

export type Suburb = {
  id: string
  name: string
  cityId: string
  tier: Tier
}

export const SUBURBS: Suburb[] = [
  /* ---- Bulawayo ---- */
  { id: 'byo-kumalo', name: 'Kumalo', cityId: 'bulawayo-city', tier: 'low-density' },
  { id: 'byo-hillside', name: 'Hillside', cityId: 'bulawayo-city', tier: 'low-density' },
  { id: 'byo-burnside', name: 'Burnside', cityId: 'bulawayo-city', tier: 'low-density' },
  { id: 'byo-famona', name: 'Famona', cityId: 'bulawayo-city', tier: 'low-density' },
  { id: 'byo-suburbs', name: 'Suburbs', cityId: 'bulawayo-city', tier: 'medium-density' },
  { id: 'byo-northend', name: 'North End', cityId: 'bulawayo-city', tier: 'medium-density' },
  { id: 'byo-bradfield', name: 'Bradfield', cityId: 'bulawayo-city', tier: 'medium-density' },
  { id: 'byo-selborne-park', name: 'Selborne Park', cityId: 'bulawayo-city', tier: 'medium-density' },
  { id: 'byo-nkulumane', name: 'Nkulumane', cityId: 'bulawayo-city', tier: 'high-density' },
  { id: 'byo-pumula', name: 'Pumula', cityId: 'bulawayo-city', tier: 'high-density' },
  { id: 'byo-luveve', name: 'Luveve', cityId: 'bulawayo-city', tier: 'high-density' },
  { id: 'byo-cowdray-park', name: 'Cowdray Park', cityId: 'bulawayo-city', tier: 'high-density' },

  /* ---- Harare ---- */
  { id: 'hre-borrowdale', name: 'Borrowdale', cityId: 'harare-city', tier: 'low-density' },
  { id: 'hre-highlands', name: 'Highlands', cityId: 'harare-city', tier: 'low-density' },
  { id: 'hre-mount-pleasant', name: 'Mount Pleasant', cityId: 'harare-city', tier: 'low-density' },
  { id: 'hre-avondale', name: 'Avondale', cityId: 'harare-city', tier: 'low-density' },
  { id: 'hre-greendale', name: 'Greendale', cityId: 'harare-city', tier: 'medium-density' },
  { id: 'hre-marlborough', name: 'Marlborough', cityId: 'harare-city', tier: 'medium-density' },
  { id: 'hre-mabelreign', name: 'Mabelreign', cityId: 'harare-city', tier: 'medium-density' },
  { id: 'hre-belvedere', name: 'Belvedere', cityId: 'harare-city', tier: 'medium-density' },
  { id: 'hre-waterfalls', name: 'Waterfalls', cityId: 'harare-city', tier: 'medium-density' },
  { id: 'hre-budiriro', name: 'Budiriro', cityId: 'harare-city', tier: 'high-density' },
  { id: 'hre-glen-view', name: 'Glen View', cityId: 'harare-city', tier: 'high-density' },
  { id: 'hre-mbare', name: 'Mbare', cityId: 'harare-city', tier: 'high-density' },
]

export type PropertyType = 'room' | 'cottage' | 'flat' | 'house'

export const PROPERTY_TYPES: { id: PropertyType; label: string }[] = [
  { id: 'room', label: 'Single room' },
  { id: 'cottage', label: 'Cottage' },
  { id: 'flat', label: 'Flat / apartment' },
  { id: 'house', label: 'House' },
]

/**
 * Monthly USD bands by tier, property type and bedroom count.
 *
 * Bands are wide on purpose. A narrow band would imply a precision that
 * reference figures cannot carry, and Zimbabwean rents vary enormously
 * with condition, water supply and whether the landlord wants USD cash.
 */
type Band = { min: number; max: number }

const BANDS: Record<Tier, Partial<Record<PropertyType, Record<number, Band>>>> = {
  'low-density': {
    room: { 1: { min: 80, max: 150 } },
    cottage: { 1: { min: 150, max: 280 }, 2: { min: 220, max: 400 } },
    flat: { 1: { min: 200, max: 350 }, 2: { min: 300, max: 500 }, 3: { min: 420, max: 700 } },
    house: { 2: { min: 350, max: 600 }, 3: { min: 500, max: 900 }, 4: { min: 750, max: 1500 } },
  },
  'medium-density': {
    room: { 1: { min: 50, max: 100 } },
    cottage: { 1: { min: 100, max: 180 }, 2: { min: 150, max: 260 } },
    flat: { 1: { min: 130, max: 230 }, 2: { min: 200, max: 330 }, 3: { min: 280, max: 450 } },
    house: { 2: { min: 220, max: 380 }, 3: { min: 300, max: 550 }, 4: { min: 450, max: 800 } },
  },
  'high-density': {
    room: { 1: { min: 30, max: 70 } },
    cottage: { 1: { min: 60, max: 120 }, 2: { min: 90, max: 160 } },
    flat: { 1: { min: 80, max: 150 }, 2: { min: 120, max: 220 }, 3: { min: 170, max: 300 } },
    house: { 2: { min: 130, max: 250 }, 3: { min: 180, max: 330 }, 4: { min: 260, max: 480 } },
  },
}

/**
 * Every major city, positioned against Harare.
 *
 * Eight of the ten cities held no rent at all, so any "where is cheaper"
 * question dropped them rather than answering — which is worse than an
 * estimate, because a reader takes an absent city for one we have nothing
 * to say about rather than one we simply have not collected.
 *
 * ZIMSTAT cannot close this. Its monthly release carries provincial
 * inflation RATES and a single national poverty line; a rate tells you how
 * fast prices move, never what a thing costs, and the national poverty
 * line is one figure for the whole country. There is no published
 * provincial cost level to read off.
 *
 * So these are editorial positions against Harare, reasoned from what
 * each place is: the capital sets the ceiling; Bulawayo runs below it;
 * Victoria Falls is a tourist economy that prices in US dollars and sits
 * high despite its size; Chitungwiza is a dormitory town whose rents sit
 * well under the city it commutes into; the provincial centres fall
 * between. They are labelled estimates everywhere they surface, and the
 * rent research collector overwrites them with real asking prices for
 * each city as it runs.
 */
const CITY_FACTOR: Record<string, number> = {
  'harare-city': 1.0,
  'bulawayo-city': 0.88,
  'victoria-falls': 0.95,
  'mutare': 0.78,
  'gweru': 0.72,
  'kwekwe': 0.68,
  'kadoma': 0.66,
  'masvingo-city': 0.70,
  'chinhoyi': 0.66,
  'chitungwiza': 0.58,
}

/**
 * Cities whose bands come from the factor above rather than from their
 * own suburbs. Harare and Bulawayo are excluded: they have real suburbs
 * seeded, and those average into something better than a factor.
 */
const FACTOR_CITIES = Object.keys(CITY_FACTOR).filter(
  (id) => !SUBURBS.some((s) => s.cityId === id),
)

export type HousingSeedRow = {
  cityId: string
  suburbId: string | null
  propertyType: PropertyType
  bedrooms: number
  monthlyMin: number
  monthlyMax: number
}

/** Every suburb × property type × bedroom combination the bands cover. */
export function housingSeedRows(): HousingSeedRow[] {
  const rows: HousingSeedRow[] = []
  for (const s of SUBURBS) {
    const byType = BANDS[s.tier]
    /* The bands are written against Harare. Applying a suburb's own city
       factor is the difference between a model and a lookup table: without
       it Kumalo and Borrowdale both returned $500–900 for a three-bedroom
       house, so the whole suburb question was cosmetic and Bulawayo came
       out as expensive as Harare. */
    const factor = CITY_FACTOR[s.cityId] ?? 1
    for (const [propertyType, byBedrooms] of Object.entries(byType)) {
      for (const [bedrooms, band] of Object.entries(byBedrooms as Record<number, Band>)) {
        rows.push({
          cityId: s.cityId,
          suburbId: s.id,
          propertyType: propertyType as PropertyType,
          bedrooms: Number(bedrooms),
          monthlyMin: Math.round(band.min * factor),
          monthlyMax: Math.round(band.max * factor),
        })
      }
    }
  }

  /* A city-level fallback for someone who has not picked a suburb — the
     common case on first use.

     Averaged across that city's own suburbs rather than from one shared
     band. The shared band was the same table for every city, so Harare
     and Bulawayo came out to the identical figure and any "which city is
     cheaper" comparison was a tie by construction. Averaging over each
     city's actual mix of low, medium and high-density suburbs at least
     derives the difference from something we hold instead of asserting
     one.

     Widened, because the suburb is unknown: spanning every tier exactly
     would be literally true and practically useless — a three-bedroom
     house in Harare reading "$180–$900" tells nobody anything. This
     leans on the middle of that city's market and stretches to admit the
     uncertainty. Picking a suburb sharpens it, and researched listings
     replace it entirely. */
  for (const cityId of [...new Set(SUBURBS.map((s) => s.cityId))]) {
    const tiers = SUBURBS.filter((s) => s.cityId === cityId).map((s) => s.tier)
    if (!tiers.length) continue

    const shapes = new Map<string, { propertyType: PropertyType; bedrooms: number }>()
    for (const tier of new Set(tiers)) {
      for (const [propertyType, byBedrooms] of Object.entries(BANDS[tier] ?? {})) {
        for (const bedrooms of Object.keys(byBedrooms as Record<number, Band>)) {
          shapes.set(`${propertyType}:${bedrooms}`, {
            propertyType: propertyType as PropertyType,
            bedrooms: Number(bedrooms),
          })
        }
      }
    }

    for (const { propertyType, bedrooms } of shapes.values()) {
      const bands = tiers
        .map((tier) => BANDS[tier]?.[propertyType]?.[bedrooms])
        .filter((b): b is Band => b != null)
      if (!bands.length) continue

      const min = bands.reduce((t, b) => t + b.min, 0) / bands.length
      const max = bands.reduce((t, b) => t + b.max, 0) / bands.length

      rows.push({
        cityId,
        suburbId: null,
        propertyType,
        bedrooms,
        monthlyMin: Math.round(min * 0.8),
        monthlyMax: Math.round(max * 1.25),
      })
    }
  }

  /* The cities with no suburbs of their own. Harare's medium-density
     band is the reference, scaled by the city's position and widened the
     same way the suburb-derived fallbacks are, because the suburb is
     unknown here as well. */
  const reference = BANDS['medium-density']
  for (const cityId of FACTOR_CITIES) {
    const factor = CITY_FACTOR[cityId]
    for (const [propertyType, byBedrooms] of Object.entries(reference)) {
      for (const [bedrooms, band] of Object.entries(byBedrooms as Record<number, Band>)) {
        rows.push({
          cityId,
          suburbId: null,
          propertyType: propertyType as PropertyType,
          bedrooms: Number(bedrooms),
          monthlyMin: Math.round(band.min * factor * 0.8),
          monthlyMax: Math.round(band.max * factor * 1.25),
        })
      }
    }
  }

  return rows
}

export const HOUSING_BASIS_NOTE =
  'Typical of suburbs like this one, not a price observed in it. Rental listings cannot be collected, so this is a compiled band for this kind of suburb in this city. Researched listings and community submissions replace it as they arrive.'
