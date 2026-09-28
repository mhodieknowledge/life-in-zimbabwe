/**
 * Move the whole database to a new hosted one.
 *
 * For the day the current Turso database is locked — its free plan's
 * monthly reads used up — and the site has to run from a new database
 * today rather than when the quota resets.
 *
 * A locked database refuses SQL reads. Replication is a different path —
 * the one embedded replicas and `turso db export` use — so the whole
 * database may still come out that way. This script:
 *
 *   1. pulls a complete copy of the old database into a local file, as a
 *      replica, or takes a file exported by hand (FROM_FILE);
 *   2. applies this codebase's migrations to the new database;
 *   3. copies every table across, skipping rows the new database already
 *      has, so a run that is interrupted can simply be run again;
 *   4. checks each table arrived whole.
 *
 * Nothing is ever written to the old database.
 *
 *   FROM_DATABASE_URL, FROM_AUTH_TOKEN   the old database (or FROM_FILE=path)
 *   TO_DATABASE_URL, TO_AUTH_TOKEN       the new one
 *
 * Exits 3 when the old database will not give up its data, so the
 * workflow can fill the new one from the sources instead; 1 on anything
 * else.
 *
 * Usage: node --import tsx scripts/move-database.mts
 */
import { createClient, type Client } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { explainRemoteError } from '../lib/db/copy'

const env = (k: string) => process.env[k]?.trim() || undefined
const FROM_URL = env('FROM_DATABASE_URL')
const FROM_TOKEN = env('FROM_AUTH_TOKEN')
const FROM_FILE = env('FROM_FILE')
const TO_URL = env('TO_DATABASE_URL')
const TO_TOKEN = env('TO_AUTH_TOKEN')

const MIGRATIONS = resolve(import.meta.dirname, '../lib/db/migrations')
/* Rows read from the copy at a time, and rows per request to the new
   database: about a megabyte per request for the price table. */
const PAGE = 2000
const PER_REQUEST = 1000
/* SQLite allows 32,766 bound values in one statement. */
const MAX_VALUES = 30_000

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`
const host = (url: string) => url.replace(/^[a-z]+:\/\//, '').split(/[/?]/)[0]

class OldDatabaseRefused extends Error {}

function stop(code: number, message: string): never {
  console.error(message)
  process.exit(code)
}

if (!TO_URL) stop(1, 'Set TO_DATABASE_URL and TO_AUTH_TOKEN: the new database.')
if (!FROM_FILE && !FROM_URL) stop(1, 'Set FROM_DATABASE_URL and FROM_AUTH_TOKEN (the old database), or FROM_FILE.')
if (FROM_URL && host(FROM_URL) === host(TO_URL)) stop(1, 'The old and the new database are the same database.')
if (FROM_FILE && !existsSync(FROM_FILE)) stop(1, `${FROM_FILE} does not exist.`)

/**
 * The old database as a local file, pulled as an embedded replica.
 *
 * A replica forwards its writes to the primary, so once the pull is done
 * it is closed and the file reopened as a plain database: nothing this
 * script does afterwards can reach the old database.
 */
async function pullOld(dir: string): Promise<string> {
  const path = join(dir, 'old.db')
  let replica: Client | null = null
  try {
    const started = Date.now()
    /* Opening a replica already talks to the primary, so it belongs
       inside the try as much as the sync does. */
    replica = createClient({ url: `file:${path}`, syncUrl: FROM_URL, authToken: FROM_TOKEN })
    await replica.sync()
    const mb = statSync(path).size / 1048576
    console.log(`Pulled the old database: ${mb.toFixed(1)} MB in ${Math.round((Date.now() - started) / 1000)}s`)
  } catch (e) {
    throw new OldDatabaseRefused(explainRemoteError(e))
  } finally {
    replica?.close()
  }
  return path
}

async function tablesOf(c: Client): Promise<string[]> {
  const rs = await c.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'libsql_%' AND name NOT LIKE '\\_%' ESCAPE '\\' ORDER BY name",
  )
  return rs.rows.map((r) => String(r.name))
}

async function columnsOf(c: Client, table: string): Promise<string[]> {
  return (await c.execute(`PRAGMA table_info(${quote(table)})`)).rows.map((r) => String(r.name))
}

async function count(c: Client, table: string): Promise<number> {
  return Number((await c.execute(`SELECT count(*) AS n FROM ${quote(table)}`)).rows[0].n)
}

/** One table, in rowid order, into the new database. Rows it already has are left alone. */
async function copyTable(from: Client, to: Client, table: string, columns: string[]): Promise<number> {
  const perStatement = Math.max(1, Math.min(200, Math.floor(MAX_VALUES / columns.length)))
  const head = `INSERT OR IGNORE INTO ${quote(table)} (${columns.map(quote).join(', ')}) VALUES `
  const tuple = `(${columns.map(() => '?').join(', ')})`

  let after = Number.MIN_SAFE_INTEGER
  let pages = 0
  let sent = 0
  let pending: unknown[][] = []

  const flush = async () => {
    if (!pending.length) return
    const statements = []
    for (let i = 0; i < pending.length; i += perStatement) {
      const rows = pending.slice(i, i + perStatement)
      statements.push({ sql: head + rows.map(() => tuple).join(', '), args: rows.flat() as never[] })
    }
    await to.batch(statements, 'write')
    sent += pending.length
    pending = []
  }

  for (;;) {
    const page = await from.execute({
      sql: `SELECT rowid AS "__rowid__", ${columns.map(quote).join(', ')} FROM ${quote(table)} WHERE rowid > ? ORDER BY rowid LIMIT ${PAGE}`,
      args: [after],
    })
    for (const r of page.rows) {
      pending.push(columns.map((c) => r[c] ?? null))
      if (pending.length >= PER_REQUEST) await flush()
    }
    if (page.rows.length) after = Number(page.rows[page.rows.length - 1].__rowid__)
    if (page.rows.length < PAGE) break
    if (++pages % 25 === 0) console.log(`  ${table}: ${(sent + pending.length).toLocaleString()} rows…`)
  }
  await flush()
  return sent
}

async function move(dir: string): Promise<number> {
  const oldPath = FROM_FILE ? resolve(FROM_FILE) : await pullOld(dir)
  const from = createClient({ url: `file:${oldPath}` })
  const to = createClient({ url: TO_URL!, authToken: TO_TOKEN })
  try {
    console.log('Preparing the new database…')
    await migrate(drizzle(to), { migrationsFolder: MIGRATIONS })

    const target = new Set(await tablesOf(to))
    const started = Date.now()
    const report: string[] = []
    let problems = 0

    for (const table of await tablesOf(from)) {
      if (!target.has(table)) {
        console.log(`  ${table}: not in this codebase's schema — skipped`)
        continue
      }
      const wanted = new Set(await columnsOf(to, table))
      const columns = (await columnsOf(from, table)).filter((c) => wanted.has(c))
      const t = Date.now()
      const sent = await copyTable(from, to, table, columns)
      const [had, has] = [await count(from, table), await count(to, table)]
      const secs = Math.round((Date.now() - t) / 1000)

      /* Exchange rates hold duplicates the old unique index let through
         (migration 0003); the new one turns them away, which is the point. */
      let line = `  ${table.padEnd(28)} ${has.toLocaleString().padStart(10)}  ${secs}s`
      if (has !== had) {
        if (table === 'exchange_rates' && has < had) line += `  (${(had - has).toLocaleString()} duplicates left behind)`
        else {
          problems++
          line += `  EXPECTED ${had.toLocaleString()} (sent ${sent.toLocaleString()})`
        }
      }
      report.push(line)
      console.log(line)
    }

    console.log(`\nCopied in ${Math.round((Date.now() - started) / 1000)}s:\n${report.join('\n')}`)
    if (problems) {
      console.error(`\n${problems} table(s) did not arrive whole. Run it again: rows already copied are skipped.`)
      return 1
    }
    console.log('\nThe new database holds everything the old one did.')
    return 0
  } finally {
    from.close()
    to.close()
  }
}

const dir = mkdtempSync(join(tmpdir(), 'zimindex-move-'))
let code = 1
try {
  code = await move(dir)
} catch (e) {
  if (e instanceof OldDatabaseRefused) {
    console.error(`The old database would not give up its data:\n${e.message}`)
    code = 3
  } else {
    console.error(explainRemoteError(e))
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
process.exit(code)
