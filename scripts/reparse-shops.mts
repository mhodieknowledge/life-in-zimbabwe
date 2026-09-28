/**
 * Let the shops be read again from scratch.
 *
 * The till-name parser (lib/ingest/till-names.ts) decides what a product
 * is called and what pack it comes in. When it learns something — that
 * "GOLD P BOILED RICE 1X2KG" is rice in a 2 kg bag and not a product
 * called "GOLD P BOILED RICE 1X" — the products it names differently are
 * new catalogue entries, and the old entries would stay on the shelf
 * beside them with yesterday's price.
 *
 * This removes the online shops' stored prices, and any item left with no
 * price, estimate or contribution, so that the crawl that follows stores
 * the whole catalogue again under the parser's current reading. The
 * crawl reads each product's own last-changed date, so current prices
 * come back exactly; what is lost is the shops' price *history*. That is
 * why it is a manual step, and meant for a day when there is no history
 * to lose, such as the day a database is moved.
 *
 * Usage: npx tsx scripts/reparse-shops.mts [--apply]
 * Without --apply it only reports.
 */
import { db, schema } from '../lib/db'
import { inArray, sql } from 'drizzle-orm'

const SHOPS = ['tm-picknpay', 'greens', 'spar']
const apply = process.argv.includes('--apply')
const po = schema.priceObservations

const counts = await db
  .select({ sourceId: po.sourceId, n: sql<number>`count(*)`, first: sql<string>`min(${po.observedAt})`, last: sql<string>`max(${po.observedAt})` })
  .from(po)
  .where(inArray(po.sourceId, SHOPS))
  .groupBy(po.sourceId)
  .all()

for (const c of counts) console.log(`${c.sourceId}: ${Number(c.n).toLocaleString()} prices, ${c.first} to ${c.last}`)
if (!counts.length) {
  console.log('No shop prices stored; nothing to do.')
  process.exit(0)
}

if (!apply) {
  console.log('\nDry run. Add --apply to remove these, then run the shop collectors with the whole catalogue.')
  process.exit(0)
}

const removed = await db.delete(po).where(inArray(po.sourceId, SHOPS)).run()
console.log(`\nRemoved ${removed.rowsAffected.toLocaleString()} shop prices.`)

/* Items nothing refers to any more: the old names. */
const orphans = await db.run(sql`
  DELETE FROM ${schema.items}
  WHERE NOT EXISTS (SELECT 1 FROM ${po} WHERE ${po.itemId} = ${schema.items.id})
    AND NOT EXISTS (SELECT 1 FROM ${schema.estimates} WHERE ${schema.estimates.itemId} = ${schema.items.id})
    AND NOT EXISTS (SELECT 1 FROM ${schema.contributions} WHERE ${schema.contributions.itemId} = ${schema.items.id})
`)
console.log(`Removed ${orphans.rowsAffected.toLocaleString()} items with nothing left referring to them.`)
