import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { db, schema } from '@/lib/db'
import { desc, sql } from 'drizzle-orm'
import { fmtMoney, relativeAge } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, EmptyState, Disclosure } from '@/components/ui'
import { MetricWidget, KeyValue } from '@/components/data'
import { BarList } from '@/components/charts'

export const dynamic = 'force-dynamic'

export default async function QualityPage() {
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')

  const flagged = await db
    .select()
    .from(schema.priceObservations)
    .where(sql`${schema.priceObservations.qualityFlags} is not null`)
    .orderBy(desc(schema.priceObservations.collectedAt))
    .limit(60)
    .all()

  const flaggedRates = await db
    .select()
    .from(schema.exchangeRates)
    .where(sql`${schema.exchangeRates.qualityFlags} is not null`)
    .all()

  const items = new Map((await db.select().from(schema.items).all()).map((i) => [i.id, i.canonicalName]))

  const bySeverity = new Map<string, number>()
  const byCode = new Map<string, number>()
  for (const f of flagged) {
    for (const flag of JSON.parse(f.qualityFlags!) as { code: string; severity: string }[]) {
      bySeverity.set(flag.severity, (bySeverity.get(flag.severity) ?? 0) + 1)
      byCode.set(flag.code, (byCode.get(flag.code) ?? 0) + 1)
    }
  }

  const lowConfidence = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.priceObservations)
    .where(sql`${schema.priceObservations.confidence} < 0.2`)
    .get()

  const severe = bySeverity.get('severe') ?? 0

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        eyebrow="Admin"
        title="Data quality"
        chips={
          severe > 0
            ? <Chip tone="critical" icon="warning">{severe} severe</Chip>
            : <Chip tone="positive" icon="check_circle">No severe flags</Chip>
        }
      />

      <section style={{ marginTop: 24 }}>
        <div className="liz-grid-metrics">
          <MetricWidget label="Flagged observations" value={flagged.length.toLocaleString()} icon="warning" />
          <MetricWidget label="Severe flags" value={severe.toLocaleString()} icon="warning" accent={severe > 0} />
          <MetricWidget
            label="Below 0.2 confidence"
            value={Number(lowConfidence?.n ?? 0).toLocaleString()}
            unit="excluded from aggregates"
            icon="visibility"
          />
        </div>
      </section>

      <div style={{ marginTop: 16 }}>
        <Disclosure label="Why flagged data is kept" icon="info" tone="quiet">
          <p className="t-sm" style={{ color: 'var(--text-2)' }}>
            Flagged observations stay in the record as evidence of what a source published. Their
            confidence penalty is what keeps them out of headline figures — deletion would lose the
            evidence and hide the disagreement.
          </p>
        </Disclosure>
      </div>

      {byCode.size > 0 && (
        <section style={{ marginTop: 40 }}>
          <SectionHeader title="Flags by kind" />
          <Card variant="outlined" padding={20}>
            <BarList
              items={[...byCode.entries()].sort((a, b) => b[1] - a[1]).map(([code, n]) => ({ label: code, value: n }))}
              format={(v) => v.toLocaleString()}
              title="Validation flags by code"
            />
          </Card>
        </section>
      )}

      {flaggedRates.length > 0 && (
        <section style={{ marginTop: 40 }}>
          <SectionHeader title="Flagged exchange rates" />
          <Card variant="outlined" padding={18}>
            {flaggedRates.map((r) => {
              const flags = JSON.parse(r.qualityFlags!) as { code: string; severity: string; message: string }[]
              return (
                <KeyValue
                  key={r.id}
                  label={`${r.basis}${r.retailerId ? ` (${r.retailerId})` : ''}`}
                  sub={flags[0]?.message}
                  value={
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Chip size="sm" tone={flags[0]?.severity === 'severe' ? 'critical' : 'caution'}>
                        {flags[0]?.code}
                      </Chip>
                      <span className="num">{r.rate.toFixed(4)}</span>
                    </span>
                  }
                />
              )
            })}
          </Card>
        </section>
      )}

      <section style={{ marginTop: 40 }}>
        <SectionHeader title="Flagged observations" />
        {flagged.length === 0 ? (
          <EmptyState icon="check_circle" title="Nothing flagged" />
        ) : (
          <Card variant="outlined" padding={18}>
            {flagged.map((f) => {
              const flags = JSON.parse(f.qualityFlags!) as { code: string; severity: string; message: string }[]
              return (
                <div key={f.id} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14, padding: '13px 0' }}>
                  <div style={{ minWidth: 0 }}>
                    <p className="t-sm" style={{ fontWeight: 650 }}>{items.get(f.itemId) ?? f.itemId}</p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 5 }}>
                      {flags.map((x) => (
                        <Chip key={x.code} size="sm" tone={x.severity === 'severe' ? 'critical' : 'caution'}>
                          {x.code}
                        </Chip>
                      ))}
                    </div>
                    <p className="t-xs num" style={{ color: 'var(--text-3)', marginTop: 5 }}>
                      confidence {f.confidence.toFixed(3)} · {relativeAge(f.observedAt)} · {f.sourceId}
                    </p>
                  </div>
                  <span className="t-sm num" style={{ fontWeight: 650, flexShrink: 0 }}>
                    {fmtMoney(f.valueMin, f.currency)}
                  </span>
                </div>
              )
            })}
          </Card>
        )}
      </section>
    </div>
  )
}
