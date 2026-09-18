import Link from 'next/link'
import type { Metadata } from 'next'
import { db, schema } from '@/lib/db'
import { getSeries } from '@/lib/calc/prices'
import { headlineInflation } from '@/lib/db/queries'
import { eraFor, REDENOMINATION } from '@/lib/currency'
import { fmtMonth, fmtDate } from '@/lib/format'
import { SectionHead, GapNotice, Ledger, LedgerRow, Badge } from '@/components/data/ui'
import { LineChart } from '@/components/charts/primitives'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Trends',
  description:
    'How Zimbabwean prices have changed over time — with currency-era breaks drawn honestly rather than interpolated across.',
}

export default async function TrendsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const selected = (Array.isArray(sp.item) ? sp.item[0] : sp.item) ?? 'petrol'

  // Items with enough dated observations to form a series.
  const obs = db.select().from(schema.priceObservations).all()
  const items = db.select().from(schema.items).all()
  const itemMap = new Map(items.map((i) => [i.id, i]))

  const monthsByItem = new Map<string, Set<string>>()
  for (const o of obs) {
    const s = monthsByItem.get(o.itemId) ?? new Set()
    s.add(o.observedAt.slice(0, 7))
    monthsByItem.set(o.itemId, s)
  }

  const candidates = [...monthsByItem.entries()]
    .filter(([id, months]) => months.size >= 4 && itemMap.has(id))
    .map(([id, months]) => ({ id, name: itemMap.get(id)!.canonicalName, months: months.size }))
    .sort((a, b) => b.months - a.months)
    .slice(0, 24)

  const series = getSeries(selected)
  const item = itemMap.get(selected)
  const inflation = headlineInflation()

  const chartData = series.map((s) => ({
    label: fmtMonth(s.period),
    value: s.value,
    era: s.currency === 'ZWL' ? 'ZWL' : eraFor(`${s.period}-01`),
    n: s.n,
  }))

  const eras = [...new Set(chartData.map((d) => d.era))]
  const crossesEra = eras.length > 1

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[64ch]">
        <p className="unit-label mb-3">Trends</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">How costs have moved</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          Zimbabwe changed its currency in April 2024. Any chart that runs a continuous line across
          that date is telling you something untrue, so ours do not — the break is drawn as a break.
        </p>
      </header>

      <section className="mt-10">
        <div className="flex flex-wrap gap-x-8 gap-y-3 text-[14px]" style={{ color: 'var(--ink-soft)' }}>
          {inflation.map((i) => (
            <span key={i.series}>
              <span className="unit-label">{i.label}</span>{' '}
              <span className="num font-semibold">{i.yoy != null ? `${i.yoy.toFixed(1)}%` : '—'}</span>{' '}
              <span className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>y/y · {i.period}</span>
            </span>
          ))}
          <Badge tone="official">ZIMSTAT</Badge>
        </div>
      </section>

      <section className="mt-10">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="text-[13px]">
            <span className="mb-1 block font-medium">Show the series for</span>
            <select name="item" defaultValue={selected} style={{ minWidth: '18rem', width: 'auto' }}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.months} months)</option>
              ))}
            </select>
          </label>
          <button type="submit" className="px-4 py-2 text-[14px] font-semibold"
                  style={{ background: 'var(--ink)', color: 'var(--ground)', border: 'none', cursor: 'pointer', minHeight: 44 }}>
            Show
          </button>
        </form>
      </section>

      {chartData.length > 1 && item ? (
        <section className="mt-10">
          <SectionHead
            title={item.canonicalName}
            lede={`${chartData.length} monthly points, from ${chartData[0].label} to ${chartData[chartData.length - 1].label}. Median observed price in each month.`}
          />
          <LineChart
            title={`${item.canonicalName} price by month`}
            data={chartData}
            currency={series[0]?.currency ?? ''}
            valueFormat={(v) => (v >= 1000 ? v.toFixed(0) : v.toFixed(2))}
            height={300}
            description={
              crossesEra
                ? 'This series spans Zimbabwe’s 2024 currency redenomination. Values either side are in different currencies and are not directly comparable.'
                : undefined
            }
          />

          {crossesEra && (
            <GapNotice>
              <strong>This series crosses the currency change.</strong> Values before{' '}
              {fmtDate(REDENOMINATION.date)} are in Zimbabwe dollars (ZWL); values after are in ZiG.
              The redenomination was {REDENOMINATION.zwlPerZig.toLocaleString()} ZWL to 1 ZiG. We
              draw the discontinuity rather than converting across it, because a converted line
              would imply a continuity of purchasing power that did not exist.
            </GapNotice>
          )}

          <div className="mt-8">
            <p className="unit-label mb-3">The underlying points</p>
            <Ledger>
              {series.slice(-14).reverse().map((s) => (
                <LedgerRow
                  key={`${s.period}-${s.currency}`}
                  label={fmtMonth(s.period)}
                  sub={`${s.n} observation${s.n === 1 ? '' : 's'}`}
                  meta={s.currency === 'ZWL' ? <Badge tone="estimate">ZWL era</Badge> : undefined}
                  value={<span>{s.value.toFixed(2)} <span className="unit-label">{s.currency}</span></span>}
                />
              ))}
            </Ledger>
          </div>
        </section>
      ) : (
        <GapNotice>
          Not enough dated observations for this item to draw a series.
        </GapNotice>
      )}

      <section className="mt-14 max-w-[64ch]">
        <SectionHead title="How to read our trends" />
        <ul className="m-0 list-none space-y-4 p-0 text-[15px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          <li className="rule-t pt-4">
            <strong className="block" style={{ color: 'var(--ink)' }}>Each point is a median, not an average</strong>
            Zimbabwean price distributions are skewed, and one unusual retailer would drag a mean.
          </li>
          <li className="rule-t pt-4">
            <strong className="block" style={{ color: 'var(--ink)' }}>Point size reflects nothing; the count does</strong>
            Hover or read the table: a month with one observation is not the same evidence as a
            month with forty.
          </li>
          <li className="rule-t pt-4">
            <strong className="block" style={{ color: 'var(--ink)' }}>Historical depth is uneven</strong>
            Our longest series are fuel and groceries. Most of the grocery history is from
            2019&ndash;2021 and sits entirely in the old currency.
          </li>
        </ul>
        <p className="mt-6 text-[13px]"><Link href="/methodology">Full methodology →</Link></p>
      </section>
    </div>
  )
}
