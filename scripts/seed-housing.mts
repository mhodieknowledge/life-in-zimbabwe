/**
 * Reseed suburbs and housing bands on their own.
 *
 * The main seed already does this, so this is only for reseeding housing
 * without touching anything else — after editing the bands in
 * data/housing.ts, say.
 */
import { seedHousing } from '../lib/db/seed-housing'

const counts = await seedHousing()
console.log(`suburbs: ${counts.suburbs}, housing ranges: ${counts.ranges}`)
