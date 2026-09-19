import type { Metadata } from 'next'
import { BASE_CONFIDENCE, HALF_LIFE_DAYS } from '@/lib/quality'
import { loadPovertyLines } from '@/lib/calc/affordability'
import { REDENOMINATION } from '@/lib/currency'
import { fmtMoney, fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, EmptyState } from '@/components/ui'
import { KeyValue, StatusChip } from '@/components/data'

/* Cached and revalidated rather than rebuilt per request. Collectors
   run at most daily, so serving a five-minute-old page costs nothing in
   accuracy and turns every navigation from a round trip to the database
   into a static serve. */
export const revalidate = 300

export const metadata: Metadata = {
  title: 'Methodology',
  description: 'How Life in Zim scores confidence, handles currency bases, classifies affordability, and what it refuses to do.',
}

/**
 * The one page where explanation is the product.
 *
 * Everywhere else detail hides behind a disclosure; here the detail *is* the
 * page, so it is laid out as reference material — numbered rules, scored
 * tables, a formula — rather than as an essay.
 */
const RULES: [string, string][] = [
  ['Every number carries its provenance', 'Source, method, date, currency, rate basis and confidence. A figure without a source is not a fact.'],
  ['Arithmetic is deterministic and inspectable', 'Every computed figure expands into its inputs and steps. The same code runs behind the interface, the calculators and the assistant.'],
  ['Uncertainty is shown, not hidden', 'A gazetted fuel price and a single community rent report are held in one system, and must never look alike on screen.'],
  ['Currency is explicit, always', 'Nothing is converted without naming the rate basis. If the rate is missing, the calculation fails visibly.'],
  ['We do not fabricate', 'Where we have no data, the interface says so and leaves the line out of the total.'],
]

const REFUSALS = [
  'Present an estimate as an observation.',
  'Convert a currency without naming the rate basis.',
  'Plot across the currency change without a visible break.',
  'Average away a genuinely bimodal price distribution.',
  'Let a language model produce a number.',
  'Collect from a source whose robots.txt disallows it.',
  'Silently correct a source that contradicts itself.',
  'Delete inconvenient data — flagged observations stay in the record.',
]

const SOURCE_KIND_HINT: Record<string, string> = {
  official: 'Statistics office, gazetted tariffs and fees',
  retailer: "The seller's own published price",
  aggregator: 'Second-hand but curated and dated',
  community: 'A single unverified report',
  estimate: 'Our own labelled estimate',
}

const VOLATILITY_HINT: Record<string, string> = {
  high: 'Fresh produce, informal exchange rates',
  medium: 'Groceries, fuel, mobile bundles',
  low: 'Electricity tariffs, internet packages',
  static: 'Government fees, licence costs',
}

const CLASSES: [string, string][] = [
  ['Below the Food Poverty Line', 'under 0.69×'],
  ['Below the Total Consumption Poverty Line', '0.69 – 1.0×'],
  ['Above the line, but constrained', '1.0 – 1.5×'],
  ['Moderate headroom', '1.5 – 2.5×'],
  ['Comfortable headroom', 'above 2.5×'],
]

export default async function Methodology() {
  const poverty = await loadPovertyLines()

  return (
    <div className="page page-narrow" style={{ paddingBottom: 48 }}>
      <PageHeader
        eyebrow="Methodology"
        title="How these numbers are made"
        chips={
          <>
            <Chip icon="verified">Published, reported, or computed</Chip>
            <Chip icon="calculate">Deterministic</Chip>
          </>
        }
      />

      {/* Rules -------------------------------------------------------- */}
      <section style={{ marginTop: 32 }}>
        <SectionHeader title="The five rules we do not break" />
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {RULES.map(([t, d], i) => (
            <li key={t}>
              <Card variant="outlined" padding={18}>
                <div style={{ display: 'flex', gap: 14 }}>
                  <span
                    className="t-metric-sm num"
                    style={{ color: 'var(--primary)', flexShrink: 0, lineHeight: 1.1 }}
                  >
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <p className="t-body" style={{ fontWeight: 650 }}>{t}</p>
                    <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 4 }}>{d}</p>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      {/* Confidence --------------------------------------------------- */}
      <section style={{ marginTop: 48 }}>
        <SectionHeader title="How confidence is scored" subtitle="Every observation gets a score between 0 and 1, computed the same way every time." />

        <Card variant="filled" padding={18}>
          <pre className="t-xs num" style={{ margin: 0, overflowX: 'auto', color: 'var(--text-2)', lineHeight: 1.7 }}>
{`confidence = base(source kind)
           × freshness(age, how fast this category moves)
           × method(api | pdf | scrape | survey | community)
           × corroboration(independent sources agreeing)
           × penalty(validation flags)`}
          </pre>
        </Card>

        <div className="liz-split-even" style={{ marginTop: 20 }}>
          <Card variant="outlined" padding={18}>
            <p className="t-label" style={{ marginBottom: 10 }}>Starting point, by source</p>
            {Object.entries(BASE_CONFIDENCE).map(([kind, v]) => (
              <KeyValue key={kind} label={kind} sub={SOURCE_KIND_HINT[kind]} value={v.toFixed(2)} />
            ))}
          </Card>

          <Card variant="outlined" padding={18}>
            <p className="t-label" style={{ marginBottom: 4 }}>Confidence half-life</p>
            <p className="t-xs" style={{ color: 'var(--text-3)', marginBottom: 10 }}>
              A tomato price and a passport fee age at different rates.
            </p>
            {Object.entries(HALF_LIFE_DAYS).map(([vol, days]) => (
              <KeyValue key={vol} label={vol} sub={VOLATILITY_HINT[vol]} value={`${days} days`} />
            ))}
          </Card>
        </div>
      </section>

      {/* Affordability ------------------------------------------------ */}
      <section style={{ marginTop: 48 }}>
        <SectionHeader title="How affordability is judged" subtitle="Against ZIMSTAT's published poverty lines, not a threshold we invented." />

        {poverty ? (
          <>
            <div className="liz-grid-metrics">
              <Card variant="outlined" padding={18}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span className="t-label">Food Poverty Line</span>
                  <StatusChip status="official" />
                </div>
                <p className="t-metric num" style={{ marginTop: 10 }}>
                  {fmtMoney(poverty.fpl, poverty.currency, { decimals: 2 })}
                </p>
                <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>
                  One person, one month, 2,100 calories a day · {poverty.period}
                </p>
              </Card>
              <Card variant="outlined" padding={18}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span className="t-label">Total Consumption Poverty Line</span>
                  <StatusChip status="official" />
                </div>
                <p className="t-metric num" style={{ marginTop: 10 }}>
                  {fmtMoney(poverty.tcpl, poverty.currency, { decimals: 2 })}
                </p>
                <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>
                  Food line plus non-food consumption · {poverty.period}
                </p>
              </Card>
            </div>

            <Card variant="outlined" padding={18} style={{ marginTop: 16 }}>
              <p className="t-label" style={{ marginBottom: 10 }}>Classification</p>
              {CLASSES.map(([l, s]) => (
                <KeyValue key={l} label={l} value={s} />
              ))}
              <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 12 }}>
                0.69 is not chosen — it is the published Food Poverty Line divided by the Total
                Consumption Poverty Line.
              </p>
            </Card>
          </>
        ) : (
          <EmptyState icon="balance" title="No official poverty line is currently held" />
        )}
      </section>

      {/* Currency ----------------------------------------------------- */}
      <section style={{ marginTop: 48 }}>
        <SectionHeader title="Currency and the era break" subtitle="The single largest source of nonsense in Zimbabwean price data." />
        <Card variant="outlined" padding={20}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            <Chip icon="calendar_month">{fmtDate(REDENOMINATION.date)}</Chip>
            <Chip icon="currency_exchange" tone="primary">
              {REDENOMINATION.zwlPerZig.toLocaleString()} ZWL = 1 ZiG
            </Chip>
            <StatusChip status="historical" size="md" />
          </div>
          <p className="t-body" style={{ color: 'var(--text-2)' }}>
            Most of our historical price data sits before that date, denominated in a currency that
            no longer exists. We store those observations as ZWL, never convert them forward, and
            draw charts across the boundary with an explicit break rather than a continuous line.
            Current costs use present-era observations only — which is why a category can show
            thousands of historical observations and no current price at once.
          </p>
        </Card>
      </section>

      {/* Refusals ------------------------------------------------------ */}
      <section style={{ marginTop: 48 }}>
        <SectionHeader title="What we refuse to do" />
        <Card variant="outlined" padding={18}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {REFUSALS.map((r) => (
              <li key={r} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '9px 0' }}>
                <span
                  aria-hidden="true"
                  style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--critical)', flexShrink: 0, marginTop: 8 }}
                />
                <span className="t-sm" style={{ color: 'var(--text-2)' }}>{r}</span>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 36 }}>
        <Button href="/data/sources" variant="tonal" icon="database">Source catalogue</Button>
        <Button href="/data/currency" variant="text" trailingIcon="arrow_forward">How currency is handled</Button>
      </div>
    </div>
  )
}
