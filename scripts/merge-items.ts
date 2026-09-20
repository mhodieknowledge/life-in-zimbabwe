/**
 * Fold an item's history into the item it is the same thing as.
 *
 * Zimbabwe sells two road fuels and the sources between them used five
 * names for them, so the fuel shelf listed five products at three
 * identical prices. resolveItem now converges the names as they arrive;
 * this moves what was already collected, rather than deleting it — those
 * are real observations of a real pump price, they were just filed under
 * a spelling.
 *
 * Usage: npx tsx scripts/merge-items.ts [--apply]
 */
import { db, schema } from '../lib/db'
import { eq } from 'drizzle-orm'

/** from -> into. */
const MERGES: [string, string][] = [
  ['blend-petrol', 'petrol'],
  ['blend-petrol-e10', 'petrol'],
  ['diesel-50', 'diesel'],
]

async function main() {
  const apply = process.argv.includes('--apply')
  let moved = 0
  let dropped = 0

  for (const [from, into] of MERGES) {
    const target = await db.select().from(schema.items).where(eq(schema.items.id, into)).get()
    if (!target) {
      console.log(`  skip ${from}: no such target "${into}"`)
      continue
    }

    const obs = await db.select().from(schema.priceObservations)
      .where(eq(schema.priceObservations.itemId, from)).all()
    if (!obs.length) continue

    /* An observation already held under the target for the same day, source
       and value is the same reading reached by another name; moving it
       would double-count the pump. */
    const existing = await db.select().from(schema.priceObservations)
      .where(eq(schema.priceObservations.itemId, into)).all()
    const seen = new Set(existing.map((o) => `${o.observedAt}|${o.sourceId}|${o.currency}|${o.valueMin}`))

    let m = 0
    let d = 0
    for (const o of obs) {
      const key = `${o.observedAt}|${o.sourceId}|${o.currency}|${o.valueMin}`
      if (seen.has(key)) { d++; continue }
      seen.add(key)
      m++
      if (apply) {
        await db.update(schema.priceObservations)
          .set({ itemId: into }).where(eq(schema.priceObservations.id, o.id)).run()
      }
    }

    console.log(`  ${from} -> ${into}: ${m} moved, ${d} already held under the target`)
    moved += m
    dropped += d

    if (apply) {
      await db.delete(schema.priceObservations).where(eq(schema.priceObservations.itemId, from)).run()
      await db.delete(schema.items).where(eq(schema.items.id, from)).run()
    }
  }

  console.log(`\n${moved} observations moved, ${dropped} duplicates discarded.`)
  if (!apply) console.log('Dry run. Re-run with --apply.')
}

main()
