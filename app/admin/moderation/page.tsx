import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { moderationQueue, approveContribution, rejectContribution, contributionStats } from '@/lib/contributions'
import { refCategoryMap, refLocationMap } from '@/lib/db/reference'
import { refreshData } from '@/lib/refresh'
import { fmtMoney, relativeAge } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, EmptyState } from '@/components/ui'
import { KeyValue } from '@/components/data'
import { TextInput } from '@/components/form'

export const dynamic = 'force-dynamic'

async function approve(formData: FormData) {
  'use server'
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')
  const id = Number(formData.get('id'))
  if (Number.isFinite(id)) {
    const r = await approveContribution(id, user.id)
    /* An approval writes a price observation, so every cached view of
       the shelf is now out of date. */
    if (r.ok) refreshData()
  }
  redirect('/admin/moderation')
}

async function reject(formData: FormData) {
  'use server'
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')
  const id = Number(formData.get('id'))
  const reason = String(formData.get('reason') ?? 'Not verifiable')
  if (Number.isFinite(id)) await rejectContribution(id, user.id, reason)
  redirect('/admin/moderation')
}

export default async function ModerationPage() {
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')

  const queue = await moderationQueue(80)
  const stats = await contributionStats()
  const locations = await refLocationMap()
  const categories = await refCategoryMap()

  const waiting = queue.filter((c) => c.status === 'pending' || c.status === 'flagged')
  const decided = queue.filter((c) => c.status !== 'pending' && c.status !== 'flagged')

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        eyebrow="Admin"
        title="Moderation"
        metric={waiting.length > 0 ? String(waiting.length) : undefined}
        metricUnit={waiting.length > 0 ? 'waiting' : undefined}
        chips={
          <>
            <Chip icon="schedule">{stats.pending} pending</Chip>
            {stats.flagged > 0 && <Chip tone="caution" icon="warning">{stats.flagged} flagged</Chip>}
            <Chip tone="positive" icon="check_circle">{stats.approved} approved</Chip>
            <Chip icon="close">{stats.rejected} rejected</Chip>
          </>
        }
      />

      <section style={{ marginTop: 28 }}>
        {waiting.length === 0 ? (
          <EmptyState icon="check_circle" title="The queue is clear" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {waiting.map((c) => {
              const flags: { code: string; severity: string; message: string }[] = c.qualityFlags
                ? JSON.parse(c.qualityFlags)
                : []
              return (
                <Card key={c.id} variant="outlined" padding={20}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
                    <div style={{ minWidth: 0 }}>
                      <p className="t-h3">{c.itemNameRaw ?? c.itemId}</p>
                      <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>
                        {categories.get(c.categoryId ?? '')?.name ?? c.categoryId} ·{' '}
                        {locations.get(c.locationId ?? '')?.name ?? c.locationId}
                        {c.retailerNameRaw && ` · ${c.retailerNameRaw}`} · {relativeAge(c.observedAt)}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <p className="t-metric-sm num">{fmtMoney(c.value, c.currency)}</p>
                      <p className="t-xs num" style={{ color: 'var(--text-3)' }}>
                        per {c.quantity} {c.unit}
                      </p>
                    </div>
                  </div>

                  {c.note && (
                    <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 12, fontStyle: 'italic' }}>
                      &ldquo;{c.note}&rdquo;
                    </p>
                  )}

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                    <Chip size="sm" tone={c.status === 'flagged' ? 'critical' : 'neutral'}>{c.status}</Chip>
                    <Chip size="sm" icon="check_circle">confidence {c.confidence.toFixed(2)}</Chip>
                    {flags.map((f) => (
                      <Chip key={f.code} size="sm" tone={f.severity === 'severe' ? 'critical' : 'caution'} icon="warning">
                        {f.message}
                      </Chip>
                    ))}
                    {c.evidenceUrl && (
                      <a
                        href={c.evidenceUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="t-xs"
                        style={{ alignSelf: 'center', color: 'var(--primary)', fontWeight: 600 }}
                      >
                        Evidence ↗ (external — treat with care)
                      </a>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12, marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                    <form action={approve}>
                      <input type="hidden" name="id" value={c.id} />
                      <Button type="submit" variant="filled" icon="check_circle">Approve</Button>
                    </form>
                    <form action={reject} style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flex: '1 1 300px', minWidth: 0 }}>
                      <input type="hidden" name="id" value={c.id} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <TextInput name="reason" defaultValue="Not verifiable" />
                      </div>
                      <Button type="submit" variant="outlined">Reject</Button>
                    </form>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </section>

      {decided.length > 0 && (
        <section style={{ marginTop: 44 }}>
          <SectionHeader title="Recently decided" />
          <Card variant="outlined" padding={18}>
            {decided.slice(0, 20).map((c) => (
              <KeyValue
                key={c.id}
                label={c.itemNameRaw ?? c.itemId ?? String(c.id)}
                sub={c.rejectionReason ?? undefined}
                value={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <Chip size="sm" tone={c.status === 'approved' ? 'positive' : 'neutral'}>{c.status}</Chip>
                    <span className="num">{fmtMoney(c.value, c.currency)}</span>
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
