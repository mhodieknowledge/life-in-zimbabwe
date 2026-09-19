import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { sourceCatalogue } from '@/lib/db/queries'
import { db, schema } from '@/lib/db'
import { desc, eq } from 'drizzle-orm'
import { relativeAge, fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, Disclosure } from '@/components/ui'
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
  redirect('/admin/sources')
}

export default async function AdminSources() {
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')

  const sources = await sourceCatalogue()
  const runs = await db.select().from(schema.ingestionRuns).orderBy(desc(schema.ingestionRuns.startedAt)).limit(20).all()
  const blocked = await db.select().from(schema.fetches).where(eq(schema.fetches.robotsAllowed, false)).limit(20).all()

  const active = sources.filter((s) => s.isActive).length

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        eyebrow="Admin"
        title="Sources & ingestion"
        chips={
          <>
            <Chip tone="positive" icon="check_circle">{active} active</Chip>
            {sources.length - active > 0 && <Chip icon="close">{sources.length - active} inactive</Chip>}
            {blocked.length > 0 && <Chip icon="shield">{blocked.length} robots-blocked</Chip>}
          </>
        }
      />

      <section style={{ marginTop: 28 }}>
        <SectionHeader title="Sources" subtitle="Deactivating stops the collector on its next run. Collected data is never deleted." />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {sources.map((s) => (
            <Card key={s.id} variant="outlined" padding={16}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 }}>
                <div style={{ minWidth: 0 }}>
                  <p className="t-body" style={{ fontWeight: 650 }}>{s.name}</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    <StatusChip status={s.kind === 'official' ? 'official' : s.kind === 'community' ? 'community' : 'estimate'} />
                    <Chip size="sm" tone={s.isActive ? 'positive' : 'critical'}>{s.isActive ? 'active' : 'inactive'}</Chip>
                    {s.robotsPolicy && <Chip size="sm" icon="shield">{s.robotsPolicy}</Chip>}
                  </div>
                  <p className="t-xs num" style={{ color: 'var(--text-3)', marginTop: 6 }}>
                    {s.fetches.toLocaleString()} requests
                    {s.lastFetch ? ` · last ${ago(s.lastFetch)}` : ''}
                  </p>
                  {s.licenceNote && (
                    <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>{s.licenceNote}</p>
                  )}
                </div>

                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <p className="t-metric-sm num">{(s.observations + s.statistics).toLocaleString()}</p>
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
