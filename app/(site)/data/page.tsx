import Link from 'next/link'
import type { Metadata } from 'next'
import { headlineInflation, provincialInflation, latestStats, dataCoverage } from '@/lib/db/queries'
import { loadPovertyLines } from '@/lib/calc/affordability'
import { fmtMoney, fmtPct, fmtDate } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, Badge, GapNotice, StatRow } from '@/components/data/ui'
import { BarChart } from '@/components/charts/primitives'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Official statistics',
  description:
    "Zimbabwe's official inflation, provincial price indices and poverty lines, explained in plain language and kept distinct from our own observations.",
}

export default function DataPage() {
  const inflation = headlineInflation()
  const zwgProv = provincialInflation('ZWG')
  const usdProv = provincialInflation('USD')
  const poverty = loadPovertyLines()
  const ppi = latestStats(['ppi_zwg_nonagric', 'ppi_zwg_agric'])
  const coverage = dataCoverage()

  const doc = latestStats(['cpi_zwg'])[0]

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[64ch]">
        <p className="unit-label mb-3">Official statistics</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">What the state measures, and what it means</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          These figures come from ZIMSTAT, Zimbabwe&rsquo;s national statistics agency. They are
          authoritative in a way our own price observations are not, and we keep the two apart
          throughout the site so one can never be mistaken for the other.
        </p>
      </header>

      <section className="mt-12">
        <SectionHead
          title="Three inflation rates, one country"
          lede={
            <>
              Most countries publish one consumer price index. Zimbabwe publishes three, because
              households transact in more than one currency and a single number would describe
              none of them accurately.
            </>
          }
        />

        <div className="grid gap-x-10 md:grid-cols-3">
          {inflation.map((s) => (
            <StatRow
              key={s.series}
              label={`${s.label} CPI`}
              figure={s.yoy != null ? `${s.yoy.toFixed(1)}%` : '—'}
              unit="year on year"
              delta={s.mom != null ? `${fmtPct(s.mom)} m/m` : undefined}
              deltaTone={s.mom != null ? (s.mom > 0 ? 'up' : s.mom < 0 ? 'down' : 'flat') : undefined}
            />
          ))}
        </div>

        <div className="mt-8 grid gap-6 text-[14px] leading-relaxed md:grid-cols-3" style={{ color: 'var(--ink-soft)' }}>
          <p>
            <strong className="block" style={{ color: 'var(--ink)' }}>The ZiG index</strong>
            Tracks prices as paid in Zimbabwe Gold. It is the rate that matters if your salary is
            paid in ZiG.
          </p>
          <p>
            <strong className="block" style={{ color: 'var(--ink)' }}>The US dollar index</strong>
            Tracks prices as paid in US dollars. Much of Zimbabwean retail is priced in USD, so for
            many households this is the more meaningful figure.
          </p>
          <p>
            <strong className="block" style={{ color: 'var(--ink)' }}>The weighted index</strong>
            Combines the two according to how much of the economy transacts in each. It is the
            closest thing to a single national inflation rate.
          </p>
        </div>
      </section>

      {poverty && (
        <section className="mt-14">
          <SectionHead
            eyebrow="Poverty lines"
            title="The official threshold for getting by"
            lede="ZIMSTAT publishes two lines per person per month. We use these rather than inventing our own threshold, so affordability verdicts rest on government methodology."
          />
          <div className="grid gap-x-10 md:grid-cols-2">
            <StatRow
              label="Food Poverty Line"
              figure={fmtMoney(poverty.fpl, poverty.currency, { decimals: 2 })}
              unit="per person, per month"
              note={
                <p className="max-w-[46ch] text-[13px]" style={{ color: 'var(--ink-soft)' }}>
                  What one person needs to afford a daily minimum intake of 2,100 calories. Below
                  this line, a household cannot meet its basic energy needs.
                </p>
              }
            />
            <StatRow
              label="Total Consumption Poverty Line"
              figure={fmtMoney(poverty.tcpl, poverty.currency, { decimals: 2 })}
              unit="per person, per month"
              note={
                <p className="max-w-[46ch] text-[13px]" style={{ color: 'var(--ink-soft)' }}>
                  The food line plus the non-food consumption of a person deemed extremely poor —
                  housing, transport, clothing and the rest.
                </p>
              }
            />
          </div>

          <GapNotice>
            <strong>Read these carefully.</strong> The poverty lines are published in ZiG. Converted
            at the official rate they look very low in US dollar terms — and converting them at the
            cash rate makes them lower still. That is not an error in the statistic; it is the same
            currency gap that runs through everything else on this site.{' '}
            <Link href="/data/currency">Why the rate you use changes the answer →</Link>
          </GapNotice>
        </section>
      )}

      <section className="mt-14">
        <SectionHead
          eyebrow="Geography"
          title="Inflation by province, in both currencies"
          lede="The same month, the same country, two different experiences depending on what you are paid in."
        />
        <div className="grid gap-10 md:grid-cols-2">
          <div>
            <p className="unit-label mb-3">ZiG · year on year</p>
            <BarChart
              title="Year-on-year ZiG inflation by province"
              data={zwgProv.map((p) => ({ label: p.name, value: p.yoy, tone: 'accent' as const }))}
              valueFormat={(v) => `${v.toFixed(1)}%`}
              height={270}
              width={520}
            />
          </div>
          <div>
            <p className="unit-label mb-3">US dollar · year on year</p>
            <BarChart
              title="Year-on-year USD inflation by province"
              data={usdProv.map((p) => ({ label: p.name, value: p.yoy, tone: 'official' as const }))}
              valueFormat={(v) => `${v.toFixed(1)}%`}
              height={270}
              width={520}
            />
          </div>
        </div>

        {zwgProv.length > 0 && usdProv.length > 0 && (
          <p className="mt-6 max-w-[62ch] text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
            The widest divergence is in{' '}
            <strong>
              {zwgProv.reduce((a, b) => {
                const au = usdProv.find((u) => u.locationId === a.locationId)?.yoy ?? 0
                const bu = usdProv.find((u) => u.locationId === b.locationId)?.yoy ?? 0
                return Math.abs(a.yoy - au) > Math.abs(b.yoy - bu) ? a : b
              }).name}
            </strong>
            , where ZiG and US dollar inflation differ by several percentage points in the same
            month. Averaging them into one national figure would conceal exactly the thing a
            household needs to know.
          </p>
        )}
      </section>

      {ppi.length > 0 && (
        <section className="mt-14">
          <SectionHead
            eyebrow="Upstream"
            title="Producer prices"
            lede="What producers are charging before goods reach a shop. Movements here tend to reach consumer prices later, which makes this a leading indicator."
          />
          <Ledger>
            {ppi.map((p) => (
              <LedgerRow
                key={`${p.series}-${p.measure}`}
                label={p.series.replace('ppi_zwg_', '').replace('nonagric', 'Non-agriculture').replace('agric', 'Agriculture')}
                sub={`${p.measure === 'index' ? 'Index' : p.measure} · ${p.period}`}
                value={<span>{p.value.toFixed(2)}</span>}
              />
            ))}
          </Ledger>
        </section>
      )}

      <section className="mt-14">
        <SectionHead title="Provenance" />
        <Ledger>
          <LedgerRow
            label="ZIMSTAT price statistics release"
            sub={doc?.documentUrl ? <a href={doc.documentUrl} target="_blank" rel="noopener">{doc.documentUrl.split('/').pop()}</a> : undefined}
            meta={<Badge tone="official">Official</Badge>}
            value={<span>{coverage.officialStatistics}<span className="unit-label ml-1">figures</span></span>}
          />
          <LedgerRow
            label="Our own price observations"
            sub="Collected from published sources and community contributions — not official statistics"
            value={<span>{coverage.observations.toLocaleString()}</span>}
          />
        </Ledger>
        <p className="mt-4 text-[13px]">
          <Link href="/data/sources">Full source catalogue →</Link>{' '}
          <Link href="/methodology" className="ml-3">How we score confidence →</Link>
        </p>
      </section>
    </div>
  )
}
