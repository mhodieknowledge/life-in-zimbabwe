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
    for (const [propertyType, byBedrooms] of Object.entries(byType)) {
      for (const [bedrooms, band] of Object.entries(byBedrooms as Record<number, Band>)) {
        rows.push({
          cityId: s.cityId,
          suburbId: s.id,
          propertyType: propertyType as PropertyType,
          bedrooms: Number(bedrooms),
          monthlyMin: band.min,
          monthlyMax: band.max,
        })
      }
    }
  }

  /* A city-level fallback for someone who has not picked a suburb — the
     common case on first use.
     
     Built from the medium-density band, widened, rather than spanning
     every tier. Spanning would be literally true and practically useless:
     a three-bedroom house in Harare would read "$180–$900", which tells
     nobody anything. The middle of the market, stretched to acknowledge
     that the suburb is unknown, is the more useful honest answer — and
     picking a suburb sharpens it. */
  for (const cityId of [...new Set(SUBURBS.map((s) => s.cityId))]) {
    const mid = BANDS['medium-density']
    for (const [propertyType, byBedrooms] of Object.entries(mid)) {
      for (const [bedrooms, band] of Object.entries(byBedrooms as Record<number, Band>)) {
        rows.push({
          cityId,
          suburbId: null,
          propertyType: propertyType as PropertyType,
          bedrooms: Number(bedrooms),
          monthlyMin: Math.round(band.min * 0.75),
          monthlyMax: Math.round(band.max * 1.4),
        })
      }
    }
  }

  return rows
}

export const HOUSING_BASIS_NOTE =
  'Editorial reference band, not an observed price. Rental listings cannot be collected, so this is a compiled range for this suburb and property type. Community submissions replace it as they arrive.'
