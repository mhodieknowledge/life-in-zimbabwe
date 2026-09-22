import type { Metadata } from 'next'
import { latestRates, rateSpread } from '@/lib/db/queries'
import { BASIS_LABELS, BASIS_DESCRIPTIONS, type RateBasis } from '@/lib/currency'
import { loadPovertyLines } from '@/lib/calc/affordability'
import { fmtMoney, relativeAge } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Disclosure, Icon, FilterChip } from '@/components/ui'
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

/**
 * Which rate the platform itself converts with.
 *
 * Every ZiG figure elsewhere on this site is expressed in US dollars at
 * the official rate, and the page that lists five rates said nothing
 * about that — so a reader comparing our figures against what they
 * actually pay in a shop had no way to know they were reading different
 * money. It is stated here, named, and the page will recompute itself
 * in any other basis so the difference is a number rather than a
 * caveat.
 */
const SITE_BASIS: RateBasis = 'official'

/** Where you would actually be transacting at each rate. */
const BASIS_WHERE: Record<string, string> = {
  official: 'A bank transfer, a formal salary, a government fee.',
  interbank_max: 'A supermarket till, a formal invoice.',
  informal_low: 'A vendor who takes ZiG and is not desperate for dollars.',
  informal_high: 'A vendor who is.',
  cash: 'Buying physical US notes on the street.',
}

type SP = Record<string, string | string[] | undefined>

export default async function CurrencyPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const raw = Array.isArray(sp.basis) ? sp.basis[0] : sp.basis

  const rates = await latestRates()
  const spread = await rateSpread()
  const poverty = await loadPovertyLines()

  const headline = ORDER.map((b) => rates.find((r) => r.basis === b && !r.retailerId)).filter(Boolean)
  const retailers = rates.filter((r) => r.retailerId).sort((a, b) => b.rate - a.rate)
  const salary = 10_000

  /* The reader's choice, or ours. A basis we hold no rate for is not a
     choice, so it falls back rather than rendering an empty page. */
  const available = headline.map((r) => r!.basis as RateBasis)
  const chosen: RateBasis =
    raw && available.includes(raw as RateBasis) ? (raw as RateBasis) : SITE_BASIS
  const chosenRate = headline.find((r) => r!.basis === chosen)
  const siteRate = headline.find((r) => r!.basis === SITE_BASIS)

  /* Rates the source contradicts itself about. */
  const flagged = headline
    .filter((r) => (r!.flags?.length ?? 0) > 0)
    .map((r) => r!)

  /* What choosing this basis instead of ours actually does to a figure. */
  const vsSite =
    chosenRate && siteRate && siteRate.rate > 0
      ? (chosenRate.rate / siteRate.rate - 1) * 100
      : null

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

      {/* A rate the source itself contradicts ------------------------
          The collector notices when the "lowest informal rate" comes
          through above the "highest", records both as published and
          attaches a severe flag rather than silently reordering them —
          which is right. What was wrong was where the flag went: into a
          disclosure at the bottom, under a heading about methodology,
          while the two rates it concerns were rendered in the same
          typeface as the four that are fine. A reader working out what
          their salary is worth has to be told before they read it. */}
      {flagged.length > 0 && (
        <section style={{ marginTop: 20 }}>
          <Card
            variant="outlined"
            padding={16}
            style={{ borderColor: 'var(--caution)', background: 'var(--caution-bg)' }}
          >
            <div style={{ display: 'flex', gap: 10 }}>
              <Icon name="warning" size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <p className="t-sm" style={{ fontWeight: 650 }}>
                  {flagged.map((r) => BASIS_LABELS[r.basis as RateBasis] ?? r.basis).join(' and ')}{' '}
                  {flagged.length === 1 ? 'is' : 'are'} published inconsistently at source
                </p>
                <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>
                  {flagged[0].flags[0]?.message ??
                    'The source labels these in a way its own figures contradict.'}{' '}
                  We record what was published rather than quietly reordering it, so read{' '}
                  {flagged.length === 1 ? 'this one' : 'these two'} as the informal band —
                  roughly {Math.min(...flagged.map((r) => r.rate)).toFixed(0)} to{' '}
                  {Math.max(...flagged.map((r) => r.rate)).toFixed(0)} — rather than as a low and a
                  high.
                </p>
              </div>
            </div>
          </Card>
        </section>
      )}

      {/* Which rate, and what that choice costs --------------------- */}
      <section style={{ marginTop: 22 }}>
        <Card variant="filled" padding={18}>
          <p className="t-sm" style={{ fontWeight: 650 }}>
            {/* Lowercasing the label mid-sentence turned "Official (RBZ)"
                into "official (rbz)". An acronym is not a word. */}
            Every ZiG figure on this site is converted at the {BASIS_LABELS[SITE_BASIS]} rate.
          </p>
          <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>
            There is no single exchange rate in Zimbabwe, so a price in US dollars is only as
            meaningful as the rate behind it. Pick another below and this page recomputes in it —
            the gap between them is what a household actually lives with.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
            {headline.map((r) => (
              <FilterChip
                key={r!.basis}
                href={r!.basis === SITE_BASIS ? '/data/currency' : `/data/currency?basis=${r!.basis}`}
                selected={r!.basis === chosen}
              >
                {BASIS_LABELS[r!.basis as RateBasis] ?? r!.basis}
              </FilterChip>
            ))}
          </div>

          {chosenRate && (
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <Icon name="info" size={17} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 2 }} />
              <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                <strong>{BASIS_LABELS[chosen]}</strong>: {BASIS_DESCRIPTIONS[chosen]}{' '}
                {BASIS_WHERE[chosen]}
                {vsSite != null && Math.abs(vsSite) >= 0.5 && (
                  <>
                    {' '}At {chosenRate.rate.toFixed(2)} it is {Math.abs(vsSite).toFixed(0)}%{' '}
                    {vsSite > 0 ? 'weaker' : 'stronger'} than the rate we convert at, so the same
                    ZiG wage is worth {vsSite > 0 ? 'less' : 'more'} in US dollars than the figures
                    elsewhere on this site imply.
                  </>
                )}
                {vsSite != null && Math.abs(vsSite) < 0.5 && chosen !== SITE_BASIS && (
                  <> At {chosenRate.rate.toFixed(2)} it is within half a per cent of the rate we
                    convert at, so it changes nothing.</>
                )}
              </p>
            </div>
          )}
        </Card>
      </section>

      <section style={{ marginTop: 28 }}>
        <ChartCard title="Rates in force">
          <BarList
            title="What one US dollar gets you"
            items={headline.map((r) => ({ label: BASIS_LABELS[r!.basis as RateBasis] ?? r!.basis, value: r!.rate }))}
            format={(v) => v.toFixed(2)}
            highlight={BASIS_LABELS.cash}
          />
        </ChartCard>
      </section>

      {/* One salary, every rate — the concrete consequence */}
      <section style={{ marginTop: 44 }}>
        <SectionHeader
          title={`${fmtMoney(salary, 'ZWG', { decimals: 0 })} in US dollars`}
          subtitle="The same money, at each rate. This is the whole reason the basis has to be named."
        />
        <Card variant="outlined" padding={20}>
          {headline.map((r) => (
            <KeyValue
              key={r!.basis}
              label={BASIS_LABELS[r!.basis as RateBasis] ?? r!.basis}
              sub={`at ${r!.rate.toFixed(4)}${r!.basis === chosen ? ' · selected' : ''}${r!.basis === SITE_BASIS && chosen !== SITE_BASIS ? ' · what this site converts at' : ''}`}
              value={fmtMoney(salary / r!.rate, 'USD', { decimals: 2 })}
              emphasis={r!.basis === chosen}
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
          <SectionHeader
            title="The poverty line moves too"
            subtitle={`ZIMSTAT publishes it as ${fmtMoney(poverty.tcpl, poverty.currency, { decimals: 2 })} — one figure, which becomes ${headline.length} different US dollar amounts.`}
          />
          <div className="liz-grid-metrics">
            {headline.map((r) => (
              <Card
                key={`p-${r!.basis}`}
                variant="filled"
                padding={18}
                style={r!.basis === chosen ? { outline: '2px solid var(--primary)' } : undefined}
              >
                <p className="t-label">{BASIS_LABELS[r!.basis as RateBasis]}</p>
                <p className="t-metric num" style={{ marginTop: 8 }}>
                  {fmtMoney(poverty.tcpl / r!.rate, 'USD', { decimals: 2 })}
                </p>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section style={{ marginTop: 44 }}>
        <SectionHeader title="What each rate is" subtitle="Five rates, five different situations. None of them is the wrong one." />
        <Card variant="outlined" padding={20}>
          {headline.map((r) => (
            <KeyValue
              key={`d-${r!.basis}`}
              label={BASIS_LABELS[r!.basis as RateBasis] ?? r!.basis}
              sub={`${BASIS_DESCRIPTIONS[r!.basis as RateBasis]} ${BASIS_WHERE[r!.basis] ?? ''}${(r!.flags?.length ?? 0) > 0 ? ' — flagged: the source labels this inconsistently.' : ''}`}
              value={r!.rate.toFixed(2)}
            />
          ))}
        </Card>
      </section>

      <section style={{ marginTop: 40 }}>
        <Disclosure label="How rates are handled" tone="quiet">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            
            <KeyValue label="Basis" value={`${BASIS_LABELS[SITE_BASIS]}, everywhere on this site`} muted />
            <KeyValue label="Rate used" value="Whatever it was on the day the price was seen" muted />
            <KeyValue label="Missing rate" value="Fails, never substitutes another basis" muted />
            <KeyValue label="Currency change" value="Drawn as a break" muted />
          </div>
          {rates.some((r) => r.flags.length > 0) && (
            <div style={{ marginTop: 12 }}>

              <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 6 }}>
                {rates.find((r) => r.flags.length > 0)?.flags[0].message}
              </p>
            </div>
          )}
        </Disclosure>
      </section>
    </div>
  )
}
