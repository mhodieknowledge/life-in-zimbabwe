import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { dataCoverage, sourceCatalogue } from '@/lib/db/queries'
import { contributionStats } from '@/lib/contributions'
import { db, schema } from '@/lib/db'
import { desc, sql } from 'drizzle-orm'
import { fmtDate, relativeAge } from '@/lib/format'
import { StatRow, Ledger, LedgerRow, Badge, SectionHead, GapNotice } from '@/components/data/ui'

export const dynamic = 'force-dynamic'

export default async function AdminHome() {
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')

  const coverage = dataCoverage()
  const contrib = contributionStats()
  const sources = sourceCatalogue()

  const flagged = db
    .select({ n: sql<number>`count(*)` })
    .from(schema.priceObservations)
    .where(sql`${schema.priceObservations.qualityFlags} is not null`)
    .get()

  const runs = db.select().from(schema.ingestionRuns).orderBy(desc(schema.ingestionRuns.startedAt)).limit(8).all()
  const recentFetches = db.select().from(schema.fetches).orderBy(desc(schema.fetches.requestedAt)).limit(200).all()
  const failures = recentFetches.filter((f) => f.error)

  const staleSources = sources.filter(
    (s) => s.isActive && s.lastFetch && Date.now() / 1000 - s.lastFetch > 3 * 86_400 && s.kind !== 'community' && s.kind !== 'editorial',
  )

  return (
    <div className="wrap py-10">
      <h1 className="text-[1.8rem]">System overview</h1>

      <div className="mt-8 grid gap-x-10 md:grid-cols-4">
        <StatRow label="Observations" figure={coverage.observations.toLocaleString()}
                 note={<p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>{coverage.currentObservations.toLocaleString()} current era</p>} />
        <StatRow label="Awaiting moderation" figure={(contrib.pending + contrib.flagged).toLocaleString()}
                 note={<p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>{contrib.flagged} flagged</p>} />
        <StatRow label="Flagged observations" figure={Number(flagged?.n ?? 0).toLocaleString()}
                 note={<p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>excluded from headline figures</p>} />
        <StatRow label="Fetch failures" figure={failures.length.toLocaleString()}
                 note={<p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>in the last {recentFetches.length} requests</p>} />
      </div>

      {(contrib.pending > 0 || contrib.flagged > 0) && (
        <GapNotice>
          <strong>{contrib.pending + contrib.flagged} contribution{contrib.pending + contrib.flagged === 1 ? '' : 's'} waiting.</strong>{' '}
          Community reports do not appear publicly until reviewed.{' '}
          <Link href="/admin/moderation">Open the queue →</Link>
        </GapNotice>
      )}

      {staleSources.length > 0 && (
        <GapNotice>
          <strong>Stale collection.</strong> {staleSources.map((s) => s.name).join(', ')} {staleSources.length === 1 ? 'has' : 'have'} not
          been fetched in over three days. Check the collector schedule.
        </GapNotice>
      )}

      <section className="mt-12">
        <SectionHead title="Recent ingestion runs" />
        <Ledger>
          {runs.map((r) => (
            <LedgerRow
              key={r.id}
              label={r.collector}
              sub={`${relativeAge(new Date(r.startedAt * 1000).toISOString().slice(0, 10))}${r.errors ? ` · ${r.errors} error(s)` : ''}`}
              meta={
                <Badge tone={r.status === 'success' ? 'good' : r.status === 'failed' ? 'alert' : 'estimate'}>
                  {r.status}
                </Badge>
              }
              value={<span>{r.observationsWritten.toLocaleString()}<span className="unit-label ml-1">rows</span></span>}
            />
          ))}
          {runs.length === 0 && <LedgerRow label="No runs recorded yet" value="" muted />}
        </Ledger>
      </section>

      <section className="mt-12">
        <SectionHead title="Sources" />
        <Ledger>
          {sources.map((s) => (
            <LedgerRow
              key={s.id}
              label={s.name}
              sub={s.robotsPolicy ?? undefined}
              meta={
                <span className="flex flex-wrap gap-2">
                  <Badge tone={s.kind === 'official' ? 'official' : s.kind === 'community' ? 'community' : 'mute'}>{s.kind}</Badge>
                  {!s.isActive && <Badge tone="alert">inactive</Badge>}
                  {s.lastFetch && (
                    <span className="text-[11px]" style={{ color: 'var(--ink-mute)' }}>
                      last fetch {relativeAge(new Date(s.lastFetch * 1000).toISOString().slice(0, 10))}
                    </span>
                  )}
                </span>
              }
              value={<span>{(s.observations + s.statistics).toLocaleString()}</span>}
            />
          ))}
        </Ledger>
      </section>

      {failures.length > 0 && (
        <section className="mt-12">
          <SectionHead title="Recent fetch failures" />
          <Ledger>
            {failures.slice(0, 10).map((f) => (
              <LedgerRow
                key={f.id}
                label={<code className="text-[12px]">{f.url.slice(0, 74)}</code>}
                sub={f.error ?? undefined}
                meta={<Badge tone={f.robotsAllowed ? 'estimate' : 'alert'}>{f.robotsAllowed ? `HTTP ${f.httpStatus ?? '—'}` : 'robots disallowed'}</Badge>}
                value={fmtDate(new Date(f.requestedAt * 1000).toISOString().slice(0, 10))}
              />
            ))}
          </Ledger>
        </section>
      )}
    </div>
  )
}
