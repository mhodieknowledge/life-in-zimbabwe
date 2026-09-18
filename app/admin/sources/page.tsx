import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { sourceCatalogue } from '@/lib/db/queries'
import { db, schema } from '@/lib/db'
import { desc, eq } from 'drizzle-orm'
import { relativeAge, fmtDate } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, Badge, GapNotice } from '@/components/data/ui'

export const dynamic = 'force-dynamic'

async function toggleSource(formData: FormData) {
  'use server'
  const user = await requireRole(['admin'])
  if (!user) redirect('/admin/login')
  const id = String(formData.get('id'))
  const active = formData.get('active') === 'true'
  db.update(schema.sources).set({ isActive: active }).where(eq(schema.sources.id, id)).run()
  redirect('/admin/sources')
}

export default async function AdminSources() {
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')

  const sources = sourceCatalogue()
  const runs = db.select().from(schema.ingestionRuns).orderBy(desc(schema.ingestionRuns.startedAt)).limit(20).all()
  const blocked = db.select().from(schema.fetches).where(eq(schema.fetches.robotsAllowed, false)).limit(20).all()

  return (
    <div className="wrap py-10">
      <h1 className="text-[1.8rem]">Sources and ingestion</h1>
      <p className="mt-2 max-w-[62ch] text-[15px]" style={{ color: 'var(--ink-soft)' }}>
        Deactivating a source stops its collector on the next run. Existing observations are kept —
        we never delete collected data, only stop adding to it.
      </p>

      <section className="mt-10">
        <SectionHead title="Sources" />
        <Ledger>
          {sources.map((s) => (
            <LedgerRow
              key={s.id}
              label={
                <span className="flex flex-wrap items-center gap-2">
                  {s.name}
                  <Badge tone={s.kind === 'official' ? 'official' : s.kind === 'community' ? 'community' : 'mute'}>{s.kind}</Badge>
                  <Badge tone={s.isActive ? 'good' : 'alert'}>{s.isActive ? 'active' : 'inactive'}</Badge>
                </span>
              }
              sub={s.licenceNote ?? undefined}
              meta={
                <span className="flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--ink-mute)' }}>
                  {s.robotsPolicy && <span>robots: {s.robotsPolicy}</span>}
                  <span>{s.fetches.toLocaleString()} requests</span>
                  {s.lastFetch && <span>last {relativeAge(new Date(s.lastFetch * 1000).toISOString().slice(0, 10))}</span>}
                  {user.role === 'admin' && (
                    <form action={toggleSource} className="inline">
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="active" value={String(!s.isActive)} />
                      <button type="submit" className="underline"
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-mute)', font: 'inherit', padding: 0 }}>
                        {s.isActive ? 'deactivate' : 'activate'}
                      </button>
                    </form>
                  )}
                </span>
              }
              value={
                <span>
                  {(s.observations + s.statistics).toLocaleString()}
                  {s.latestObserved && <span className="unit-label mt-0.5 block">to {fmtDate(s.latestObserved)}</span>}
                </span>
              }
            />
          ))}
        </Ledger>
      </section>

      <section className="mt-12">
        <SectionHead title="Ingestion runs" lede="Run collectors with: npm run ingest -- [collector]" />
        <Ledger>
          {runs.map((r) => (
            <LedgerRow
              key={r.id}
              label={r.collector}
              sub={r.log ? r.log.split('\n').slice(0, 2).join(' · ').slice(0, 150) : undefined}
              meta={<Badge tone={r.status === 'success' ? 'good' : r.status === 'failed' ? 'alert' : 'estimate'}>{r.status}</Badge>}
              value={
                <span>
                  {r.observationsWritten.toLocaleString()}
                  <span className="unit-label mt-0.5 block">
                    {relativeAge(new Date(r.startedAt * 1000).toISOString().slice(0, 10))}
                  </span>
                </span>
              }
            />
          ))}
          {runs.length === 0 && <LedgerRow label="No runs recorded" value="" muted />}
        </Ledger>
      </section>

      {blocked.length > 0 && (
        <section className="mt-12">
          <SectionHead title="Blocked by robots.txt" lede="Requests the fetcher declined to make. This is the policy working, not a fault." />
          <Ledger>
            {blocked.map((f) => (
              <LedgerRow key={f.id} label={<code className="text-[12px]">{f.url.slice(0, 80)}</code>} sub={f.error ?? undefined}
                         value={fmtDate(new Date(f.requestedAt * 1000).toISOString().slice(0, 10))} muted />
            ))}
          </Ledger>
        </section>
      )}

      <GapNotice tone="info">
        The fetcher re-reads each host&rsquo;s robots.txt every six hours. If a publisher adds a
        restriction, collection stops automatically — no deployment required.
      </GapNotice>
    </div>
  )
}
