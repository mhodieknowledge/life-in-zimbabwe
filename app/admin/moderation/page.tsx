import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { moderationQueue, approveContribution, rejectContribution, contributionStats } from '@/lib/contributions'
import { db, schema } from '@/lib/db'
import { fmtMoney, relativeAge } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, Badge, GapNotice } from '@/components/data/ui'

export const dynamic = 'force-dynamic'

async function approve(formData: FormData) {
  'use server'
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')
  const id = Number(formData.get('id'))
  if (Number.isFinite(id)) approveContribution(id, user.id)
  redirect('/admin/moderation')
}

async function reject(formData: FormData) {
  'use server'
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')
  const id = Number(formData.get('id'))
  const reason = String(formData.get('reason') ?? 'Not verifiable')
  if (Number.isFinite(id)) rejectContribution(id, user.id, reason)
  redirect('/admin/moderation')
}

export default async function ModerationPage() {
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')

  const queue = moderationQueue(80)
  const stats = contributionStats()
  const locations = new Map(db.select().from(schema.locations).all().map((l) => [l.id, l.name]))
  const categories = new Map(db.select().from(schema.categories).all().map((c) => [c.id, c.name]))

  const waiting = queue.filter((c) => c.status === 'pending' || c.status === 'flagged')
  const decided = queue.filter((c) => c.status !== 'pending' && c.status !== 'flagged')

  return (
    <div className="wrap py-10">
      <h1 className="text-[1.8rem]">Moderation</h1>
      <p className="mt-2 max-w-[60ch] text-[15px]" style={{ color: 'var(--ink-soft)' }}>
        Community reports do not reach public figures until approved here. Approving projects the
        report into the observation table as a community-sourced price, visibly distinct from a
        gazetted or official figure.
      </p>

      <div className="mt-6 flex flex-wrap gap-4 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
        <span>{stats.pending} pending</span>
        <span>{stats.flagged} flagged</span>
        <span>{stats.approved} approved</span>
        <span>{stats.rejected} rejected</span>
      </div>

      <section className="mt-10">
        <SectionHead title={`Waiting (${waiting.length})`} />
        {waiting.length === 0 ? (
          <GapNotice tone="info">Nothing waiting. The queue is clear.</GapNotice>
        ) : (
          <div>
            {waiting.map((c) => {
              const flags: { code: string; severity: string; message: string }[] = c.qualityFlags ? JSON.parse(c.qualityFlags) : []
              return (
                <article key={c.id} className="rule-t py-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <h3 className="text-[1.05rem]">{c.itemNameRaw ?? c.itemId}</h3>
                      <p className="mt-1 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
                        {categories.get(c.categoryId ?? '') ?? c.categoryId} ·{' '}
                        {locations.get(c.locationId ?? '') ?? c.locationId}
                        {c.retailerNameRaw && ` · ${c.retailerNameRaw}`} · observed {c.observedAt} ({relativeAge(c.observedAt)})
                      </p>
                    </div>
                    <p className="figure num text-[1.2rem]">
                      {fmtMoney(c.value, c.currency)}
                      <span className="unit-label ml-1">per {c.quantity} {c.unit}</span>
                    </p>
                  </div>

                  {c.note && <p className="mt-2 text-[14px]" style={{ color: 'var(--ink-soft)' }}>&ldquo;{c.note}&rdquo;</p>}

                  {c.evidenceUrl && (
                    <p className="mt-1 text-[13px]">
                      <a href={c.evidenceUrl} target="_blank" rel="noopener noreferrer nofollow">Evidence link</a>{' '}
                      <span style={{ color: 'var(--ink-mute)' }}>(opens externally — treat with care)</span>
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge tone={c.status === 'flagged' ? 'alert' : 'estimate'}>{c.status}</Badge>
                    <span className="text-[11px]" style={{ color: 'var(--ink-mute)' }}>
                      confidence {c.confidence.toFixed(2)}
                    </span>
                    {flags.map((f) => (
                      <span key={f.code} className="text-[11px]" style={{ color: f.severity === 'severe' ? 'var(--accent)' : 'var(--warn)' }}>
                        {f.message}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    <form action={approve}>
                      <input type="hidden" name="id" value={c.id} />
                      <button type="submit" className="px-4 py-2 text-[14px] font-semibold"
                              style={{ background: 'var(--good)', color: 'var(--ground)', border: 'none', cursor: 'pointer', minHeight: 40 }}>
                        Approve
                      </button>
                    </form>
                    <form action={reject} className="flex items-end gap-2">
                      <input type="hidden" name="id" value={c.id} />
                      <label className="text-[12px]">
                        <span className="mb-1 block" style={{ color: 'var(--ink-mute)' }}>Reason</span>
                        <input type="text" name="reason" defaultValue="Not verifiable" style={{ width: '14rem', minHeight: 40 }} />
                      </label>
                      <button type="submit" className="px-4 py-2 text-[14px]"
                              style={{ border: '1px solid var(--rule-strong)', background: 'transparent', cursor: 'pointer', minHeight: 40 }}>
                        Reject
                      </button>
                    </form>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {decided.length > 0 && (
        <section className="mt-12">
          <SectionHead title="Recently decided" />
          <Ledger>
            {decided.slice(0, 20).map((c) => (
              <LedgerRow
                key={c.id}
                label={c.itemNameRaw ?? c.itemId ?? String(c.id)}
                sub={c.rejectionReason ?? undefined}
                meta={<Badge tone={c.status === 'approved' ? 'good' : c.status === 'duplicate' ? 'mute' : 'estimate'}>{c.status}</Badge>}
                value={fmtMoney(c.value, c.currency)}
              />
            ))}
          </Ledger>
        </section>
      )}
    </div>
  )
}
