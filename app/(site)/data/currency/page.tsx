import Link from 'next/link'
import type { Metadata } from 'next'
import { latestRates, rateSpread } from '@/lib/db/queries'
import { BASIS_LABELS, BASIS_DESCRIPTIONS, REDENOMINATION, type RateBasis } from '@/lib/currency'
import { fmtDate, fmtMoney } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, GapNotice, Badge, StatRow } from '@/components/data/ui'
import { loadPovertyLines } from '@/lib/calc/affordability'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Exchange rates and what they do to your money',
  description:
    'Zimbabwe has several simultaneous USD/ZiG rates — official, interbank, informal, cash and retailer. Which one applies to you changes what your life costs.',
}

const ORDER: RateBasis[] = ['official', 'interbank_max', 'informal_low', 'informal_high', 'cash']

export default function CurrencyPage() {
  const rates = latestRates()
  const spread = rateSpread()
  const poverty = loadPovertyLines()

  const headline = ORDER.map((b) => rates.find((r) => r.basis === b && !r.retailerId)).filter(Boolean)
  const retailers = rates.filter((r) => r.retailerId)
  const official = rates.find((r) => r.basis === 'official' && !r.retailerId)

  // A concrete illustration: one salary, five rates.
  const salaryZig = 10_000

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[64ch]">
        <p className="unit-label mb-3">Currency</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">
          There is no single exchange rate in Zimbabwe
        </h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          On any given day several rates are in force at once. They are all real, all published,
          and all used by somebody. Which one applies to you depends on how you are paid and where
          you spend — and the difference between them is not small.
        </p>
      </header>

      {spread && (
        <section className="mt-10">
          <div className="rule-t rule-b py-6">
            <p className="unit-label mb-4">One US dollar on {fmtDate(spread.observedAt)}</p>
            <div className="flex flex-wrap items-end gap-x-10 gap-y-5">
              <div>
                <p className="figure text-[clamp(2rem,6vw,3rem)] leading-none">{spread.official.toFixed(2)}</p>
                <p className="unit-label mt-1">official</p>
              </div>
              <div>
                <p className="figure text-[clamp(2rem,6vw,3rem)] leading-none" style={{ color: 'var(--accent)' }}>
                  {spread.cash.toFixed(2)}
                </p>
                <p className="unit-label mt-1">cash</p>
              </div>
              <div className="pb-2">
                <p className="num text-[1.3rem] font-semibold" style={{ color: 'var(--accent)' }}>
                  {spread.spreadPct.toFixed(1)}%
                </p>
                <p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>spread</p>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="mt-12">
        <SectionHead title="The rates in force" lede="Each of these was published for the same day." />
        <Ledger>
          {headline.map((r) => (
            <LedgerRow
              key={r!.basis}
              label={BASIS_LABELS[r!.basis as RateBasis] ?? r!.basis}
              sub={BASIS_DESCRIPTIONS[r!.basis as RateBasis]}
              meta={
                r!.flags.length > 0 ? (
                  <span className="text-[11px]" style={{ color: 'var(--warn)' }}>
                    {r!.flags[0].message}
                  </span>
                ) : undefined
              }
              value={<span>{r!.rate.toFixed(4)}</span>}
            />
          ))}
        </Ledger>

        {retailers.length > 0 && (
          <>
            <p className="unit-label mt-10 mb-1">Retailer till rates</p>
            <p className="mb-3 max-w-[58ch] text-[14px]" style={{ color: 'var(--ink-soft)' }}>
              Shops set their own rate for converting a USD price into ZiG at the till. A shop
              using a higher rate is effectively charging a ZiG-paying customer more for the same
              goods.
            </p>
            <Ledger>
              {retailers
                .sort((a, b) => b.rate - a.rate)
                .map((r) => (
                  <LedgerRow
                    key={`${r.retailerId}`}
                    label={r.retailerName ?? r.retailerId!}
                    sub={
                      official
                        ? `${(((r.rate / official.rate) - 1) * 100).toFixed(1)}% above the official rate`
                        : undefined
                    }
                    value={<span>{r.rate.toFixed(2)}</span>}
                  />
                ))}
            </Ledger>
          </>
        )}
      </section>

      {headline.length > 1 && (
        <section className="mt-14">
          <SectionHead
            eyebrow="What it means"
            title={`The same ${fmtMoney(salaryZig, 'ZWG', { decimals: 0 })} salary, five ways`}
            lede="Converted at each rate in force today. This is the same money, the same month — only the basis differs."
          />
          <Ledger>
            {headline.map((r) => (
              <LedgerRow
                key={`sal-${r!.basis}`}
                label={BASIS_LABELS[r!.basis as RateBasis] ?? r!.basis}
                sub={`at ${r!.rate.toFixed(4)} ZiG per USD`}
                value={<span>{fmtMoney(salaryZig / r!.rate, 'USD', { decimals: 2 })}</span>}
                emphasis={r!.basis === 'official'}
              />
            ))}
          </Ledger>
          <p className="mt-4 max-w-[62ch] text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
            The gap between the best and worst of these is the single most consequential number in
            Zimbabwean household finance, and it does not appear on any price tag.
          </p>
        </section>
      )}

      {poverty && official && (
        <section className="mt-14">
          <SectionHead eyebrow="Applied" title="Even the poverty line moves" />
          <div className="grid gap-x-10 md:grid-cols-3">
            {headline.slice(0, 3).map((r) => (
              <StatRow
                key={`pov-${r!.basis}`}
                label={BASIS_LABELS[r!.basis as RateBasis]}
                figure={fmtMoney(poverty.tcpl / r!.rate, 'USD', { decimals: 2 })}
                unit="TCPL per person"
              />
            ))}
          </div>
          <p className="mt-4 max-w-[62ch] text-[14px]" style={{ color: 'var(--ink-soft)' }}>
            ZIMSTAT&rsquo;s total consumption poverty line is{' '}
            {fmtMoney(poverty.tcpl, poverty.currency, { decimals: 2 })} per person per month. What
            that is worth in US dollars depends entirely on which rate you apply.
          </p>
        </section>
      )}

      <section className="mt-14 max-w-[64ch]">
        <SectionHead eyebrow="How we handle this" title="Our rules for currency" />
        <ul className="m-0 list-none space-y-4 p-0 text-[15px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          <Rule title="Every conversion names its basis">
            No figure on this site is converted without recording which rate was used. There is no
            hidden default.
          </Rule>
          <Rule title="We use the rate in force on the day of the price">
            A price observed in June is converted at June&rsquo;s rate, never today&rsquo;s.
          </Rule>
          <Rule title="If the rate is missing, we refuse rather than substitute">
            When no rate exists for the basis you chose on the date needed, the calculation fails
            visibly instead of quietly using a different rate.
          </Rule>
          <Rule title="We do not cross the currency change silently">
            The ZiG replaced the ZWL on {fmtDate(REDENOMINATION.date)} at{' '}
            {REDENOMINATION.zwlPerZig.toLocaleString()} ZWL per ZiG. Charts spanning that date show
            a break rather than a continuous line, because the two sides are not comparable.
          </Rule>
          <Rule title="We record what a source published, even when it is wrong">
            One of our sources currently lists its &ldquo;lowest&rdquo; informal rate above its
            &ldquo;highest&rdquo;. We flag that and show it as published rather than quietly
            correcting someone else&rsquo;s data.
          </Rule>
        </ul>
      </section>

      <GapNotice tone="info">
        The Reserve Bank of Zimbabwe&rsquo;s website is protected against automated access, so we
        cannot read the official rate from source. We take it from a published aggregator and
        cross-check it against an independent international feed; the two agreed to within 0.02 ZiG
        at last collection. Informal and cash rates are not published by any official body and come
        from market reporting.
      </GapNotice>

      <p className="mt-6 text-[13px]"><Link href="/data/sources">Source catalogue →</Link></p>
    </div>
  )
}

function Rule({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="rule-t pt-4">
      <strong className="block" style={{ color: 'var(--ink)' }}>{title}</strong>
      <span className="text-[14px]">{children}</span>
    </li>
  )
}
