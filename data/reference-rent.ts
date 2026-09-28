/**
 * What a family pays in rent: one reference figure, from listings.
 *
 * ---------------------------------------------------------------------
 * PROVENANCE — read this before trusting the figure.
 *
 * This is not collected. Zimbabwe's property portals do not allow their
 * listings to be crawled, so there is no rent feed behind it and it does
 * not update itself. It was read by hand from one portal's public page on
 * the date below, and it is the mean of what the landlords on that page
 * were asking, not of what tenants pay after negotiating.
 *
 * The household is the front page's: two adults and two children, which
 * is a two- or three-bedroom house. The suburbs are Harare's high-density
 * ones, where most urban families live. Low- and medium-density rents
 * run two to four times this, and a family renting rooms rather than a
 * house pays well under it; the figure is a middle, not a floor.
 *
 * Checked against a second portal: property.co.zw gives Budiriro, one of
 * the suburbs below, an average asking rent of US$360.
 *
 * Re-read the page and update the listings when the figure is a quarter
 * old. The front page names the date, so a stale figure says so.
 * ---------------------------------------------------------------------
 */

type Listing = { suburb: string; bedrooms: number; usd: number }

/** Every two- and three-bedroom house on the page that day. */
const LISTINGS: Listing[] = [
  { suburb: 'Budiriro', bedrooms: 2, usd: 280 },
  { suburb: 'Budiriro', bedrooms: 2, usd: 280 },
  { suburb: 'Adelaide Park', bedrooms: 2, usd: 300 },
  { suburb: 'Hatcliffe', bedrooms: 3, usd: 120 },
  { suburb: 'Dzivarasekwa', bedrooms: 3, usd: 400 },
  { suburb: 'Budiriro', bedrooms: 3, usd: 450 },
  { suburb: 'Budiriro', bedrooms: 3, usd: 450 },
  { suburb: 'Marimba Park', bedrooms: 3, usd: 650 },
]

const mean = LISTINGS.reduce((s, l) => s + l.usd, 0) / LISTINGS.length

export const FAMILY_RENT = {
  /** The mean asking rent, to the dollar. */
  monthly: Math.round(mean),
  listings: LISTINGS.length,
  /** For a card: what the figure is a rent for. */
  short: '2–3 bedroom house',
  what: 'a two- or three-bedroom house in Harare’s high-density suburbs',
  readOn: '2026-09-28',
  source: {
    name: 'Propertybook',
    url: 'https://www.propertybook.co.zw/houses/to-rent/harare/harare-high-density',
  },
  check: {
    name: 'Property.co.zw',
    url: 'https://www.property.co.zw/property-for-rent/harare-high-density/budiriro',
  },
} as const
