/**
 * Copy the hosted Turso database into a local SQLite file.
 *
 * For moving to a server that keeps the database on its own disk. Every
 * table is read once, in rowid order, a few thousand rows at a time — so
 * the copy costs exactly one read of each row against the Turso quota,
 * rather than the quadratic cost of LIMIT/OFFSET paging.
 *
 * The file is written beside the destination and renamed into place only
 * when every table has copied, so an interrupted run never leaves a
 * half-filled database where the site will look for one.
 *
 * Usage:
 *   TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… \
 *     node --import tsx scripts/export-turso.mts --out /data/life-in-zim.db [--force]
 *
 * --out    where to write (default: DATABASE_PATH, else ./data/life-in-zim.db)
 * --force  replace a database that already exists there (it is kept
 *          beside the new one as <out>.replaced-<time>, not deleted)
 */
import { createClient } from '@libsql/client'
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { copyDatabase, explainRemoteError as explain } from '../lib/db/copy'

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(name)
const option = (name: string) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

const url = process.env.TURSO_DATABASE_URL?.trim()
const authToken = process.env.TURSO_AUTH_TOKEN?.trim()
const out = resolve(option('--out') ?? process.env.DATABASE_PATH ?? './data/life-in-zim.db')
const tmp = `${out}.importing`

if (!url) {
  console.error('Set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN) to the database being copied.')
  process.exit(1)
}
if (existsSync(out) && !flag('--force')) {
  console.error(`${out} already exists. Pass --force to replace it (stop the site first).`)
  process.exit(1)
}

async function main() {
  const remote = createClient({ url: url!, authToken })
  try {
    await remote.execute('SELECT 1')
  } catch (e) {
    console.error(`Cannot read from Turso.\n${explain(e)}`)
    process.exit(1)
  }

  mkdirSync(dirname(out), { recursive: true })
  for (const f of [tmp, `${tmp}-wal`, `${tmp}-shm`, `${tmp}-journal`]) rmSync(f, { force: true })

  let total: number
  try {
    total = (await copyDatabase({ remote, localPath: tmp })).rows
  } catch (e) {
    console.error(`The copy failed.\n${explain(e)}`)
    rmSync(tmp, { force: true })
    process.exit(1)
  }
  remote.close()

  /* The database being replaced is kept, not deleted, with its WAL files
     beside it so it stays consistent: a mistaken --force is recoverable. */
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
  let kept: string | null = null
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    if (!existsSync(out + suffix)) continue
    kept = `${out}.replaced-${stamp}`
    renameSync(out + suffix, kept + suffix)
  }
  renameSync(tmp, out)
  console.log(`\nCopied ${total.toLocaleString()} rows into ${out}`)
  if (kept) console.log(`The database it replaced is kept as ${kept} — delete it once you are happy.`)
}

main().catch((e) => {
  console.error(explain(e))
  process.exit(1)
})
