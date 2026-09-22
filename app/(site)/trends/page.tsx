import Link from 'next/link'
import type { Metadata } from 'next'
import { getSeries } from '@/lib/calc/prices'
import { headlineInflation, itemNames, priceMovers, trendCandidates, rateSpread } from '@/lib/db/queries'
import { seriesEra, REDENOMINATION } from '@/lib/currency'
import { fmtMonth, fmtMoney, unitName, fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, Icon, Disclosure, EmptyState } from '@/components/ui'
import { KeyValue, Trend, Meta, StatusChip } from '@/components/data'
import { TrendChart, ChartCard, Sparkline } from '@/components/charts'

/**
 * Three different kinds of "things are changing", kept apart.
 *
 * The page showed one: individual products moving between two observed
 * periods. It also fetched ZIMSTAT's inflation series and then never
 * rendered it, which is the tidiest possible illustration of the
 * problem — the official measure was one line of code away and the page
 * was letting a rail of product moves stand in for it.
 *
 * They are not the same claim and cannot be read off one another. A
 * product moving is one item at one set of shops. Inflation is a
 * basket-wide index across the whole economy, published monthly by the
 * statistics agency. An exchange-rate move changes what every ZiG
 * figure on the site converts to without any price changing at all. So
 * each gets its own section, its own basis, and its own period.
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Trends',
  description: 'How Zimbabwean prices have changed over time.',
}

export default async function TrendsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const selected = (Array.isArray(sp.item) ? sp.item[0] : sp.item) ?? 'petrol'

  const candidates = (await trendCandidates(4)).slice(0, 40)
  const items = await itemNames(candidates.map((c) => c.id))

  const series = await getSeries(selected)
  const item = items.get(selected)
  const inflation = await headlineInflation()
  const movers = await priceMovers(8)
  const spread = await rateSpread()

  const data = series.points.map((s) => ({
    label: fmtMonth(s.period),
    value: s.value,
    era: seriesEra(s.currency, `${s.period}-01`),
    n: s.n,
  }))

  const crossesEra = new Set(data.map((d) => d.era)).size > 1
  const first = series.points[0]
  const last = series.points[series.points.length - 1]
  const changePct =
    first && last && first.currency === last.currency && first.value
      ? ((last.value - first.value) / first.value) * 100
      : null

  /* What this chart is a series OF. A price per kilogram and a price per
     packet are not the same measurement, so the page says which one it
     plotted and what else is held rather than blending them. */
  const basis = [series.currency, series.unit ? `per ${unitName(series.unit)}` : null]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="page" style={{ paddingBottom: 40 }}>
      <PageHeader
        eyebrow="Trends"
        title={item ?? 'Trends'}
        metric={last ? fmtMoney(last.value, last.currency) : undefined}

        chips={
          <>
            {changePct != null && !crossesEra && (
              <Chip tone={changePct > 0 ? 'critical' : 'positive'} icon={changePct > 0 ? 'arrow_upward' : 'arrow_downward'}>
                {Math.abs(changePct).toFixed(1)}% over the series
              </Chip>
            )}
            {crossesEra && <Chip tone="caution" icon="history">Crosses currency change</Chip>}
            {basis && <Chip icon="straighten">{basis}</Chip>}
            {series.otherBases.length > 0 && (
              <Chip tone="caution" icon="info">
                {series.otherBases.length} other measure{series.otherBases.length === 1 ? '' : 's'} held
              </Chip>
            )}
          </>
        }
      />

      {/* Item picker */}
      <section style={{ marginTop: 20 }}>
        <form method="get" className="liz-filterbar">
          <div className="liz-search">
            <Icon name="trending_up" size={18} style={{ color: 'var(--text-3)' }} />
            <select name="item" defaultValue={selected} aria-label="Choose a series" style={{ border: 0, background: 'transparent', minHeight: 46, paddingLeft: 0 }}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.months} months)</option>
              ))}
            </select>
          </div>
          <Button type="submit" variant="tonal">Show</Button>
        </form>
      </section>

      {data.length > 2 ? (
        <section style={{ marginTop: 24 }}>
          <ChartCard>
            <TrendChart
              title={`${item ?? selected} price by month`}
              data={data}
              format={(v) => (v >= 1000 ? v.toFixed(0) : v.toFixed(2))}
              height={300}
            />
            {series.otherBases.length > 0 && (
              <p className="t-xs liz-sec__note" style={{ marginTop: 10 }}>
                Plotted in {basis}. This item is also held as{' '}
                {series.otherBases
                  .map((o) => `${o.currency}${o.unit ? ` per ${unitName(o.unit)}` : ''} (${o.months} month${o.months === 1 ? '' : 's'})`)
                  .join(', ')}
                . Those are a different measurement, not a different price, so they are not drawn on this line.
              </p>
            )}
            {crossesEra && (
              <Meta parts={[`ZWL and ZiG values are not comparable · changed ${REDENOMINATION.date}`]} />
            )}
          </ChartCard>
        </section>
      ) : (
        <section style={{ marginTop: 24 }}>
          <EmptyState icon="trending_up" title="Not enough prices with dates yet" />
        </section>
      )}

      {/* ---- Inflation: the official, basket-wide measure ---------- */}
      {inflation.length > 0 && (
        <section style={{ marginTop: 48 }}>
          <SectionHeader
            title="Inflation"
            subtitle={`ZIMSTAT's consumer price index — a basket across the whole economy, not the products above. Period ${inflation[0].period}.`}
          />
          <div className="liz-grid-metrics">
            {inflation.map((i) => (
              <Card key={i.series} variant="filled" padding={18}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span className="t-label">{i.label}</span>
                  <StatusChip status="official" />
                </div>
                <p className="t-metric num" style={{ marginTop: 10 }}>
                  {i.yoy != null ? `${i.yoy.toFixed(1)}%` : '—'}
                </p>
                <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 2 }}>
                  year on year{i.mom != null ? ` · ${i.mom.toFixed(1)}% on the month` : ''}
                </p>
              </Card>
            ))}
          </div>
          <p className="t-xs liz-sec__note" style={{ marginTop: 12 }}>
            Published by the Zimbabwe National Statistics Agency and reproduced here unchanged. It
            measures a national basket over a month; nothing on this page above or below it is the
            same measurement, and none of them explains another.
          </p>
        </section>
      )}

      {/* ---- The rate: a change with no price change in it ---------- */}
      {spread && (
        <section style={{ marginTop: 48 }}>
          <SectionHeader
            title="The exchange rate"
            subtitle="A move here changes what every ZiG figure converts to without any price changing at all."
          />
          <Card variant="filled" padding={20}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px 40px' }}>
              <div>
                <span className="t-label">Official</span>
                <p className="t-metric num" style={{ marginTop: 4 }}>{spread.official.toFixed(2)}</p>
              </div>
              <div>
                <span className="t-label">Cash</span>
                <p className="t-metric num" style={{ marginTop: 4 }}>{spread.cash.toFixed(2)}</p>
              </div>
              <div>
                <span className="t-label">Apart</span>
                <p className="t-metric num" style={{ marginTop: 4 }}>{spread.spreadPct.toFixed(0)}%</p>
              </div>
            </div>
            <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 14 }}>
              Both are ZiG to one US dollar on {fmtDate(spread.observedAt)}. This site converts at
              the official rate throughout;{' '}
              <Link href="/data/currency">the rates page</Link> lets you read any figure at another
              basis and says what each one is.
            </p>
          </Card>
        </section>
      )}

      {movers.length > 0 && (
        <section style={{ marginTop: 48 }}>
          <SectionHeader
            title="Individual products that moved"
            subtitle="One item at the shops we collect from, between two observed periods. Not inflation, and not the rate — those are above, measured differently."
          />
          <div className="liz-grid-movers">
            {movers.map((m) => (
              <Card key={m.itemId} href={`/trends?item=${m.itemId}`} variant="outlined" padding={16}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <p className="t-sm clamp-2" style={{ fontWeight: 600 }} title={m.name}>{m.name}</p>
                  <Trend pct={m.changePct} />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, marginTop: 10 }}>
                  <span className="t-metric-sm num">{fmtMoney(m.current, m.currency)}</span>
                  {m.series.length > 2 && <Sparkline values={m.series} width={64} height={22} label={`${m.name} trend`} />}
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {series.points.length > 0 && (
        <section style={{ marginTop: 44 }}>
          <Disclosure label="The underlying points" tone="quiet">
            <Card variant="filled" padding={18}>
              {series.points.slice(-14).reverse().map((s) => (
                <KeyValue
                  key={`${s.period}-${s.currency}`}
                  label={fmtMonth(s.period)}

                  value={`${s.value.toFixed(2)} ${s.currency}`}
                  muted={s.currency === 'ZWL'}
                />
              ))}
            </Card>
          </Disclosure>
        </section>
      )}
    </div>
  )
}
