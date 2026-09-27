import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { sourceHealth, type SourceState } from '@/lib/db/queries'
import { db, schema } from '@/lib/db'
import { desc, eq } from 'drizzle-orm'
import { refreshData } from '@/lib/refresh'
import { relativeAge, fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, Disclosure, type ChipTone } from '@/components/ui'
import { KeyValue, StatusChip } from '@/components/data'

export const dynamic = 'force-dynamic'

const ago = (epochSeconds: number) => relativeAge(new Date(epochSeconds * 1000).toISOString().slice(0, 10))

async function toggleSource(formData: FormData) {
  'use server'
  const user = await requireRole(['admin'])
  if (!user) redirect('/admin/login')
  const id = String(formData.get('id'))
  const active = formData.get('active') === 'true'
  await db.update(schema.sources).set({ isActive: active }).where(eq(schema.sources.id, id)).run()
  refreshData()
  redirect('/admin/sources')
}

export default async function AdminSources() {
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')

  const sources = await sourceHealth()
  const runs = await db.select().from(schema.ingestionRuns).orderBy(desc(schema.ingestionRuns.startedAt)).limit(20).all()
  const blocked = await db.select().from(schema.fetches).where(eq(schema.fetches.robotsAllowed, false)).limit(20).all()

  /* Worst first. A page that lists twelve sources alphabetically makes
     whoever is on call read all twelve to find the one that broke. */
  const ranked = [...sources].sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state])
  const counts = ranked.reduce<Record<string, number>>((acc, s) => {
    acc[s.state] = (acc[s.state] ?? 0) + 1
    return acc
  }, {})
  const wrong = ranked.filter((s) => s.state !== 'healthy' && s.state !== 'inactive').length

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        eyebrow="Admin"
        title="Sources & ingestion"
        chips={
          <>
            {(Object.keys(STATE_ORDER) as SourceState[])
              .filter((st) => counts[st])
              .map((st) => (
                <Chip key={st} tone={STATE_TONE[st]} icon={STATE_ICON[st]}>
                  {counts[st]} {STATE_LABEL[st].toLowerCase()}
                </Chip>
              ))}
            {blocked.length > 0 && <Chip icon="shield">{blocked.length} robots-blocked</Chip>}
          </>
        }
      />

      <section style={{ marginTop: 28 }}>
        <SectionHeader
          title="Sources"
          subtitle={
            wrong === 0
              ? 'Every active source is fetching, writing and current. Deactivating stops a collector on its next run; collected data is never deleted.'
              : `${wrong} source${wrong === 1 ? '' : 's'} need${wrong === 1 ? 's' : ''} attention. Deactivating stops a collector on its next run; collected data is never deleted.`
          }
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {ranked.map((s) => (
            <Card key={s.id} variant="outlined" padding={16}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 }}>
                <div style={{ minWidth: 0 }}>
                  <p className="t-body" style={{ fontWeight: 650 }}>{s.name}</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    <StatusChip status={s.kind === 'official' ? 'official' : s.kind === 'community' ? 'community' : 'estimate'} />
                    <Chip size="sm" tone={STATE_TONE[s.state]} icon={STATE_ICON[s.state]}>
                      {STATE_LABEL[s.state]}
                    </Chip>
                    {s.robotsPolicy && <Chip size="sm" icon="shield">{s.robotsPolicy}</Chip>}
                  </div>

                  {/* The diagnosis, not just the colour. */}
                  <p className="t-xs" style={{ color: 'var(--text-2)', marginTop: 7, maxWidth: '62ch' }}>
                    {s.reason}
                  </p>

                  <p className="t-xs num" style={{ color: 'var(--text-3)', marginTop: 6 }}>
                    {s.fetches.toLocaleString()} requests
                    {s.lastFetch ? ` · last ${ago(s.lastFetch)}` : ''}
                    {s.recentFetches > 0 && ` · ${s.recentFetches} in 30 days`}
                    {s.recentErrors > 0 && `, ${s.recentErrors} failed`}
                    {s.flagged > 0 && ` · ${s.flagged.toLocaleString()} flagged`}
                  </p>
                  {s.licenceNote && (
                    <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>{s.licenceNote}</p>
                  )}
                </div>

                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <p className="t-metric-sm num">{s.rows.toLocaleString()}</p>
                  {s.latestObserved && (
                    <p className="t-xs num" style={{ color: 'var(--text-3)' }}>to {fmtDate(s.latestObserved)}</p>
                  )}
                  {user.role === 'admin' && (
                    <form action={toggleSource} style={{ marginTop: 8 }}>
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="active" value={String(!s.isActive)} />
                      <Button type="submit" variant="text" size="sm">
                        {s.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </form>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section style={{ marginTop: 44 }}>
        <SectionHeader title="Ingestion runs" subtitle="npm run ingest -- [collector]" />
        <Card variant="outlined" padding={18}>
          {runs.length === 0 ? (
            <p className="t-sm" style={{ color: 'var(--text-3)' }}>No runs recorded.</p>
          ) : (
            runs.map((r) => (
              <KeyValue
                key={r.id}
                label={r.collector}
                sub={r.log ? r.log.split('\n').slice(0, 2).join(' · ').slice(0, 130) : undefined}
                value={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <Chip size="sm" tone={r.status === 'success' ? 'positive' : r.status === 'failed' ? 'critical' : 'caution'}>
                      {r.status}
                    </Chip>
                    <span className="num">{r.observationsWritten.toLocaleString()}</span>
                    <span className="t-xs num" style={{ color: 'var(--text-3)' }}>{ago(r.startedAt)}</span>
                  </span>
                }
              />
            ))
          )}
        </Card>
      </section>

      {blocked.length > 0 && (
        <section style={{ marginTop: 44 }}>
          <SectionHeader title="Blocked by robots.txt" subtitle="Requests the fetcher declined to make — the policy working, not a fault." />
          <Card variant="outlined" padding={18}>
            {blocked.map((f) => (
              <KeyValue
                key={f.id}
                label={<code className="t-xs">{f.url.slice(0, 80)}</code>}
                sub={f.error ?? undefined}
                value={<span className="t-xs num" style={{ color: 'var(--text-3)' }}>{fmtDate(new Date(f.requestedAt * 1000).toISOString().slice(0, 10))}</span>}
                muted
              />
            ))}
          </Card>
        </section>
      )}

      <div style={{ marginTop: 24 }}>
        <Disclosure label="How robots policy is applied" icon="shield" tone="quiet">
          <p className="t-sm" style={{ color: 'var(--text-2)' }}>
            The fetcher re-reads each host&rsquo;s robots.txt every six hours. If a publisher adds a
            restriction, collection stops automatically — no deployment required.
          </p>
        </Disclosure>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Source states                                                       */
/* ------------------------------------------------------------------ */

/* Worst first, which is also the order they are listed in. "Inactive"
   sits at the end rather than the top because it is a decision somebody
   made, not a fault. */
const STATE_ORDER: Record<SourceState, number> = {
  failing: 0,
  silent: 1,
  flagged: 2,
  stale: 3,
  blocked: 4,
  healthy: 5,
  inactive: 6,
}

const STATE_LABEL: Record<SourceState, string> = {
  failing: 'Failing',
  silent: 'Silent',
  flagged: 'Mostly flagged',
  stale: 'Stale',
  blocked: 'Robots-blocked',
  healthy: 'Healthy',
  inactive: 'Inactive',
}

const STATE_TONE: Record<SourceState, ChipTone> = {
  failing: 'critical',
  silent: 'critical',
  flagged: 'caution',
  stale: 'caution',
  blocked: 'neutral',
  healthy: 'positive',
  inactive: 'neutral',
}

const STATE_ICON: Record<SourceState, string> = {
  failing: 'error',
  silent: 'volume_off',
  flagged: 'flag',
  stale: 'schedule',
  blocked: 'shield',
  healthy: 'check_circle',
  inactive: 'pause',
}
