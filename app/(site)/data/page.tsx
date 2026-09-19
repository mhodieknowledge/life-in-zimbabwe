import Link from 'next/link'
import type { Metadata } from 'next'
import { headlineInflation, provincialInflation, dataCoverage } from '@/lib/db/queries'
import { loadPovertyLines } from '@/lib/calc/affordability'
import { fmtMoney } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, Disclosure } from '@/components/ui'
import { MetricWidget, KeyValue, StatusChip } from '@/components/data'
import { BarList, ChartCard } from '@/components/charts'

/* Cached and revalidated rather than rebuilt per request. Collectors
   run at most daily, so serving a five-minute-old page costs nothing in
   accuracy and turns every navigation from a round trip to the database
   into a static serve. */
export const revalidate = 300

export const metadata: Metadata = {
  title: 'Official statistics',
  description: "Zimbabwe's official inflation, provincial price indices and poverty lines.",
}

export default async function DataPage() {
  const inflation = await headlineInflation()
  const zwg = await provincialInflation('ZWG')
  const usd = await provincialInflation('USD')
  const poverty = await loadPovertyLines()
  const coverage = await dataCoverage()

  return (
    <div className="page" style={{ paddingBottom: 40 }}>
      <PageHeader
        eyebrow="Official statistics"
        title="The national picture"
        chips={
          <>
            <Chip tone="primary" icon="verified">ZIMSTAT</Chip>
            {inflation[0]?.period && <Chip icon="calendar_month">{inflation[0].period}</Chip>}
          </>
        }
        action={<Button href="/data/currency" variant="outlined" icon="currency_exchange">Exchange rates</Button>}
      />

      {/* Three series, because the state publishes three */}
      <section style={{ marginTop: 28 }}>
        <SectionHeader title="Inflation" subtitle="Zimbabwe publishes a rate for each currency it transacts in." />
        <div className="liz-grid-metrics stagger">
          {inflation.map((s) => (
            <MetricWidget
              key={s.series}
              label={s.label}
              value={s.yoy != null ? `${s.yoy.toFixed(1)}%` : '—'}
              unit="year on year"
              trend={s.mom}
              sub={s.period}
              status="official"
            />
          ))}
        </div>
      </section>

      {poverty && (
        <section style={{ marginTop: 52 }}>
          <SectionHeader title="Poverty lines" subtitle="Per person, per month." />
          <div className="liz-grid-metrics">
            <MetricWidget
              label="Food poverty line"
              value={fmtMoney(poverty.fpl, poverty.currency, { decimals: 2 })}
              unit="2,100 kcal a day"
              sub={poverty.period}
              status="official"
              icon="nutrition"
            />
            <MetricWidget
              label="Total consumption line"
              value={fmtMoney(poverty.tcpl, poverty.currency, { decimals: 2 })}
              unit="food + non-food"
              sub={poverty.period}
              status="official"
              icon="balance"
            />
          </div>
        </section>
      )}

      <section style={{ marginTop: 52 }}>
        <SectionHeader title="By province" subtitle="The same month, two currencies, two experiences." action="Cities" actionHref="/cities" />
        <div className="liz-split-even">
          <ChartCard title="ZiG">
            <BarList
              title="Year-on-year ZiG inflation by province"
              items={zwg.map((p) => ({ label: p.name, value: p.yoy }))}
              format={(v) => `${v.toFixed(1)}%`}
            />
          </ChartCard>
          <ChartCard title="US dollar">
            <BarList
              title="Year-on-year USD inflation by province"
              items={usd.map((p) => ({ label: p.name, value: p.yoy }))}
              format={(v) => `${v.toFixed(1)}%`}
            />
          </ChartCard>
        </div>
      </section>

      <section style={{ marginTop: 44 }}>
        <Disclosure label="What we hold" tone="quiet">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <KeyValue label="Official statistics" value={coverage.officialStatistics} />
            <KeyValue label="Price observations" value={coverage.observations.toLocaleString()} />
            <KeyValue label="Current era" value={coverage.currentObservations.toLocaleString()} muted />
            <KeyValue label="Distinct items" value={coverage.items.toLocaleString()} muted />
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
            <Button href="/data/sources" variant="outlined" size="sm" trailingIcon="arrow_forward">Sources</Button>
            <Button href="/methodology" variant="text" size="sm" trailingIcon="arrow_forward">Methodology</Button>
          </div>
        </Disclosure>
      </section>
    </div>
  )
}
