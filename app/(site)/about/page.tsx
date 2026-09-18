import Link from 'next/link'
import type { Metadata } from 'next'
import { dataCoverage } from '@/lib/db/queries'
import { SectionHead } from '@/components/data/ui'
import { fmtDate } from '@/lib/format'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'About',
  description: 'What Life in Zim is, who it is for, and the data ethics position behind it.',
}

export default function About() {
  const coverage = dataCoverage()

  return (
    <div className="wrap wrap-prose py-10 md:py-14">
      <header>
        <p className="unit-label mb-3">About</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">What this is</h1>
      </header>

      <div className="mt-8 space-y-5 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
        <p>
          Life in Zim is a cost-of-living intelligence platform for Zimbabwe. It exists to answer a
          question that sounds simple and is not: what does it actually cost to live here, and can
          a given income cover it?
        </p>
        <p>
          It is deliberately not a price-comparison site. Prices are the raw material, not the
          product. The product is what you get when you connect real prices to official statistics,
          household circumstances, income, location and time — and then make the arithmetic
          inspectable.
        </p>
      </div>

      <section className="mt-12">
        <SectionHead title="Why the currency thing matters so much" />
        <div className="space-y-5 text-[16px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          <p>
            On the day this was written, one US dollar was worth about 26.6 ZiG at the official
            rate and about 40 in cash — roughly a 50% gap. ZIMSTAT publishes three separate
            inflation rates for the same month because one would not describe the country.
          </p>
          <p>
            That means &ldquo;the price of bread&rdquo; is not a number in Zimbabwe. It is a number
            plus a currency plus a rate basis plus a place plus a date. Every platform that
            collapses that into a single column loses the most decision-relevant information a
            household has. So we do not collapse it.
          </p>
        </div>
      </section>

      <section className="mt-12">
        <SectionHead title="The data ethics position" />
        <div className="space-y-5 text-[16px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          <p>
            We read <code>robots.txt</code> before every collection run, not once at build time. If
            a source adds a restriction tomorrow, collection stops tomorrow without anyone changing
            code.
          </p>
          <p>
            The clearest consequence is rent. Rent is usually the largest line in a household
            budget, and the Zimbabwean property portals either disallow crawling their residential
            listings or block automated access outright. So we do not collect rent. That leaves a
            real hole in our data, and we would rather show the hole than fill it with something we
            took against a publisher&rsquo;s wishes.
          </p>
          <p>
            We also exclude sources we could take. Diaspora grocery services publish current,
            crawlable Zimbabwean prices — but those prices carry remittance and delivery margins,
            and presenting them as domestic retail prices would misrepresent what a household here
            actually pays.
          </p>
        </div>
        <p className="mt-5 text-[14px]">
          <Link href="/data/sources">Every source, including the ones we refuse →</Link>
        </p>
      </section>

      <section className="mt-12">
        <SectionHead title="Where it stands" />
        <p className="text-[16px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          {coverage.observations.toLocaleString()} price observations across{' '}
          {coverage.items.toLocaleString()} items, from {fmtDate(coverage.earliest)} to{' '}
          {fmtDate(coverage.latest)}, of which {coverage.currentObservations.toLocaleString()} are
          in the current currency era. Plus {coverage.officialStatistics} official statistics and{' '}
          {coverage.exchangeRates} exchange-rate observations across every published basis.
        </p>
        <p className="mt-4 text-[16px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          The honest summary: strong on electricity, fuel, fresh produce, statutory fees and
          official statistics. Weak on supermarket staples, rent and anything outside Harare. Those
          gaps are visible throughout the interface rather than papered over, and{' '}
          <Link href="/contribute">community contributions</Link> are the mechanism designed to
          close them.
        </p>
      </section>

      <section className="mt-12">
        <SectionHead title="Who it is for" />
        <ul className="m-0 list-none space-y-3 p-0 text-[16px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          {[
            ['Households deciding something', 'Whether a salary covers a city, what a car really adds, whether to move.'],
            ['People sending money home', 'What a remittance actually buys, at which rate.'],
            ['Employers and negotiators', 'What a wage means in practice, in a specific place, in a specific currency.'],
            ['Researchers and journalists', 'Sourced, dated figures with the methodology stated and the uncertainty declared.'],
          ].map(([t, d]) => (
            <li key={t} className="rule-t pt-3">
              <strong style={{ color: 'var(--ink)' }}>{t}.</strong> {d}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
