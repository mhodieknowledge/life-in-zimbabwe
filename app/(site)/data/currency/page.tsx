import type { Metadata } from 'next'
import { latestRates, rateSpread } from '@/lib/db/queries'
import { BASIS_LABELS, type RateBasis } from '@/lib/currency'
import { loadPovertyLines } from '@/lib/calc/affordability'
import { fmtMoney, relativeAge } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Disclosure, Button } from '@/components/ui'
import { KeyValue, Meta, StatusChip } from '@/components/data'
import { BarList, ChartCard } from '@/components/charts'

/* Cached and revalidated rather than rebuilt per request. Collectors
   run at most daily, so serving a five-minute-old page costs nothing in
   accuracy and turns every navigation from a round trip to the database
   into a static serve. */
export const revalidate = 300

export const metadata: Metadata = {
  title: 'Exchange rates',
  description: 'Every USD/ZiG rate in force — official, business, informal, cash and retailer till rates.',
}

const ORDER: RateBasis[] = ['official', 'interbank_max', 'informal_low', 'informal_high', 'cash']

export default async function CurrencyPage() {
  const rates = await latestRates()
  const spread = await rateSpread()
  const poverty = await loadPovertyLines()

  const headline = ORDER.map((b) => rates.find((r) => r.basis === b && !r.retailerId)).filter(Boolean)
  const retailers = rates.filter((r) => r.retailerId).sort((a, b) => b.rate - a.rate)
  const salary = 10_000

  return (
    <div className="page" style={{ paddingBottom: 40 }}>
      <PageHeader
        breadcrumb={[{ label: 'Data', href: '/data' }]}
        eyebrow="Exchange rates"
        title="USD / ZiG"
        metric={spread ? `${spread.official.toFixed(2)} → ${spread.cash.toFixed(2)}` : undefined}
        metricUnit={spread ? `official → cash · ${spread.spreadPct.toFixed(0)}% apart` : undefined}
        chips={spread ? <Chip icon="schedule">{relativeAge(spread.observedAt)}</Chip> : undefined}
      />

      <section style={{ marginTop: 28 }}>
        <ChartCard title="Rates in force">
          <BarList
            title="USD to ZiG by rate basis"
            items={headline.map((r) => ({ label: BASIS_LABELS[r!.basis as RateBasis] ?? r!.basis, value: r!.rate }))}
            format={(v) => v.toFixed(2)}
            highlight={BASIS_LABELS.cash}
          />
        </ChartCard>
      </section>

      {/* One salary, every rate — the concrete consequence */}
      <section style={{ marginTop: 44 }}>
        <SectionHeader title={`${fmtMoney(salary, 'ZWG', { decimals: 0 })} in US dollars`} subtitle="The same money, at each rate." />
        <Card variant="outlined" padding={20}>
          {headline.map((r) => (
            <KeyValue
              key={r!.basis}
              label={BASIS_LABELS[r!.basis as RateBasis] ?? r!.basis}
              sub={`at ${r!.rate.toFixed(4)}`}
              value={fmtMoney(salary / r!.rate, 'USD', { decimals: 2 })}
              emphasis={r!.basis === 'official'}
            />
          ))}
        </Card>
      </section>

      {retailers.length > 0 && (
        <section style={{ marginTop: 44 }}>
          <SectionHeader title="Retailer till rates" subtitle="What shops charge to convert a USD price into ZiG." />
          <Card variant="outlined" padding={20}>
            {retailers.map((r) => {
              const official = rates.find((x) => x.basis === 'official' && !x.retailerId)
              return (
                <KeyValue
                  key={r.retailerId!}
                  label={r.retailerName ?? r.retailerId!}
                  sub={official ? `${(((r.rate / official.rate) - 1) * 100).toFixed(1)}% over official` : undefined}
                  value={r.rate.toFixed(2)}
                />
              )
            })}
          </Card>
        </section>
      )}

      {poverty && headline.length > 0 && (
        <section style={{ marginTop: 44 }}>
          <SectionHeader title="The poverty line moves too" subtitle={`ZIMSTAT publishes it as ${fmtMoney(poverty.tcpl, poverty.currency, { decimals: 2 })}.`} />
          <div className="liz-grid-metrics">
            {headline.slice(0, 3).map((r) => (
              <Card key={`p-${r!.basis}`} variant="filled" padding={18}>
                <p className="t-label">{BASIS_LABELS[r!.basis as RateBasis]}</p>
                <p className="t-metric num" style={{ marginTop: 8 }}>
                  {fmtMoney(poverty.tcpl / r!.rate, 'USD', { decimals: 2 })}
                </p>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section style={{ marginTop: 40 }}>
        <Disclosure label="How rates are handled" tone="quiet">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <KeyValue label="Conversion names its basis" value="Always" />
            <KeyValue label="Rate used" value="In force on the observation date" muted />
            <KeyValue label="Missing rate" value="Fails, never substitutes" muted />
            <KeyValue label="Currency change" value="Drawn as a break" muted />
          </div>
          {rates.some((r) => r.flags.length > 0) && (
            <div style={{ marginTop: 12 }}>
              <StatusChip status="thin" />
              <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 6 }}>
                {rates.find((r) => r.flags.length > 0)?.flags[0].message}
              </p>
            </div>
          )}
          <div style={{ marginTop: 14 }}>
            <Button href="/methodology" variant="outlined" size="sm" trailingIcon="arrow_forward">Methodology</Button>
          </div>
        </Disclosure>
      </section>
    </div>
  )
}
