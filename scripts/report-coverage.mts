/**
 * Say what the database actually holds.
 *
 * A real script rather than an inline `tsx -e`, because that eval compiles
 * as CommonJS and CommonJS forbids top-level await — so the one step whose
 * whole job was to report the outcome failed every time, after all the
 * work had succeeded. The .mts extension is what makes tsx treat it as a
 * module; the same trap already caught migrate and create-admin.
 */
import { dataCoverage, rateSpread } from '../lib/db/queries'
import { db, schema } from '../lib/db'
import { eq, sql } from 'drizzle-orm'

const c = await dataCoverage()
const s = await rateSpread()

const suburbs = await db
  .select({ n: sql<number>`count(*)` })
  .from(schema.locations)
  .where(eq(schema.locations.kind, 'suburb'))
  .get()
const housing = await db.select({ n: sql<number>`count(*)` }).from(schema.housingRanges).get()

console.log('observations:', c.observations, '| items:', c.items, '| sources:', c.sources.length)
console.log('suburbs:', Number(suburbs?.n ?? 0), '| housing ranges:', Number(housing?.n ?? 0))
console.log('rate spread:', s ? `${s.official} official → ${s.cash} cash` : 'none held')

/* Reference data missing here means the site will render with an empty
   suburb picker, which is exactly the failure that went unnoticed for
   weeks. Fail the run rather than print it and move on. */
if (Number(suburbs?.n ?? 0) === 0) {
  console.error('::error::No suburbs in the database — the housing picker will be empty.')
  process.exit(1)
}

process.exit(0)
