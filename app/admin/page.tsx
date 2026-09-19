import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { dataCoverage, sourceCatalogue } from '@/lib/db/queries'
import { contributionStats } from '@/lib/contributions'
import { db, schema } from '@/lib/db'
import { desc, sql } from 'drizzle-orm'
import { fmtDate, relativeAge } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button } from '@/components/ui'
import { MetricWidget, KeyValue, StatusChip } from '@/components/data'

export const dynamic = 'force-dynamic'

const ago = (epochSeconds: number) => relativeAge(new Date(epochSeconds * 1000).toISOString().slice(0, 10))

export default async function AdminHome() {
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')

  const coverage = await dataCoverage()
  const contrib = await contributionStats()
  const sources = await sourceCatalogue()

  const flagged = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.priceObservations)
    .where(sql`${schema.priceObservations.qualityFlags} is not null`)
    .get()

  const runs = await db.select().from(schema.ingestionRuns).orderBy(desc(schema.ingestionRuns.startedAt)).limit(8).all()
  const recentFetches = await db.select().from(schema.fetches).orderBy(desc(schema.fetches.requestedAt)).limit(200).all()
  const failures = recentFetches.filter((f) => f.error)

  const staleSources = sources.filter(
    (s) => s.isActive && s.lastFetch && Date.now() / 1000 - s.lastFetch > 3 * 86_400 && s.kind !== 'community' && s.kind !== 'editorial',
  )

  const queue = contrib.pending + contrib.flagged

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        eyebrow="Admin"
        title="System overview"
        chips={
          <>
            {queue > 0 && <Chip tone="caution" icon="inbox">{queue} awaiting review</Chip>}
            {staleSources.length > 0 && <Chip tone="critical" icon="warning">{staleSources.length} stale source{staleSources.length === 1 ? '' : 's'}</Chip>}
            {queue === 0 && staleSources.length === 0 && <Chip tone="positive" icon="check_circle">Nothing needs attention</Chip>}
          </>
        }
        action={queue > 0 ? <Button href="/admin/moderation" variant="filled" icon="check_circle">Open the queue</Button> : undefined}
      />

      <section style={{ marginTop: 24 }}>
        <div className="liz-grid-metrics">
          <MetricWidget
            label="Observations"
            value={coverage.observations.toLocaleString()}
            unit={`${coverage.currentObservations.toLocaleString()} current era`}
            icon="database"
          />
          <MetricWidget
            label="Awaiting moderation"
            value={queue.toLocaleString()}
            unit={`${contrib.flagged} flagged`}
            icon="inbox"
            href="/admin/moderation"
            accent={queue > 0}
          />
          <MetricWidget
            label="Flagged observations"
            value={Number(flagged?.n ?? 0).toLocaleString()}
            unit="excluded from headline figures"
            icon="warning"
            href="/admin/quality"
          />
          <MetricWidget
            label="Fetch failures"
            value={failures.length.toLocaleString()}
            unit={`in the last ${recentFetches.length} requests`}
            icon="warning"
          />
        </div>
      </section>

      {staleSources.length > 0 && (
        <Card variant="outlined" padding={18} style={{ marginTop: 20, borderColor: 'var(--caution)' }}>
          <p className="t-label" style={{ marginBottom: 8 }}>Stale collection</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {staleSources.map((s) => (
              <Chip key={s.id} tone="caution" icon="schedule">{s.name}</Chip>
            ))}
          </div>
          <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 10 }}>
            Not fetched in over three days. Check the collector schedule.
          </p>
        </Card>
      )}

      <section style={{ marginTop: 44 }}>
        <SectionHeader title="Recent ingestion runs" />
        <Card variant="outlined" padding={18}>
          {runs.length === 0 ? (
            <p className="t-sm" style={{ color: 'var(--text-3)' }}>No runs recorded yet.</p>
          ) : (
            runs.map((r) => (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '11px 0' }}>
                <div style={{ minWidth: 0 }}>
                  <p className="t-sm" style={{ fontWeight: 650 }}>{r.collector}</p>
                  <p className="t-xs num" style={{ color: 'var(--text-3)' }}>
                    {ago(r.startedAt)}{r.errors ? ` · ${r.errors} error${r.errors === 1 ? '' : 's'}` : ''}
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                  <Chip
                    size="sm"
                    tone={r.status === 'success' ? 'positive' : r.status === 'failed' ? 'critical' : 'caution'}
                  >
                    {r.status}
                  </Chip>
                  <span className="t-sm num" style={{ fontWeight: 650, minWidth: 60, textAlign: 'right' }}>
                    {r.observationsWritten.toLocaleString()}
                  </span>
                </div>
              </div>
            ))
          )}
        </Card>
      </section>

      <section style={{ marginTop: 44 }}>
        <SectionHeader title="Sources" action="Manage" actionHref="/admin/sources" />
        <Card variant="outlined" padding={18}>
          {sources.map((s) => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '11px 0' }}>
              <div style={{ minWidth: 0 }}>
                <p className="t-sm" style={{ fontWeight: 650 }}>{s.name}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <StatusChip status={s.kind === 'official' ? 'official' : s.kind === 'community' ? 'community' : 'estimate'} />
                  {!s.isActive && <Chip size="sm" tone="critical">inactive</Chip>}
                  {s.lastFetch && (
                    <span className="t-xs num" style={{ color: 'var(--text-3)' }}>{ago(s.lastFetch)}</span>
                  )}
                </div>
              </div>
              <span className="t-sm num" style={{ fontWeight: 650, flexShrink: 0 }}>
                {(s.observations + s.statistics).toLocaleString()}
              </span>
            </div>
          ))}
        </Card>
      </section>

      {failures.length > 0 && (
        <section style={{ marginTop: 44 }}>
          <SectionHeader title="Recent fetch failures" />
          <Card variant="outlined" padding={18}>
            {failures.slice(0, 10).map((f) => (
              <KeyValue
                key={f.id}
                label={<code className="t-xs">{f.url.slice(0, 74)}</code>}
                sub={f.error ?? undefined}
                value={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <Chip size="sm" tone={f.robotsAllowed ? 'caution' : 'critical'}>
                      {f.robotsAllowed ? `HTTP ${f.httpStatus ?? '—'}` : 'robots disallowed'}
                    </Chip>
                    <span className="t-xs num" style={{ color: 'var(--text-3)' }}>
                      {fmtDate(new Date(f.requestedAt * 1000).toISOString().slice(0, 10))}
                    </span>
                  </span>
                }
              />
            ))}
          </Card>
        </section>
      )}
    </div>
  )
}
