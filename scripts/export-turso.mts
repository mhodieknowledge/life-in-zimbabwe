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
import { createClient, type Client } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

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
const PAGE = 2000

if (!url) {
  console.error('Set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN) to the database being copied.')
  process.exit(1)
}
if (existsSync(out) && !flag('--force')) {
  console.error(`${out} already exists. Pass --force to replace it (stop the site first).`)
  process.exit(1)
}

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`

function explain(e: unknown): string {
  const msg = e instanceof Error ? `${e.message} ${(e.cause as Error | undefined)?.message ?? ''}` : String(e)
  if (/BLOCKED|reads are blocked|upgrade your plan/i.test(msg)) {
    return (
      'Turso is refusing reads: the free plan\'s monthly row-read quota is used up.\n' +
      'It resets at the start of the next calendar month. Until then, either upgrade the\n' +
      'Turso plan for a month (reads unblock at once), or start the new server with an\n' +
      'empty database — the scheduler fills it from the sources — and run this later.'
    )
  }
  return msg
}

async function copyTable(remote: Client, local: Client, table: string, localColumns: Set<string>) {
  let after = -Infinity
  let copied = 0
  let columns: string[] | null = null

  for (;;) {
    const page = await remote.execute({
      sql: `SELECT rowid AS "__rowid__", * FROM ${quote(table)} WHERE rowid > ? ORDER BY rowid LIMIT ${PAGE}`,
      args: [Number.isFinite(after) ? after : -9007199254740991],
    })
    if (!page.rows.length) break

    columns ??= page.columns.filter((c) => c !== '__rowid__' && localColumns.has(c))
    const insert = `INSERT OR REPLACE INTO ${quote(table)} (${columns.map(quote).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`

    await local.batch(
      page.rows.map((r) => ({ sql: insert, args: columns!.map((c) => (r[c] ?? null) as never) })),
      'write',
    )

    copied += page.rows.length
    after = Number(page.rows[page.rows.length - 1].__rowid__)
    if (page.rows.length < PAGE) break
    if (copied % (PAGE * 25) === 0) console.log(`  ${table}: ${copied.toLocaleString()} rows…`)
  }
  return copied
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

  /* The schema comes from this codebase's migrations, not from Turso, so
     the file is exactly what the site expects and the migrator knows it
     is up to date. */
  const local = createClient({ url: `file:${tmp}` })
  await migrate(drizzle(local), { migrationsFolder: resolve(import.meta.dirname, '../lib/db/migrations') })

  const remoteTables = (
    await remote.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'libsql_%' AND name NOT LIKE '\\_%' ESCAPE '\\' ORDER BY name",
    )
  ).rows.map((r) => String(r.name))

  const localTables = new Set(
    (await local.execute("SELECT name FROM sqlite_master WHERE type = 'table'")).rows.map((r) => String(r.name)),
  )

  let total = 0
  for (const table of remoteTables) {
    if (!localTables.has(table)) {
      console.warn(`  ${table}: not in this codebase's schema — skipped`)
      continue
    }
    const localColumns = new Set(
      (await local.execute(`PRAGMA table_info(${quote(table)})`)).rows.map((r) => String(r.name)),
    )
    try {
      const n = await copyTable(remote, local, table, localColumns)
      total += n
      console.log(`  ${table}: ${n.toLocaleString()} rows`)
    } catch (e) {
      console.error(`Failed copying ${table}.\n${explain(e)}`)
      local.close()
      rmSync(tmp, { force: true })
      process.exit(1)
    }
  }

  local.close()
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
