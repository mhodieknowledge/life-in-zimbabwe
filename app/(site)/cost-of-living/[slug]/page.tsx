import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { db, schema } from '@/lib/db'
import { categoryBySlug, itemsInCategory, categorySummaries } from '@/lib/db/queries'
import { getSeries } from '@/lib/calc/prices'
import { computeElectricity, loadElectricityTariff } from '@/lib/calc/electricity'
import { fmtMoney, fmtMonth, relativeAge, fmtDate } from '@/lib/format'
import { eraFor } from '@/lib/currency'
import { SectionHead, Ledger, LedgerRow, GapNotice, Badge, StatRow } from '@/components/data/ui'
import { LineChart } from '@/components/charts/primitives'
import { eq } from 'drizzle-orm'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const cat = categoryBySlug(slug)
  if (!cat) return { title: 'Category not found' }
  return {
    title: `${cat.name} prices in Zimbabwe`,
    description: cat.description ?? `Current ${cat.name.toLowerCase()} prices in Zimbabwe, with sources, dates and confidence shown for every figure.`,
  }
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const cat = categoryBySlug(slug)
  if (!cat) notFound()

  const items = itemsInCategory(cat.id, 80)
  const summary = categorySummaries().find((c) => c.id === cat.id)
  const tariff = cat.domain === 'energy' ? loadElectricityTariff() : null

  // Longest-running item in this category, for the trend panel.
  const trendItem = items.slice().sort((a, b) => b.n - a.n)[0]
  const series = trendItem ? getSeries(trendItem.id) : []
  const chartData = series.map((s) => ({
    label: fmtMonth(s.period),
    value: s.value,
    era: s.currency === 'ZWL' ? 'ZWL' : eraFor(`${s.period}-01`),
    n: s.n,
  }))

  const sources = db.select().from(schema.sources).all()

  return (
    <div className="wrap py-10 md:py-14">
      <nav aria-label="Breadcrumb" className="mb-4 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
        <Link href="/cost-of-living" className="no-underline hover:underline">Cost of living</Link>
        <span aria-hidden="true"> / </span>
        <span>{cat.name}</span>
      </nav>

      <header className="max-w-[62ch]">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <p className="unit-label">{cat.domain}</p>
          {cat.isEssential && <Badge tone="good">Essential</Badge>}
          <Badge>{cat.volatility} volatility</Badge>
          {cat.coicopCode && <Badge tone="official">COICOP {cat.coicopCode}</Badge>}
        </div>
        <h1 className="text-[clamp(1.8rem,5vw,2.8rem)]">{cat.name}</h1>
        {cat.description && (
          <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>{cat.description}</p>
        )}
      </header>

      {/* Electricity gets the tariff structure, not a price list — the cost
          of a unit depends on how many you have already used. */}
      {tariff && (
        <section className="mt-12">
          <SectionHead
            eyebrow="Tariff structure"
            title="Electricity is billed in steps, not at one rate"
            lede={`Each band costs more per unit than the last, and the ${tariff.levyName ?? 'levy'} applies on top of all of them. This is why your bill rises faster than your usage.`}
          />
          <Ledger>
            {tariff.bands.map((b) => (
              <LedgerRow
                key={b.seq}
                label={b.toUnits == null ? `${b.fromUnits} units and above` : `${b.fromUnits}–${b.toUnits} units`}
                value={<span>{fmtMoney(b.unitPrice, tariff.currency, { decimals: 4 })}<span className="unit-label ml-1">/kWh</span></span>}
              />
            ))}
            <LedgerRow
              label={`${tariff.levyName ?? 'Levy'} on every band`}
              value={<span>+{(tariff.levyPct * 100).toFixed(0)}%</span>}
              muted
            />
          </Ledger>

          <div className="mt-8 grid gap-x-10 md:grid-cols-3">
            {[100, 300, 600].map((k) => {
              const r = computeElectricity(k)
              return (
                <StatRow
                  key={k}
                  label={`${k} units a month`}
                  figure={fmtMoney(r.value, r.currency, { decimals: 2 })}
                  note={
                    <p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>
                      {fmtMoney(r.value / k, r.currency, { decimals: 4 })} effective per unit
                    </p>
                  }
                />
              )
            })}
          </div>
          <p className="mt-4 text-[13px]">
            <Link href="/calculators/electricity">Work out your own bill →</Link>
          </p>
          <p className="mt-2 text-[12px]" style={{ color: 'var(--ink-mute)' }}>
            Tariff in force from {fmtDate(tariff.validFrom)}. {tariff.notes}
          </p>
        </section>
      )}

      {items.length > 0 ? (
        <section className="mt-12">
          <SectionHead
            eyebrow="Current prices"
            title={`${items.length} item${items.length === 1 ? '' : 's'} with current prices`}
            lede="Median of the most recent observation per seller. Ranges show the spread we actually observed, not a margin of error."
          />
          <Ledger>
            {items.map((i) => (
              <LedgerRow
                key={i.id}
                label={i.name}
                sub={i.unit ? `per ${i.unit}` : undefined}
                meta={
                  <span className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--ink-mute)' }}>
                    <span>{relativeAge(i.observedAt)}</span>
                    <span>·</span>
                    <span>{i.n} observation{i.n === 1 ? '' : 's'}</span>
                    {i.retailers > 0 && <><span>·</span><span>{i.retailers} seller{i.retailers === 1 ? '' : 's'}</span></>}
                    {i.n < 3 && <Badge tone="estimate">Thin data</Badge>}
                  </span>
                }
                value={
                  <span>
                    {fmtMoney(i.median, i.currency)}
                    {i.min !== i.max && (
                      <span className="unit-label ml-1.5">
                        {fmtMoney(i.min, i.currency)}–{fmtMoney(i.max, i.currency)}
                      </span>
                    )}
                  </span>
                }
              />
            ))}
          </Ledger>
        </section>
      ) : (
        <GapNotice>
          <strong>No current prices in this category.</strong>{' '}
          {summary && summary.totalCount > 0
            ? `We hold ${summary.totalCount.toLocaleString()} historical observations here, but all from before the April 2024 currency change. They are shown in trends, and deliberately not converted forward into a present-day figure.`
            : 'We hold no data here yet.'}{' '}
          <Link href="/contribute">Contributing a price you have paid</Link> is the fastest way to change that.
        </GapNotice>
      )}

      {chartData.length > 2 && trendItem && (
        <section className="mt-14">
          <SectionHead
            eyebrow="Over time"
            title={`${trendItem.name} — the longest series we hold here`}
            lede={
              chartData.some((d) => d.era === 'ZWL') && chartData.some((d) => d.era !== 'ZWL') ? (
                <>
                  This series crosses Zimbabwe&rsquo;s 2024 currency change. The break is drawn as a
                  break: the figures either side are in different currencies and are not comparable
                  as a single line.
                </>
              ) : (
                'Median observed price by month.'
              )
            }
          />
          <LineChart
            title={`${trendItem.name} price over time`}
            data={chartData}
            currency={trendItem.currency}
            valueFormat={(v) => (v >= 1000 ? v.toFixed(0) : v.toFixed(2))}
            height={260}
          />
        </section>
      )}

      <section className="mt-14">
        <p className="unit-label mb-2">Sources for this category</p>
        <p className="text-[13px]" style={{ color: 'var(--ink-soft)' }}>
          {[...new Set(items.map(() => ''))].length >= 0 &&
            sources
              .filter((s) => s.isActive && s.kind !== 'editorial')
              .map((s) => s.name)
              .join(' · ')}
        </p>
        <p className="mt-2 text-[13px]"><Link href="/data/sources">How each source is collected and verified →</Link></p>
      </section>
    </div>
  )
}
