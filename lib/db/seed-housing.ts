/**
 * Suburbs and housing reference bands.
 *
 * Lives here rather than in a script because it has to run wherever the
 * database is built. It used to be a standalone script, which meant it ran
 * on my machine and never in production: the site had cities but no
 * suburbs, and the housing picker had nothing to offer. A seeder that only
 * one person remembers to run is not a seeder.
 *
 * These rows are editorial reference data, not collected observations, and
 * are written as `sourceKind: 'editorial'` so they stay identifiable — and
 * deletable — once researched listings or community submissions supersede
 * them.
 */
import { db, schema } from '.'
import { eq } from 'drizzle-orm'
import { SUBURBS, housingSeedRows, HOUSING_BASIS_NOTE } from '../../data/housing'

export async function seedHousing(): Promise<{ suburbs: number; ranges: number }> {
  const today = new Date().toISOString().slice(0, 10)

  for (const s of SUBURBS) {
    await db.insert(schema.locations).values({
      id: s.id,
      name: s.name,
      kind: 'suburb',
      parentId: s.cityId,
      province: s.cityId === 'harare-city' ? 'harare' : 'bulawayo',
      isMajor: false,
    }).onConflictDoUpdate({
      target: schema.locations.id,
      set: { name: s.name, parentId: s.cityId, kind: 'suburb' },
    }).run()
  }

  /* Editorial rows are replaced wholesale rather than accumulated, so a
     change to the bands does not leave stale duplicates behind. Only
     editorial rows: researched and community rows are real findings and
     are never cleared by a reseed. */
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

  return { suburbs: SUBURBS.length, ranges: rows.length }
}
