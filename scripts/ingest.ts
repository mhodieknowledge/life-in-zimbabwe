/**
 * Ingestion runner.
 *
 * Usage: npm run ingest -- [collector ...]
 * With no arguments, runs every registered collector.
 */
import { db, schema } from '../lib/db'
import { eq } from 'drizzle-orm'
import { collectExchangeRates, probeRbz } from '../lib/ingest/collectors/exchange-rates'
import { collectZesaTariff } from '../lib/ingest/collectors/zpc-tariffs'
import { collectZpcPrices } from '../lib/ingest/collectors/zpc-prices'
import { collectRentResearch } from '../lib/ingest/collectors/rent-research'
import { collectFuelHistory } from '../lib/ingest/collectors/fuel-history'
import { collectZimstat } from '../lib/ingest/collectors/zimstat'
import { collectZpcTables } from '../lib/ingest/collectors/zpc-tables'

type Collector = {
  name: string
  run: (log: (s: string) => void) => Promise<number>
  /** Excluded from a bare run: costs money, or needs a key most setups lack. */
  optIn?: boolean
}

const COLLECTORS: Collector[] = [
  { name: 'exchange-rates', run: async (log) => { await probeRbz(log); return await collectExchangeRates(log) } },
  { name: 'zesa-tariff', run: collectZesaTariff },
  { name: 'zpc-prices', run: collectZpcPrices },
  /* Opt-in: needs GEMINI_API_KEY and costs API calls, so it is not part
     of the default run. Invoke it by name. */
  { name: 'rent-research', run: collectRentResearch, optIn: true },
  { name: 'fuel-history', run: collectFuelHistory },
  { name: 'zimstat', run: collectZimstat },
  { name: 'zpc-tables', run: collectZpcTables },
]

async function runOne(c: Collector) {
  const lines: string[] = []
  const log = (s: string) => { lines.push(s); console.log(s) }

  const run = await db.insert(schema.ingestionRuns)
    .values({ collector: c.name, status: 'running' })
    .returning({ id: schema.ingestionRuns.id })
    .get()

  console.log(`\n▶ ${c.name}`)
  let written = 0
  let status: 'success' | 'partial' | 'failed' = 'success'
  let errors = 0

  try {
    written = await c.run(log)
    if (written === 0) { status = 'partial'; log('  no new rows written (data may be unchanged)') }
  } catch (e) {
    status = 'failed'
    errors = 1
    log(`  FAILED: ${e instanceof Error ? e.message : String(e)}`)
  }

  await db.update(schema.ingestionRuns)
    .set({
      finishedAt: Math.floor(Date.now() / 1000),
      status, observationsWritten: written, errors,
      log: lines.join('\n'),
    })
    .where(eq(schema.ingestionRuns.id, run.id))
    .run()

  console.log(`  ${status} — ${written} rows`)
  return status
}

async function main() {
  const requested = process.argv.slice(2).filter((a) => !a.startsWith('-'))
  /* Naming a collector runs it whatever its flags; a bare run skips the
     opt-in ones so a scheduled ingest never quietly spends API credit. */
  const list = requested.length
    ? COLLECTORS.filter((c) => requested.includes(c.name))
    : COLLECTORS.filter((c) => !c.optIn)

  if (!list.length) {
    console.error(`No matching collector. Available: ${COLLECTORS.map((c) => c.name).join(', ')}`)
    process.exit(1)
  }

  const results: string[] = []
  for (const c of list) results.push(await runOne(c))

  const failed = results.filter((r) => r === 'failed').length
  console.log(`\n${list.length - failed}/${list.length} collectors succeeded`)
  if (failed) process.exit(1)
}

main()
