/**
 * Copy the committed development dataset into a remote Turso database.
 *
 * Exists so the first deployment needs no terminal: `turso db shell … <
 * dump.sql` requires the CLI and a laptop, whereas this runs in GitHub
 * Actions from a button.
 *
 * Idempotent. Every insert is onConflictDoNothing, so re-running it after a
 * collector has added rows is safe and changes nothing that already exists.
 *
 *   TURSO_DATABASE_URL=… TURSO_AUTH_TOKEN=… npx tsx scripts/import-to-remote.mts
 */
import { createClient } from '@libsql/client'

const targetUrl = process.env.TURSO_DATABASE_URL
const authToken = process.env.TURSO_AUTH_TOKEN
const sourcePath = process.env.DATABASE_PATH ?? './data/life-in-zim.db'

if (!targetUrl) {
  console.error('TURSO_DATABASE_URL is not set — nothing to import into.')
  process.exit(1)
}
if (targetUrl.startsWith('file:')) {
  console.error('TURSO_DATABASE_URL points at a local file. Refusing to copy a database onto itself.')
  process.exit(1)
}

import { existsSync } from 'node:fs'

if (!existsSync(sourcePath)) {
  console.error(
    `No database at ${sourcePath}.\n\n` +
      'This script copies a LOCAL dataset into a remote one. The repository does not\n' +
      'carry a database — data/*.db is gitignored — so there is nothing to copy in CI.\n' +
      'To populate a fresh remote database, run the collectors against it instead:\n\n' +
      '  npx tsx scripts/ingest.ts\n',
  )
  process.exit(1)
}

const source = createClient({ url: `file:${sourcePath}` })
const target = createClient({ url: targetUrl, authToken })

/**
 * Order matters only for readability here — the schema declares no foreign
 * keys — but parents first keeps a partial run coherent if one fails.
 */
const TABLES = [
  'sources',
  'currency_eras',
  'locations',
  'categories',
  'items',
  'retailers',
  'exchange_rates',
  'fetches',
  'price_observations',
  'tariffs',
  'tariff_bands',
  'official_statistics',
  'estimates',
  'contributions',
  'users',
  'sessions',
  'scenarios',
  'ingestion_runs',
  'ai_queries',
]

const BATCH = 200
let totalCopied = 0
let totalSkipped = 0

for (const table of TABLES) {
  let rows
  try {
    rows = (await source.execute(`select * from "${table}"`)).rows
  } catch (e) {
    console.error(`  ${table.padEnd(22)} could not be read from the source: ${e instanceof Error ? e.message : e}`)
    process.exit(1)
  }

  if (!rows.length) {
    console.log(`  ${table.padEnd(22)} empty`)
    continue
  }

  const before = Number((await target.execute(`select count(*) as n from "${table}"`)).rows[0].n)

  const columns = Object.keys(rows[0])
  const quoted = columns.map((c) => `"${c}"`).join(', ')
  const placeholders = columns.map(() => '?').join(', ')
  const sql = `insert or ignore into "${table}" (${quoted}) values (${placeholders})`

  for (let i = 0; i < rows.length; i += BATCH) {
    const slice = rows.slice(i, i + BATCH)
    await target.batch(
      slice.map((r) => ({ sql, args: columns.map((c) => r[c] as never) })),
      'write',
    )
  }

  const after = Number((await target.execute(`select count(*) as n from "${table}"`)).rows[0].n)
  const copied = after - before
  totalCopied += copied
  totalSkipped += rows.length - copied
  console.log(`  ${table.padEnd(22)} ${String(copied).padStart(6)} copied, ${String(rows.length - copied).padStart(6)} already present`)
}

console.log(`\nimported ${totalCopied} rows (${totalSkipped} already present)`)
