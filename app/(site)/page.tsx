import Link from 'next/link'
import { headlineInflation, latestRates, rateSpread, categorySummaries, dataCoverage, provincialInflation } from '@/lib/db/queries'
import { loadPovertyLines } from '@/lib/calc/affordability'
import { computeElectricity } from '@/lib/calc/electricity'
import { getPrice } from '@/lib/calc/prices'
import { fmtDate, fmtMoney, fmtPct, relativeAge, truncate } from '@/lib/format'
import { BASIS_LABELS, type RateBasis } from '@/lib/currency'
import { SectionHead, StatRow, GapNotice, Ledger, LedgerRow, Badge } from '@/components/data/ui'
import { BarChart } from '@/components/charts/primitives'

export const dynamic = 'force-dynamic'

export default function Home() {
  const spread = rateSpread()
  const rates = latestRates()
  const inflation = headlineInflation()
  const poverty = loadPovertyLines()
  const coverage = dataCoverage()
  const cats = categorySummaries().filter((c) => c.currentCount > 0)
  const provinces = provincialInflation('ZWG')

  const petrol = getPrice('petrol', { currency: 'USD', currentEraOnly: true })
  const electricity = computeElectricity(150)

  return (
    <>
      {/* ---------------------------------------------------------------- */}
      {/* Hero: the currency thesis, stated first, because it reframes      */}
      {/* every other number on the site.                                   */}
      {/* ---------------------------------------------------------------- */}
      <section className="wrap pt-10 pb-4 md:pt-16">
        <div className="grid gap-10 md:grid-cols-[1.15fr_1fr] md:gap-16">
          <div>
            <p className="unit-label mb-4">Zimbabwe cost-of-living intelligence</p>
            <h1 className="text-[clamp(2rem,6vw,3.5rem)]">
              What does it actually cost to live in Zimbabwe?
            </h1>
            <p className="mt-5 max-w-[56ch] text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
              There is no single answer — and that is the most important thing to understand
              about money here. The same bread, the same rent, the same tank of fuel costs
              different amounts depending on which currency you earn and where you spend it.
            </p>

            {spread && (
              <div className="mt-8">
                <div className="rule-t rule-b py-5">
                  <p className="unit-label mb-3">One US dollar, on {fmtDate(spread.observedAt)}</p>
                  <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
                    <div>
                      <p className="figure text-[clamp(1.8rem,5vw,2.75rem)] leading-none">
                        {spread.official.toFixed(2)}
                      </p>
                      <p className="unit-label mt-1">ZiG · official rate</p>
                    </div>
                    <div aria-hidden="true" className="pb-3 text-[1.4rem]" style={{ color: 'var(--ink-mute)' }}>→</div>
                    <div>
                      <p className="figure text-[clamp(1.8rem,5vw,2.75rem)] leading-none" style={{ color: 'var(--accent)' }}>
                        {spread.cash.toFixed(2)}
                      </p>
                      <p className="unit-label mt-1">ZiG · cash rate</p>
                    </div>
                    <div className="pb-1">
                      <p className="num text-[1.1rem] font-semibold" style={{ color: 'var(--accent)' }}>
                        {spread.spreadPct.toFixed(0)}% apart
                      </p>
                      <p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>
                        for the same dollar, the same day
                      </p>
                    </div>
                  </div>
                </div>

                <p className="mt-4 max-w-[58ch] text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                  A salary paid in ZiG and a wage paid in US dollars buy very different lives.
                  Every figure on this site names the rate it used, and you can change it.
                </p>
              </div>
            )}

            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/build" className="no-underline">
                <span className="inline-block px-5 py-2.5 text-[15px] font-semibold"
                      style={{ background: 'var(--ink)', color: 'var(--ground)' }}>
                  Build your household picture
                </span>
              </Link>
              <Link href="/cost-of-living" className="no-underline">
                <span className="inline-block px-5 py-2.5 text-[15px] font-semibold"
                      style={{ border: '1px solid var(--rule-strong)' }}>
                  See what things cost
                </span>
              </Link>
            </div>
            <p className="mt-3 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
              No account needed. Nothing is gated.
            </p>
          </div>

          {/* Rate ladder — the whole spread, not a single headline number. */}
          <aside>
            <h2 className="unit-label mb-1">Where the rate lands</h2>
            <p className="mb-3 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
              Every rate below was published for the same day. Which one applies to you depends
              on how you are paid and where you shop.
            </p>
            <Ledger>
              {rates
                .filter((r) => !r.retailerId)
                .sort((a, b) => a.rate - b.rate)
                .map((r) => (
                  <LedgerRow
                    key={`${r.basis}-${r.sourceId}`}
                    label={BASIS_LABELS[r.basis as RateBasis] ?? r.basis}
                    sub={r.flags.some((f) => f.severity === 'severe') ? (
                      <span style={{ color: 'var(--warn)' }}>
                        Published under this label by the source, whose high and low
                        informal labels are inverted. Shown as published, not corrected.
                      </span>
                    ) : undefined}
                    value={<span>{r.rate.toFixed(4)}</span>}
                  />
                ))}
              {rates.filter((r) => r.retailerId).length > 0 && (
                <LedgerRow
                  label={<span style={{ color: 'var(--ink-mute)' }}>Retailer till rates</span>}
                  sub={rates.filter((r) => r.retailerId).map((r) => `${r.retailerName}: ${r.rate.toFixed(2)}`).join(' · ')}
                  value=""
                  muted
                />
              )}
            </Ledger>
            <p className="mt-3 text-[12px]" style={{ color: 'var(--ink-mute)' }}>
              The Reserve Bank's own site is not reachable by automated collection, so the
              official rate is taken from a published aggregator and cross-checked against an
              independent feed. <Link href="/data/currency">How we handle rates →</Link>
            </p>
          </aside>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Three inflation numbers, because the state publishes three.        */}
      {/* ---------------------------------------------------------------- */}
      <section className="wrap mt-16">
        <SectionHead
          eyebrow="Official statistics"
          title="Zimbabwe measures its own inflation three ways"
          lede={
            <>
              ZIMSTAT publishes a ZiG index, a US dollar index and a weighted index — because one
              number would not describe the country. Here is the most recent release.
            </>
          }
        />
        <div className="grid gap-x-10 md:grid-cols-3">
          {inflation.map((s) => (
            <StatRow
              key={s.series}
              label={`${s.label} · year on year`}
              figure={s.yoy != null ? `${s.yoy.toFixed(1)}%` : '—'}
              delta={s.mom != null ? `${fmtPct(s.mom)} month on month` : undefined}
              deltaTone={s.mom != null ? (s.mom > 0 ? 'up' : s.mom < 0 ? 'down' : 'flat') : undefined}
              note={
                <p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>
                  ZIMSTAT · {s.period} <Badge tone="official">Official</Badge>
                </p>
              }
            />
          ))}
        </div>

        {provinces.length > 0 && (
          <div className="mt-10 grid gap-8 md:grid-cols-[1fr_minmax(0,22rem)]">
            <div>
              <h3 className="mb-1 text-[1.05rem]">Inflation is not the same everywhere</h3>
              <p className="mb-4 max-w-[52ch] text-[14px]" style={{ color: 'var(--ink-soft)' }}>
                Year-on-year ZiG inflation by province, from the same release. The spread between
                provinces is wider than the national figure suggests.
              </p>
              <BarChart
                title="Year-on-year ZiG inflation by province"
                data={provinces.map((p) => ({ label: p.name, value: p.yoy, tone: 'official' as const }))}
                valueFormat={(v) => `${v.toFixed(1)}%`}
                height={260}
              />
            </div>
            <div className="md:pt-14">
              <GapNotice tone="info">
                <strong>Why this matters.</strong> A household in {provinces[0]?.name} faced{' '}
                {provinces[0]?.yoy.toFixed(1)}% ZiG inflation while one in{' '}
                {provinces[provinces.length - 1]?.name} faced{' '}
                {provinces[provinces.length - 1]?.yoy.toFixed(1)}%. National averages hide that.
              </GapNotice>
              <Link href="/data" className="text-[14px]">All official statistics →</Link>
            </div>
          </div>
        )}
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Concrete anchors                                                   */}
      {/* ---------------------------------------------------------------- */}
      <section className="wrap mt-16">
        <SectionHead eyebrow="Right now" title="A few things, priced" />
        <div className="grid gap-x-10 md:grid-cols-3">
          {petrol && petrol.n > 0 && (
            <StatRow
              label="Petrol"
              figure={fmtMoney(petrol.median, petrol.currency, { decimals: 2 })}
              unit="per litre"
              note={
                <p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>
                  ZERA ceiling price · {relativeAge(petrol.observedAt)}
                </p>
              }
            />
          )}
          {electricity.confidence > 0 && (
            <StatRow
              label="Electricity, 150 units"
              figure={fmtMoney(electricity.value, electricity.currency, { decimals: 2 })}
              unit="per month"
              note={
                <p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>
                  ZETDC stepped tariff incl. levy · {relativeAge(electricity.asOf)}
                </p>
              }
            />
          )}
          {poverty && (
            <StatRow
              label="Official poverty line"
              figure={fmtMoney(poverty.tcpl, poverty.currency, { decimals: 0 })}
              unit="per person, per month"
              note={
                <p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>
                  ZIMSTAT total consumption poverty line · {poverty.period} <Badge tone="official">Official</Badge>
                </p>
              }
            />
          )}
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Coverage, stated plainly rather than implied                       */}
      {/* ---------------------------------------------------------------- */}
      <section className="wrap mt-16">
        <SectionHead
          eyebrow="What we hold"
          title="Where our data is strong, and where it is not"
          lede="A cost-of-living platform that claims equal certainty about a gazetted tariff and a guessed rent is not telling you the truth. So here is the coverage, plainly."
        />

        <div className="grid gap-10 md:grid-cols-[1fr_minmax(0,24rem)]">
          <Ledger>
            {cats.slice(0, 10).map((c) => (
              <LedgerRow
                key={c.id}
                label={<Link href={`/cost-of-living/${c.slug}`} className="no-underline hover:underline">{c.name}</Link>}
                sub={truncate(c.description, 96)}
                value={
                  <span>
                    {c.currentCount.toLocaleString()}
                    <span className="unit-label ml-1">current</span>
                  </span>
                }
                meta={
                  c.latestObserved ? (
                    <span className="text-[11px]" style={{ color: 'var(--ink-mute)' }}>
                      latest {relativeAge(c.latestObserved)}
                      {c.totalCount > c.currentCount && ` · ${(c.totalCount - c.currentCount).toLocaleString()} historical`}
                    </span>
                  ) : undefined
                }
              />
            ))}
          </Ledger>

          <aside>
            <StatRow
              label="Price observations held"
              figure={coverage.observations.toLocaleString()}
              note={
                <p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>
                  {coverage.currentObservations.toLocaleString()} in the current currency era ·{' '}
                  {coverage.items.toLocaleString()} distinct items · from {fmtDate(coverage.earliest)}
                </p>
              }
            />

            <GapNotice>
              <strong>Two honest gaps.</strong> We hold no current supermarket staple prices —
              thousands of historical ones, but all from before the 2024 currency change, which
              cannot be carried forward. And rent cannot be collected at all: the property portals
              either block automated access or disallow it in their robots file.{' '}
              <Link href="/contribute">Contributing what you pay</Link> is what closes both.
            </GapNotice>

            <p className="text-[13px]">
              <Link href="/data/sources">Full source catalogue →</Link>
            </p>
          </aside>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="wrap mt-16 mb-8">
        <div className="rule-t rule-b grid gap-8 py-10 md:grid-cols-3">
          <Entry href="/build" title="Build your picture"
                 body="Enter your household, income and circumstances. Get a monthly cost where every line shows where the number came from." />
          <Entry href="/simulate" title="Simulate a change"
                 body="Rent up fifty dollars. Fuel up twenty cents. A child starting school. See which lines move and by how much." />
          <Entry href="/ask" title="Ask a question"
                 body="An assistant that can only answer from this data, using the same calculators the site uses. It will tell you when it does not know." />
        </div>
      </section>
    </>
  )
}

function Entry({ href, title, body }: { href: string; title: string; body: string }) {
  return (
    <Link href={href} className="group no-underline">
      <h3 className="text-[1.15rem] group-hover:underline">{title}</h3>
      <p className="mt-2 text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>{body}</p>
    </Link>
  )
}
