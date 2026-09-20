/**
 * Remove items that were never really items.
 *
 * Table scraping turns a wrapped heading or an empty cell into a row, and
 * each of those became a catalogue entry: a product called "-" priced at
 * US$210, another called "and above", another called "Up to". They sat on
 * the transport shelf looking like prices somebody could pay.
 *
 * It also removes the aggregator's copy of ZINARA's toll schedule. That
 * copy carries only the vehicle class as the row name, so it arrived as
 * items called "Buses" and "Minibuses" — and on a page split between
 * driving and catching a kombi, "Buses US$8.00" reads as the price of a
 * bus ticket. It is eight dollars a bus operator pays at a tollgate.
 * ZINARA's own schedule, which names the road as well as the class, is
 * collected directly and says what it means.
 *
 * resolveItem now refuses these at the point of creation, so this is a
 * one-off clearing of what got through before that.
 *
 * Usage: npx tsx scripts/prune-junk.ts [--apply]
 * Without --apply it only reports, because deleting rows on a say-so is
 * how real observations go missing.
 */
import { db, schema } from '../lib/db'
import { eq, inArray } from 'drizzle-orm'

/**
 * A name that is punctuation, a number range, or a fragment of a heading.
 *
 * The test is "has at least one letter", not "has two letters in a row".
 * The stricter version looked right and quietly condemned M2 and J&B,
 * which are a real bundle and a real bottle of whisky.
 */
function isJunkName(name: string): boolean {
  const n = name.trim()
  if (!/[a-z]/i.test(n)) return true
  if (n.replace(/[^a-z0-9]/gi, '').length < 2) return true
  return /^(and above|up to|and below|others?|total|n\/a|tbc)$/i.test(n)
}

/**
 * The aggregator's unlabelled copy of the ZINARA toll table.
 *
 * Identified by what they are rather than by name alone: a bare vehicle
 * class, filed under transport, attributed to ZINARA, reaching us through
 * the aggregator rather than from ZINARA directly.
 */
const DUPLICATE_TOLL_IDS = [
  'buses', 'minibuses', 'light-vehicles', 'heavy-vehicles',
  'haulage-trucks', 'residential-per-term',
]

async function main() {
  const apply = process.argv.includes('--apply')

  const items = await db.select().from(schema.items).all()
  const junk = items.filter((i) => isJunkName(i.canonicalName))

  const dupes = items.filter((i) => DUPLICATE_TOLL_IDS.includes(i.id))

  const doomed = [...new Set([...junk, ...dupes].map((i) => i.id))]
  if (!doomed.length) {
    console.log('Nothing to prune.')
    return
  }

  const obs = await db
    .select()
    .from(schema.priceObservations)
    .where(inArray(schema.priceObservations.itemId, doomed))
    .all()

  console.log(`${doomed.length} items, ${obs.length} observations:\n`)
  for (const i of [...junk, ...dupes]) {
    const n = obs.filter((o) => o.itemId === i.id).length
    const why = junk.includes(i) ? 'not a name' : 'toll, duplicated from the aggregator'
    console.log(`  ${i.id.padEnd(24)} ${JSON.stringify(i.canonicalName).padEnd(28)} ${String(n).padStart(3)} obs  — ${why}`)
  }

  if (!apply) {
    console.log('\nDry run. Re-run with --apply to delete.')
    return
  }

  for (const id of doomed) {
    await db.delete(schema.priceObservations).where(eq(schema.priceObservations.itemId, id)).run()
    await db.delete(schema.items).where(eq(schema.items.id, id)).run()
  }
  console.log(`\nDeleted ${doomed.length} items and ${obs.length} observations.`)
}

main()
