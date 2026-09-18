import Link from 'next/link'
import type { Metadata } from 'next'
import { categorySummaries, headlineInflation, dataCoverage } from '@/lib/db/queries'
import { relativeAge, truncate } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, Badge, GapNotice } from '@/components/data/ui'
import { FRESHNESS_COPY } from '@/lib/format'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Cost of living in Zimbabwe',
  description:
    'What Zimbabwean households spend, by category — food, housing, electricity, transport, communications, government fees — with coverage and confidence shown for each.',
}

export default function CostOfLiving() {
  const cats = categorySummaries()
  const coverage = dataCoverage()
  const inflation = headlineInflation()

  const essential = cats.filter((c) => c.isEssential && !c.id.includes('-'))
  const discretionary = cats.filter((c) => !c.isEssential && !c.id.includes('-'))

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[62ch]">
        <p className="unit-label mb-3">Understand</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">The cost of living, by category</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          Household spending divided into the areas a budget actually has. Each category shows how
          much current data we hold and how recent it is, because a category with two observations
          and one with four hundred should not look the same.
        </p>
      </header>

      <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-[14px]" style={{ color: 'var(--ink-soft)' }}>
        {inflation.map((i) => (
          <span key={i.series}>
            <span className="unit-label">{i.label}</span>{' '}
            <span className="num font-semibold">{i.yoy != null ? `${i.yoy.toFixed(1)}%` : '—'}</span>{' '}
            <span className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>y/y</span>
          </span>
        ))}
        <span className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>
          ZIMSTAT {inflation[0]?.period}
        </span>
      </div>

      <section className="mt-12">
        <SectionHead
          title="Essentials"
          lede="Costs a household cannot easily avoid. These drive the affordability verdict in the household builder."
        />
        <Ledger>
          {essential.map((c) => <CatRow key={c.id} c={c} />)}
        </Ledger>
      </section>

      <section className="mt-12">
        <SectionHead
          title="Discretionary and other"
          lede="Costs that vary with choice rather than necessity, plus statutory fees that fall due periodically."
        />
        <Ledger>
          {discretionary.map((c) => <CatRow key={c.id} c={c} />)}
        </Ledger>
      </section>

      <GapNotice>
        <strong>Reading these numbers.</strong> “Current” counts only observations from the present
        currency era — after the ZiG replaced the ZWL in April 2024. We hold{' '}
        {(coverage.observations - coverage.currentObservations).toLocaleString()} older observations
        as well; they are real and useful for trends, but a 2021 ZWL price cannot be converted
        forward into what something costs today, so they are never mixed into current figures.
      </GapNotice>
    </div>
  )
}

function CatRow({ c }: { c: ReturnType<typeof categorySummaries>[number] }) {
  const fresh = c.freshness ? FRESHNESS_COPY[c.freshness] : null
  const hasData = c.currentCount > 0

  return (
    <LedgerRow
      label={
        hasData ? (
          <Link href={`/cost-of-living/${c.slug}`} className="no-underline hover:underline">{c.name}</Link>
        ) : (
          <span style={{ color: 'var(--ink-mute)' }}>{c.name}</span>
        )
      }
      sub={truncate(c.description, 120)}
      meta={
        <span className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--ink-mute)' }}>
          {hasData ? (
            <>
              <span>latest {relativeAge(c.latestObserved)}</span>
              {fresh && fresh.tone !== 'good' && <Badge tone={fresh.tone === 'alert' ? 'alert' : 'estimate'}>{fresh.label}</Badge>}
              {c.totalCount > c.currentCount && <span>{(c.totalCount - c.currentCount).toLocaleString()} historical</span>}
            </>
          ) : (
            <span style={{ color: 'var(--warn)' }}>
              {c.totalCount > 0
                ? `${c.totalCount.toLocaleString()} historical observations only — no current prices held`
                : 'No data held yet'}
            </span>
          )}
        </span>
      }
      value={hasData ? <span>{c.currentCount.toLocaleString()}<span className="unit-label ml-1">current</span></span> : <span className="unit-label">no data</span>}
      muted={!hasData}
    />
  )
}
