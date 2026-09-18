import Link from 'next/link'
import type { Metadata } from 'next'
import { BASE_CONFIDENCE, HALF_LIFE_DAYS } from '@/lib/quality'
import { loadPovertyLines } from '@/lib/calc/affordability'
import { REDENOMINATION } from '@/lib/currency'
import { fmtMoney, fmtDate } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, Badge, GapNotice } from '@/components/data/ui'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Methodology',
  description:
    'How Life in Zim scores confidence, handles currency bases, classifies affordability, and what it refuses to do.',
}

export default function Methodology() {
  const poverty = loadPovertyLines()

  return (
    <div className="wrap wrap-prose py-10 md:py-14">
      <header>
        <p className="unit-label mb-3">Methodology</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">How these numbers are made</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          Everything on this site is either something a source published, something a person
          reported, or something we calculated from those. This page explains which is which, and
          how much weight each deserves.
        </p>
      </header>

      <section className="mt-12">
        <SectionHead title="The five rules we do not break" />
        <ol className="m-0 list-none space-y-5 p-0">
          {[
            ['Every number carries its provenance', 'Source, collection method, date observed, currency, rate basis and confidence. A figure without a source is not a fact, and we do not display one.'],
            ['Arithmetic is deterministic and inspectable', 'Every computed figure expands into the exact inputs and steps that produced it. The same code runs behind the interface, the calculators and the assistant.'],
            ['Uncertainty is shown, not hidden', 'A gazetted fuel price and a single community rent report are held in the same system, and must never look alike on screen.'],
            ['Currency is explicit, always', 'No figure is converted without naming the rate basis used. If the rate we need is missing, the calculation fails visibly rather than quietly using a different one.'],
            ['We do not fabricate', 'Where we have no data, the interface says so and leaves the line out of the total. A gap shown is better than a number invented.'],
          ].map(([t, d], i) => (
            <li key={t} className="rule-t pt-4">
              <span className="unit-label">{String(i + 1).padStart(2, '0')}</span>
              <strong className="mt-1 block text-[17px]">{t}</strong>
              <span className="mt-1 block text-[15px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>{d}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-14">
        <SectionHead
          title="How confidence is scored"
          lede="Every observation gets a score between 0 and 1, computed the same way every time."
        />
        <pre className="overflow-x-auto rule-t rule-b py-4 text-[12.5px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
{`confidence = base(source kind)
           × freshness(age, how fast this category moves)
           × method(api | pdf | scrape | survey | community)
           × corroboration(independent sources agreeing)
           × penalty(validation flags)`}
        </pre>

        <p className="unit-label mt-8 mb-2">Starting point, by kind of source</p>
        <Ledger>
          {Object.entries(BASE_CONFIDENCE).map(([kind, v]) => (
            <LedgerRow
              key={kind}
              label={kind}
              sub={
                kind === 'official' ? 'National statistics office, gazetted tariffs and fees'
                : kind === 'retailer' ? "The seller's own published price"
                : kind === 'aggregator' ? 'Second-hand but curated and dated'
                : kind === 'community' ? 'A single unverified report from one person'
                : 'Our own labelled estimate, where nothing can be collected'
              }
              value={v.toFixed(2)}
            />
          ))}
        </Ledger>

        <p className="unit-label mt-8 mb-2">How fast confidence decays</p>
        <p className="mb-3 text-[14px]" style={{ color: 'var(--ink-soft)' }}>
          A tomato price and a passport fee age at very different rates, so they decay at different
          rates. Confidence halves over each of these intervals.
        </p>
        <Ledger>
          {Object.entries(HALF_LIFE_DAYS).map(([vol, days]) => (
            <LedgerRow
              key={vol}
              label={`${vol} volatility`}
              sub={
                vol === 'high' ? 'Fresh produce, informal exchange rates'
                : vol === 'medium' ? 'Groceries, fuel, mobile bundles'
                : vol === 'low' ? 'Electricity tariffs, internet packages'
                : 'Government fees, licence costs'
              }
              value={<span>{days}<span className="unit-label ml-1">days</span></span>}
            />
          ))}
        </Ledger>
      </section>

      <section className="mt-14">
        <SectionHead
          title="How affordability is judged"
          lede="Against ZIMSTAT's published poverty lines, not a threshold we invented."
        />
        {poverty ? (
          <>
            <Ledger>
              <LedgerRow
                label="Food Poverty Line"
                sub="What one person needs monthly for a daily minimum of 2,100 calories"
                meta={<Badge tone="official">ZIMSTAT {poverty.period}</Badge>}
                value={fmtMoney(poverty.fpl, poverty.currency, { decimals: 2 })}
              />
              <LedgerRow
                label="Total Consumption Poverty Line"
                sub="The food line plus non-food consumption for a person deemed extremely poor"
                meta={<Badge tone="official">ZIMSTAT {poverty.period}</Badge>}
                value={fmtMoney(poverty.tcpl, poverty.currency, { decimals: 2 })}
              />
            </Ledger>

            <p className="unit-label mt-8 mb-2">Classification</p>
            <Ledger>
              {[
                ['Below the Food Poverty Line', 'income under 0.69× the household line'],
                ['Below the Total Consumption Poverty Line', '0.69 to 1.0×'],
                ['Above the line, but constrained', '1.0 to 1.5×'],
                ['Moderate headroom', '1.5 to 2.5×'],
                ['Comfortable headroom', 'above 2.5×'],
              ].map(([l, s]) => <LedgerRow key={l} label={l} value={<span className="unit-label">{s}</span>} />)}
            </Ledger>
            <p className="mt-3 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
              The 0.69 threshold is not chosen — it is the published Food Poverty Line divided by
              the Total Consumption Poverty Line.
            </p>
          </>
        ) : (
          <GapNotice>No official poverty line is currently held.</GapNotice>
        )}
      </section>

      <section className="mt-14">
        <SectionHead
          title="Currency and the era break"
          lede="The single largest source of nonsense in Zimbabwean price data."
        />
        <p className="text-[15px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          The ZiG replaced the Zimbabwe dollar on {fmtDate(REDENOMINATION.date)} at{' '}
          {REDENOMINATION.zwlPerZig.toLocaleString()} ZWL per ZiG. Most of our historical price data
          sits before that date and is denominated in a currency that no longer exists. We store
          those observations as ZWL, never convert them forward into present-day figures, and draw
          charts that span the boundary with an explicit break rather than a continuous line.
        </p>
        <p className="mt-4 text-[15px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          For current costs we use only observations from the present era. That is why some
          categories show thousands of historical observations and no current price at once: the
          data is real, and it is also not usable for telling you what something costs today.
        </p>
      </section>

      <section className="mt-14">
        <SectionHead title="What we refuse to do" />
        <ul className="m-0 list-none space-y-3 p-0 text-[15px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          {[
            'Present an estimate as an observation.',
            'Convert a currency without naming the rate basis.',
            'Plot across the currency change without a visible break.',
            'Average away a genuinely bimodal price distribution.',
            'Let a language model produce a number.',
            'Collect from a source whose robots.txt disallows it.',
            'Silently correct a source that contradicts itself.',
            'Delete inconvenient data — flagged observations stay in the record.',
          ].map((r) => (
            <li key={r} className="rule-t pt-3">{r}</li>
          ))}
        </ul>
      </section>

      <p className="mt-12 text-[13px]">
        <Link href="/data/sources">Source catalogue →</Link>
        <Link href="/data/currency" className="ml-4">How currency is handled →</Link>
      </p>
    </div>
  )
}
