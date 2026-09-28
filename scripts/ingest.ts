/**
 * Ingestion runner.
 *
 * Usage: npm run ingest -- [collector ...]
 * With no arguments, runs every registered collector.
 */
import { db, schema, queryStats } from '../lib/db'
import { eq } from 'drizzle-orm'
import { collectExchangeRates, probeRbz } from '../lib/ingest/collectors/exchange-rates'
import { collectZesaTariff } from '../lib/ingest/collectors/zpc-tariffs'
import { collectZpcPrices } from '../lib/ingest/collectors/zpc-prices'
import { collectGovBills } from '../lib/ingest/collectors/gov-bills'
import { collectFares } from '../lib/ingest/collectors/fares'
import { collectFuelHistory } from '../lib/ingest/collectors/fuel-history'
import { collectZimstat } from '../lib/ingest/collectors/zimstat'
import { collectZimstatHistory } from '../lib/ingest/collectors/zimstat-history'
import { collectFxArchive } from '../lib/ingest/collectors/fx-archive'
import { collectZpcTables } from '../lib/ingest/collectors/zpc-tables'
import { collectTmPickNPay, collectGreens, collectSpar } from '../lib/ingest/collectors/online-shops'
import { envPositiveInt } from '../lib/env'
import { beginBulkWrites, endBulkWrites } from '../lib/ingest/write'
import { preloadItems } from '../lib/ingest/items'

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
  /* The shops themselves. These carry the grocery shelf now that the
     aggregator's supermarket tables have stopped moving. */
  { name: 'tm-picknpay', run: collectTmPickNPay },
  { name: 'greens', run: collectGreens },
  { name: 'spar', run: collectSpar },
  /* Rent and fare research used to live here. They read live listings and
     news through a search-grounded model; without grounding a model asked
     "what is rent in Kumalo" answers confidently from training data, which
     is the one thing this platform must never put in the database. There
     is no grounded provider configured, so the collectors are gone rather
     than quietly guessing. */
  { name: 'fuel-history', run: collectFuelHistory },
  { name: 'gov-bills', run: collectGovBills },
  { name: 'fares', run: collectFares },
  { name: 'zimstat', run: collectZimstat },
  /* ZIMSTAT's monthly releases since the ZiG, one per series per month.
     Skips any month already held, so after the first run it only asks
     for the months not yet published. */
  { name: 'zimstat-history', run: collectZimstatHistory },
  /* Informal and cash ZiG rates from before the daily collector started,
     read from archived copies of the page that collector reads today. */
  { name: 'fx-archive', run: collectFxArchive },
  { name: 'zpc-tables', run: collectZpcTables },
]

/**
 * How long any one collector may take before the run moves on.
 *
 * Each fetch already has its own timeout, but a collector that walks many
 * pages multiplies them: forty-five seconds times three retries times
 * every table is unbounded in aggregate. zpc-tables did exactly that —
 * twenty-two minutes, no output, and the job timeout then killed the
 * steps that should have run after it. One slow source must not be able
 * to spend the whole run.
 *
 * Rows already written are kept: observations commit as they are found,
 * so an interrupted collector leaves real data behind and picks up more
 * next time rather than losing what it had.
 */
const COLLECTOR_BUDGET_MS = envPositiveInt('COLLECTOR_BUDGET_MS', 8 * 60 * 1000)

class CollectorTimeout extends Error {
  constructor(ms: number) {
    super(`exceeded its ${Math.round(ms / 60000)}-minute budget and was abandoned`)
  }
}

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

  let timer: ReturnType<typeof setTimeout> | undefined
  /* INGEST_BULK=0 writes one row at a time, as the website does — for
     comparing the two, or ruling bulk mode out when chasing a problem. */
  if (process.env.INGEST_BULK !== '0') beginBulkWrites()
  try {
    written = await Promise.race([
      c.run(log),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new CollectorTimeout(COLLECTOR_BUDGET_MS)), COLLECTOR_BUDGET_MS)
      }),
    ])
  } catch (e) {
    if (e instanceof CollectorTimeout) {
      /* Not a failure of the data, a failure to finish in time. Anything
         it wrote before the budget ran out is already committed and
         counts; the next run continues from there. */
      status = 'partial'
      log(`  ${e.message}. Rows it wrote before that are kept.`)
    } else {
      status = 'failed'
      errors = 1
      log(`  FAILED: ${e instanceof Error ? e.message : String(e)}`)
    }
  } finally {
    if (timer) clearTimeout(timer)
  }

  /* Price observations were queued; write the rest now and count what was
     actually new. The collector's own figure counted each queued row as
     written, duplicates included. */
  const bulk = await endBulkWrites()
  if (bulk && bulk.queued) {
    written = Math.max(0, written - bulk.queued) + bulk.written
    log(`  ${bulk.written} new price observations, ${bulk.duplicates} already held${bulk.repaired ? `, ${bulk.repaired} re-read with a corrected pack` : ''}`)
    if (bulk.failed) {
      status = 'failed'
      errors++
      log(`  FAILED writing ${bulk.failed} observations: ${bulk.error}`)
    }
  }
  if (status === 'success' && written === 0) { status = 'partial'; log('  no new rows written (data may be unchanged)') }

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

  /* The catalogue by slug, once, so resolving a name is not a round trip. */
  await preloadItems()

  const results: string[] = []
  for (const c of list) results.push(await runOne(c))

  const failed = results.filter((r) => r === 'failed').length
  console.log(`\n${list.length - failed}/${list.length} collectors succeeded`)
  if (queryStats.enabled) console.log(`${queryStats.statements} database statements`)

  /* An abandoned collector may still have a fetch in flight, which would
     hold the event loop open long after the work is done. Exiting
     explicitly ends the run at the point the run is actually over. */
  process.exit(failed ? 1 : 0)
}

main()
