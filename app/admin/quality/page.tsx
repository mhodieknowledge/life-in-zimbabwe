import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { db, schema } from '@/lib/db'
import { desc, sql } from 'drizzle-orm'
import { fmtMoney, relativeAge } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, Badge, GapNotice, StatRow } from '@/components/data/ui'

export const dynamic = 'force-dynamic'

export default async function QualityPage() {
  const user = await requireRole(['admin', 'moderator'])
  if (!user) redirect('/admin/login')

  const flagged = db
    .select()
    .from(schema.priceObservations)
    .where(sql`${schema.priceObservations.qualityFlags} is not null`)
    .orderBy(desc(schema.priceObservations.collectedAt))
    .limit(60)
    .all()

  const flaggedRates = db
    .select()
    .from(schema.exchangeRates)
    .where(sql`${schema.exchangeRates.qualityFlags} is not null`)
    .all()

  const items = new Map(db.select().from(schema.items).all().map((i) => [i.id, i.canonicalName]))

  const bySeverity = new Map<string, number>()
  const byCode = new Map<string, number>()
  for (const f of flagged) {
    for (const flag of JSON.parse(f.qualityFlags!) as { code: string; severity: string }[]) {
      bySeverity.set(flag.severity, (bySeverity.get(flag.severity) ?? 0) + 1)
      byCode.set(flag.code, (byCode.get(flag.code) ?? 0) + 1)
    }
  }

  const lowConfidence = db
    .select({ n: sql<number>`count(*)` })
    .from(schema.priceObservations)
    .where(sql`${schema.priceObservations.confidence} < 0.2`)
    .get()

  return (
    <div className="wrap py-10">
      <h1 className="text-[1.8rem]">Data quality</h1>
      <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
        Flagged observations are kept, not deleted. They stay in the record as evidence of what a
        source published, and their confidence penalty keeps them out of headline figures.
      </p>

      <div className="mt-8 grid gap-x-10 md:grid-cols-3">
        <StatRow label="Flagged observations" figure={flagged.length.toLocaleString()} />
        <StatRow label="Severe flags" figure={(bySeverity.get('severe') ?? 0).toLocaleString()} />
        <StatRow label="Below 0.2 confidence" figure={Number(lowConfidence?.n ?? 0).toLocaleString()}
                 note={<p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>excluded from aggregates by default</p>} />
      </div>

      {byCode.size > 0 && (
        <section className="mt-12">
          <SectionHead title="Flags by kind" />
          <Ledger>
            {[...byCode.entries()].sort((a, b) => b[1] - a[1]).map(([code, n]) => (
              <LedgerRow key={code} label={<code className="text-[13px]">{code}</code>} value={n.toLocaleString()} />
            ))}
          </Ledger>
        </section>
      )}

      {flaggedRates.length > 0 && (
        <section className="mt-12">
          <SectionHead title="Flagged exchange rates" />
          <Ledger>
            {flaggedRates.map((r) => {
              const flags = JSON.parse(r.qualityFlags!) as { code: string; severity: string; message: string }[]
              return (
                <LedgerRow
                  key={r.id}
                  label={`${r.basis}${r.retailerId ? ` (${r.retailerId})` : ''}`}
                  sub={flags[0]?.message}
                  meta={<Badge tone={flags[0]?.severity === 'severe' ? 'alert' : 'estimate'}>{flags[0]?.code}</Badge>}
                  value={r.rate.toFixed(4)}
                />
              )
            })}
          </Ledger>
        </section>
      )}

      <section className="mt-12">
        <SectionHead title="Flagged observations" />
        {flagged.length === 0 ? (
          <GapNotice tone="info">Nothing flagged.</GapNotice>
        ) : (
          <Ledger>
            {flagged.map((f) => {
              const flags = JSON.parse(f.qualityFlags!) as { code: string; severity: string; message: string }[]
              return (
                <LedgerRow
                  key={f.id}
                  label={items.get(f.itemId) ?? f.itemId}
                  sub={flags.map((x) => x.message).join(' · ')}
                  meta={
                    <span className="flex flex-wrap items-center gap-2">
                      {flags.map((x) => (
                        <Badge key={x.code} tone={x.severity === 'severe' ? 'alert' : 'estimate'}>{x.code}</Badge>
                      ))}
                      <span className="text-[11px]" style={{ color: 'var(--ink-mute)' }}>
                        confidence {f.confidence.toFixed(3)} · {relativeAge(f.observedAt)} · {f.sourceId}
                      </span>
                    </span>
                  }
                  value={fmtMoney(f.valueMin, f.currency)}
                />
              )
            })}
          </Ledger>
        )}
      </section>
    </div>
  )
}
