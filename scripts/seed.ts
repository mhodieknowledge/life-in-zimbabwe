import { db, schema } from '../lib/db'
import { CATEGORIES, CITIES, CURRENCY_ERAS, MARKETS, PROVINCES, RETAILERS, SOURCES } from '../data/reference'
import { seedHousing } from '../lib/db/seed-housing'

async function seed() {
  await db.transaction(async (tx) => {
    for (const s of SOURCES) {
      await tx.insert(schema.sources).values({
        id: s.id, name: s.name, kind: s.kind, homepageUrl: s.homepageUrl ?? null,
        licenceNote: s.licenceNote, robotsPolicy: s.robotsPolicy ?? null,
        defaultConfidence: s.defaultConfidence, isActive: true,
      }).onConflictDoUpdate({
        target: schema.sources.id,
        set: { name: s.name, licenceNote: s.licenceNote, robotsPolicy: s.robotsPolicy ?? null, defaultConfidence: s.defaultConfidence },
      }).run()
    }

    await tx.insert(schema.locations).values({ id: 'zw', name: 'Zimbabwe', kind: 'country', isMajor: true })
      .onConflictDoNothing().run()

    for (const p of PROVINCES) {
      await tx.insert(schema.locations).values({
        id: p.id, name: p.name, kind: 'province', parentId: 'zw', province: p.id,
        lat: p.lat, lon: p.lon, isMajor: true,
      }).onConflictDoUpdate({ target: schema.locations.id, set: { name: p.name, lat: p.lat, lon: p.lon } }).run()
    }

    for (const c of CITIES) {
      await tx.insert(schema.locations).values({
        id: c.id, name: c.name, kind: 'city', parentId: c.province, province: c.province,
        lat: c.lat, lon: c.lon, population: c.population, isMajor: c.isMajor,
      }).onConflictDoUpdate({
        target: schema.locations.id,
        set: { name: c.name, lat: c.lat, lon: c.lon, population: c.population, isMajor: c.isMajor },
      }).run()
    }

    for (const m of MARKETS) {
      await tx.insert(schema.locations).values({
        id: m.id, name: m.name, kind: 'market', parentId: m.parentId, province: m.province, isMajor: false,
      }).onConflictDoNothing().run()
    }

    for (const e of CURRENCY_ERAS) {
      await tx.insert(schema.currencyEras).values({
        id: e.id, code: e.code, name: e.name, validFrom: e.validFrom, validTo: e.validTo,
        redenominationFactor: e.redenominationFactor, note: e.note,
      }).onConflictDoUpdate({ target: schema.currencyEras.id, set: { note: e.note, validTo: e.validTo } }).run()
    }

    for (const c of CATEGORIES) {
      await tx.insert(schema.categories).values({
        id: c.id, parentId: c.parentId ?? null, name: c.name, slug: c.slug, domain: c.domain,
        isEssential: c.isEssential, volatility: c.volatility, coicopCode: c.coicopCode ?? null,
        description: c.description ?? null, sortOrder: c.sortOrder,
      }).onConflictDoUpdate({
        target: schema.categories.id,
        set: { name: c.name, domain: c.domain, isEssential: c.isEssential, volatility: c.volatility, description: c.description ?? null },
      }).run()
    }

    for (const r of RETAILERS) {
      await tx.insert(schema.retailers).values({
        id: r.id, name: r.name, kind: r.kind, locationId: (r as { locationId?: string }).locationId ?? null,
      }).onConflictDoUpdate({ target: schema.retailers.id, set: { name: r.name, kind: r.kind } }).run()
    }
  })

  /* Suburbs and their rent bands. Outside the transaction above because
     it is its own unit of work, but inside the same seed so that every
     environment that has cities also has the suburbs under them — the
     housing picker is empty without these. */
  const housing = await seedHousing()

  const counts = {
    sources: (await db.select().from(schema.sources).all()).length,
    locations: (await db.select().from(schema.locations).all()).length,
    suburbs: housing.suburbs,
    housingRanges: housing.ranges,
    categories: (await db.select().from(schema.categories).all()).length,
    retailers: (await db.select().from(schema.retailers).all()).length,
    eras: (await db.select().from(schema.currencyEras).all()).length,
  }
  console.log('seeded:', counts)
}

seed()
