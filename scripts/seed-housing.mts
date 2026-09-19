/**
 * Seed suburbs and housing reference bands.
 *
 * Separate from the main seed because these rows are editorial reference
 * data, not collected observations, and must be identifiable as such —
 * including for deletion once real listing or community data supersedes
 * them.
 */
import { db, schema } from '../lib/db'
import { eq } from 'drizzle-orm'
import { SUBURBS, housingSeedRows, HOUSING_BASIS_NOTE } from '../data/housing'

const today = new Date().toISOString().slice(0, 10)

for (const s of SUBURBS) {
  await db.insert(schema.locations).values({
    id: s.id, name: s.name, kind: 'suburb', parentId: s.cityId,
    province: s.cityId === 'harare-city' ? 'harare' : 'bulawayo',
    isMajor: false,
  }).onConflictDoUpdate({
    target: schema.locations.id,
    set: { name: s.name, parentId: s.cityId, kind: 'suburb' },
  }).run()
}

/* Editorial rows are replaced wholesale rather than accumulated, so a
   change to the bands does not leave stale duplicates behind. */
await db.delete(schema.housingRanges).where(eq(schema.housingRanges.sourceKind, 'editorial')).run()

const rows = housingSeedRows()
for (const r of rows) {
  await db.insert(schema.housingRanges).values({
    cityId: r.cityId,
    suburbId: r.suburbId,
    propertyType: r.propertyType,
    bedrooms: r.bedrooms,
    bathrooms: null,
    furnished: false,
    monthlyMin: r.monthlyMin,
    monthlyMax: r.monthlyMax,
    currency: 'USD',
    sourceKind: 'editorial',
    sourceId: 'editorial',
    observations: 0,
    basisNote: HOUSING_BASIS_NOTE,
    verified: false,
    observedAt: today,
  }).run()
}

console.log(`suburbs: ${SUBURBS.length}, housing ranges: ${rows.length}`)
