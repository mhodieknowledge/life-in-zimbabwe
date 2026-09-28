/**
 * Copy a libSQL database — usually the hosted one — into a local file.
 *
 * Used by scripts/export-turso.mts (moving off Turso) and by
 * scripts/build-snapshots.mts (computing the heavy views away from the
 * site). Every table is read once, in rowid order, a few thousand rows at
 * a time, so a copy costs exactly one read of each row against a
 * row-metered quota, rather than the quadratic cost of LIMIT/OFFSET.
 *
 * The schema comes from this codebase's migrations, not from the source,
 * so the file is exactly what the code expects.
 */
import type { Client } from '@libsql/client'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { resolve } from 'node:path'

const PAGE = 2000

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`

async function copyTable(remote: Client, local: Client, table: string, localColumns: Set<string>, log: (s: string) => void) {
  let after = Number.MIN_SAFE_INTEGER
  let copied = 0
  let columns: string[] | null = null

  for (;;) {
    const page = await remote.execute({
      sql: `SELECT rowid AS "__rowid__", * FROM ${quote(table)} WHERE rowid > ? ORDER BY rowid LIMIT ${PAGE}`,
      args: [after],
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
    if (copied % (PAGE * 25) === 0) log(`  ${table}: ${copied.toLocaleString()} rows…`)
  }
  return copied
}

export async function copyDatabase(opts: {
  remote: Client
  /** A file path; it must not exist yet. */
  localPath: string
  /** Only these tables; every table when omitted. */
  tables?: string[]
  log?: (s: string) => void
}): Promise<{ rows: number; tables: Record<string, number> }> {
  const log = opts.log ?? console.log
  const local = createClient({ url: `file:${opts.localPath}` })
  try {
    await migrate(drizzle(local), { migrationsFolder: resolve(import.meta.dirname, 'migrations') })

    const remoteTables = (
      await opts.remote.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'libsql_%' AND name NOT LIKE '\\_%' ESCAPE '\\' ORDER BY name",
      )
    ).rows.map((r) => String(r.name))
    const localTables = new Set(
      (await local.execute("SELECT name FROM sqlite_master WHERE type = 'table'")).rows.map((r) => String(r.name)),
    )

    const counts: Record<string, number> = {}
    let rows = 0
    for (const table of remoteTables) {
      if (opts.tables && !opts.tables.includes(table)) continue
      if (!localTables.has(table)) {
        log(`  ${table}: not in this codebase's schema — skipped`)
        continue
      }
      const localColumns = new Set(
        (await local.execute(`PRAGMA table_info(${quote(table)})`)).rows.map((r) => String(r.name)),
      )
      const n = await copyTable(opts.remote, local, table, localColumns, log)
      counts[table] = n
      rows += n
      log(`  ${table}: ${n.toLocaleString()} rows`)
    }
    return { rows, tables: counts }
  } finally {
    local.close()
  }
}

/** Turso refusing reads, said in words someone can act on. */
export function explainRemoteError(e: unknown): string {
  const msg = e instanceof Error ? `${e.message} ${(e.cause as Error | undefined)?.message ?? ''}` : String(e)
  if (/BLOCKED|reads are blocked|upgrade your plan/i.test(msg)) {
    return (
      "Turso is refusing reads: the free plan's monthly row-read quota is used up.\n" +
      'It resets at the start of the next calendar month; upgrading the plan unblocks it at once.'
    )
  }
  return msg
}
