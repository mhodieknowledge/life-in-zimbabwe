/**
 * Build the pre-computed views the site reads on a hosted database.
 *
 * Runs in the collector workflow after a collection that wrote prices. It
 * copies the tables the views need out of Turso into a local file — one
 * read per row — computes every view there with the same functions the
 * site uses on a local database, and writes each back as one row of
 * `snapshots`. Computed against Turso directly, the same views would
 * scan the price table about ten times over; on Vercel, once per cold
 * instance.
 *
 * Views are replaced key by key and stale keys deleted afterwards, so a
 * reader never finds the table half-empty in between.
 *
 * Usage: TURSO_DATABASE_URL=… TURSO_AUTH_TOKEN=… node --import tsx scripts/build-snapshots.mts
 */
import { createClient } from '@libsql/client'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { copyDatabase, explainRemoteError } from '../lib/db/copy'

/* What the views read. Everything else — fetch logs, sessions,
   contributions — stays where it is. */
const TABLES = [
  'price_observations', 'items', 'categories', 'retailers', 'sources', 'locations',
  'official_statistics', 'exchange_rates', 'ingestion_runs', 'currency_eras', 'fetches',
]

const url = process.env.TURSO_DATABASE_URL?.trim()
const authToken = process.env.TURSO_AUTH_TOKEN?.trim()
if (!url) {
  console.error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN. Snapshots are only for a hosted database.')
  process.exit(1)
}

const started = Date.now()
const dir = mkdtempSync(join(tmpdir(), 'zimindex-snapshots-'))
const localPath = join(dir, 'copy.db')
const remote = createClient({ url, authToken })

/* The views take a few seconds to compute after the copy, and Turso can
   close the idle connection meanwhile: the next write then fails with
   "fetch failed: other side closed" (28 November). A retry opens a new
   connection. Each write is an upsert, so repeating one is harmless. */
const NETWORK = /fetch failed|other side closed|ECONNRESET|socket hang up|ETIMEDOUT|EPIPE/i
async function withRetry<T>(run: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await run()
    } catch (e) {
      const msg = e instanceof Error ? `${e.message} ${(e.cause as Error | undefined)?.message ?? ''}` : String(e)
      if (i >= attempts || !NETWORK.test(msg)) throw e
      console.warn(`  connection dropped (${msg.trim()}); retrying (${i}/${attempts - 1})`)
      await new Promise((r) => setTimeout(r, 1000 * i))
    }
  }
}

try {
  console.log('Copying what the views read…')
  const copied = await copyDatabase({ remote, localPath, tables: TABLES })
  console.log(`Copied ${copied.rows.toLocaleString()} rows in ${Math.round((Date.now() - started) / 1000)}s`)

  /* Point this process's database at the copy before the query code is
     loaded: lib/db reads its URL once, on import. */
  delete process.env.TURSO_DATABASE_URL
  delete process.env.TURSO_AUTH_TOKEN
  process.env.DATABASE_PATH = localPath
  process.env.DATA_SNAPSHOTS = '0'

  const { snapshotJobs } = await import('../lib/db/queries')
  const { encodeSnapshot } = await import('../lib/db/snapshot')

  const built: { key: string; value: string }[] = []
  for (const [key, compute] of await snapshotJobs()) {
    const t = Date.now()
    const value = encodeSnapshot(await compute())
    built.push({ key, value })
    console.log(`  ${key.padEnd(40)} ${String(Math.round(value.length / 1024)).padStart(6)} KB  ${Date.now() - t} ms`)
  }

  console.log(`Writing ${built.length} views…`)
  for (const b of built) {
    await withRetry(() => remote.execute({
      sql: `INSERT INTO snapshots (key, value, computed_at) VALUES (?, ?, unixepoch())
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, computed_at = excluded.computed_at`,
      args: [b.key, b.value],
    }))
  }
  /* Views this code no longer builds — an old version's keys, a
     category that no longer exists — go, so nothing reads them. */
  const keep = built.map((b) => b.key)
  const stale = await withRetry(() => remote.execute({
    sql: `DELETE FROM snapshots WHERE key NOT IN (${keep.map(() => '?').join(', ')})`,
    args: keep,
  }))

  console.log(
    `Done in ${Math.round((Date.now() - started) / 1000)}s: ${built.length} views written, ${stale.rowsAffected} stale removed, ` +
      `copy was ${Math.round(statSync(localPath).size / 1024 / 1024)} MB.`,
  )
} catch (e) {
  console.error(`Snapshot build failed.\n${explainRemoteError(e)}`)
  process.exitCode = 1
} finally {
  remote.close()
  rmSync(dir, { recursive: true, force: true })
}

/* An idle HTTP connection can hold the event loop open. The work is done. */
process.exit(process.exitCode ?? 0)
