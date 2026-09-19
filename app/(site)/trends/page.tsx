import Link from 'next/link'
import type { Metadata } from 'next'
import { db, schema } from '@/lib/db'
import { getSeries } from '@/lib/calc/prices'
import { headlineInflation, priceMovers } from '@/lib/db/queries'
import { seriesEra, REDENOMINATION } from '@/lib/currency'
import { fmtMonth, fmtMoney, unitName } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, Icon, Disclosure, EmptyState } from '@/components/ui'
import { KeyValue, Trend, Meta, StatusChip } from '@/components/data'
import { TrendChart, ChartCard, Sparkline } from '@/components/charts'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Trends',
  description: 'How Zimbabwean prices have changed over time.',
}

export default async function TrendsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const selected = (Array.isArray(sp.item) ? sp.item[0] : sp.item) ?? 'petrol'

  const obs = db.select().from(schema.priceObservations).all()
  const items = new Map(db.select().from(schema.items).all().map((i) => [i.id, i]))

  const monthsByItem = new Map<string, Set<string>>()
  for (const o of obs) {
    const s = monthsByItem.get(o.itemId) ?? new Set()
    s.add(o.observedAt.slice(0, 7))
    monthsByItem.set(o.itemId, s)
  }

  const candidates = [...monthsByItem.entries()]
    .filter(([id, m]) => m.size >= 4 && items.has(id))
    .map(([id, m]) => ({ id, name: items.get(id)!.canonicalName, months: m.size }))
    .sort((a, b) => b.months - a.months)
    .slice(0, 40)

  const series = getSeries(selected)
  const item = items.get(selected)
  const inflation = headlineInflation()
  const movers = priceMovers(8)

  const data = series.map((s) => ({
    label: fmtMonth(s.period),
    value: s.value,
    era: seriesEra(s.currency, `${s.period}-01`),
    n: s.n,
  }))

  const crossesEra = new Set(data.map((d) => d.era)).size > 1
  const first = series[0]
  const last = series[series.length - 1]
  const changePct =
    first && last && first.currency === last.currency && first.value
      ? ((last.value - first.value) / first.value) * 100
      : null

  return (
    <div className="page" style={{ paddingBottom: 40 }}>
      <PageHeader
        eyebrow="Trends"
        title={item?.canonicalName ?? 'Trends'}
        metric={last ? fmtMoney(last.value, last.currency) : undefined}
        metricUnit={series.length ? `${series.length} months` : undefined}
        chips={
          <>
            {changePct != null && !crossesEra && (
              <Chip tone={changePct > 0 ? 'critical' : 'positive'} icon={changePct > 0 ? 'arrow_upward' : 'arrow_downward'}>
                {Math.abs(changePct).toFixed(1)}% over the series
              </Chip>
            )}
            {crossesEra && <Chip tone="caution" icon="history">Crosses currency change</Chip>}
          </>
        }
      />

      {/* Item picker */}
      <section style={{ marginTop: 20 }}>
        <form method="get" className="liz-filterbar">
          <div className="liz-search">
            <Icon name="trending_up" size={18} style={{ color: 'var(--text-3)' }} />
            <select name="item" defaultValue={selected} aria-label="Choose a series" style={{ border: 0, background: 'transparent', minHeight: 46, paddingLeft: 0 }}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.months} months)</option>
              ))}
            </select>
          </div>
          <Button type="submit" variant="tonal">Show</Button>
        </form>
      </section>

      {data.length > 2 ? (
        <section style={{ marginTop: 24 }}>
          <ChartCard>
            <TrendChart
              title={`${item?.canonicalName ?? selected} price by month`}
              data={data}
              format={(v) => (v >= 1000 ? v.toFixed(0) : v.toFixed(2))}
              height={300}
            />
            {crossesEra && (
              <Meta parts={[`ZWL and ZiG values are not comparable · changed ${REDENOMINATION.date}`]} />
            )}
          </ChartCard>
        </section>
      ) : (
        <section style={{ marginTop: 24 }}>
          <EmptyState icon="trending_up" title="Not enough dated observations" />
        </section>
      )}

      {movers.length > 0 && (
        <section style={{ marginTop: 48 }}>
          <SectionHeader title="Biggest moves" subtitle="Measured between two observed periods." />
          <div className="liz-grid-movers">
            {movers.map((m) => (
              <Card key={m.itemId} href={`/trends?item=${m.itemId}`} variant="outlined" padding={16}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <p className="t-sm clamp-2" style={{ fontWeight: 600 }} title={m.name}>{m.name}</p>
                  <Trend pct={m.changePct} />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, marginTop: 10 }}>
                  <span className="t-metric-sm num">{fmtMoney(m.current, m.currency)}</span>
                  {m.series.length > 2 && <Sparkline values={m.series} width={64} height={22} label={`${m.name} trend`} />}
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {series.length > 0 && (
        <section style={{ marginTop: 44 }}>
          <Disclosure label="The underlying points" tone="quiet">
            <Card variant="filled" padding={18}>
              {series.slice(-14).reverse().map((s) => (
                <KeyValue
                  key={`${s.period}-${s.currency}`}
                  label={fmtMonth(s.period)}
                  sub={`${s.n} observation${s.n === 1 ? '' : 's'}`}
                  value={`${s.value.toFixed(2)} ${s.currency}`}
                  muted={s.currency === 'ZWL'}
                />
              ))}
            </Card>
          </Disclosure>
        </section>
      )}
    </div>
  )
}
