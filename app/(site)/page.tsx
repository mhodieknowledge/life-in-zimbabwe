import Link from 'next/link'
import {
  rateSpread, latestRates, headlineInflation, priceMovers,
  countForCategories, dataCoverage, provincialInflation,
} from '@/lib/db/queries'
import { loadPovertyLines } from '@/lib/calc/affordability'
import { computeElectricity } from '@/lib/calc/electricity'
import { getPrice, getSeries } from '@/lib/calc/prices'
import { fmtMoney, relativeAge, unitName } from '@/lib/format'
import { EXPLORE_GROUPS } from '@/lib/taxonomy'
import { Button, Card, Icon, SectionHeader, Chip } from '@/components/ui'
import { MetricWidget, CategoryTile, Trend, StatusChip } from '@/components/data'
import { Sparkline, BarList, ChartCard } from '@/components/charts'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const spread = await rateSpread()
  const rates = await latestRates()
  const inflation = await headlineInflation()
  const movers = await priceMovers(6)
  const coverage = await dataCoverage()
  const poverty = await loadPovertyLines()
  const provinces = await provincialInflation('ZWG')

  const petrol = await getPrice('petrol', { currency: 'USD', currentEraOnly: true })
  const petrolSeries = (await getSeries('petrol')).slice(-14).map((p) => p.value)
  const electricity = await computeElectricity(150)
  const produce = await countForCategories(['food-produce', 'food'])
  const groupCounts = await Promise.all(
    EXPLORE_GROUPS.map(async (group) => ({ group, count: (await countForCategories(group.categories)).count })),
  )

  const weighted = inflation.find((i) => i.series === 'cpi_weighted')

  return (
    <>
      {/* ============================ HERO ============================ */}
      <section className="liz-hero">
        <div className="page liz-hero__inner">
          <div className="liz-hero__copy anim-rise">
            <Chip tone="primary" icon="bolt">Updated {relativeAge(coverage.latest)}</Chip>

            <h1 className="t-display" style={{ marginTop: 18 }}>
              Know what life<br />actually costs.
            </h1>

            <p className="t-body" style={{ color: 'var(--text-2)', marginTop: 16, maxWidth: '38ch' }}>
              Zimbabwe&rsquo;s prices, costs and everyday data in one place.
            </p>

            <div className="liz-hero__cta">
              <Button href="/build" variant="filled" size="lg" icon="tune">
                Build my cost of living
              </Button>
              <Button href="/cost-of-living" variant="outlined" size="lg">
                Explore prices
              </Button>
            </div>

            <Link href="/ask" className="liz-hero__ask">
              <Icon name="auto_awesome" size={17} />
              <span>Ask Life in Zim</span>
              <Icon name="arrow_forward" size={15} />
            </Link>
          </div>

          {/* Live data composition — real values, gently animated in */}
          <div className="liz-hero__viz stagger" aria-label="Live data snapshot">
            {spread && (
              <Card variant="elevated" padding={18} className="liz-float liz-float--a">
                <p className="t-label">USD / ZiG</p>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 8 }}>
                  <span className="t-metric num">{spread.official.toFixed(2)}</span>
                  <Icon name="arrow_right_alt" size={18} style={{ color: 'var(--text-3)' }} />
                  <span className="t-metric num" style={{ color: 'var(--up)' }}>{spread.cash.toFixed(2)}</span>
                </div>
                <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 6 }}>
                  official → cash · {spread.spreadPct.toFixed(0)}% apart
                </p>
              </Card>
            )}

            {electricity.confidence > 0 && (
              <Card variant="elevated" padding={18} className="liz-float liz-float--b">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon name="bolt" size={16} fill style={{ color: 'var(--primary)' }} />
                  <p className="t-label">Electricity</p>
                </div>
                <p className="t-metric num" style={{ marginTop: 8 }}>
                  {fmtMoney(electricity.value / 150, 'USD', { decimals: 2 })}
                </p>
                <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>per unit at 150 kWh</p>
              </Card>
            )}

            {petrol && petrol.n > 0 && (
              <Card variant="elevated" padding={18} className="liz-float liz-float--c">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div>
                    <p className="t-label">Petrol</p>
                    <p className="t-metric num" style={{ marginTop: 8 }}>
                      {fmtMoney(petrol.median, petrol.currency, { decimals: 2 })}
                    </p>
                  </div>
                  {petrolSeries.length > 2 && <Sparkline values={petrolSeries} label="Petrol price trend" />}
                </div>
                <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 6 }}>per litre</p>
              </Card>
            )}

            {produce.count > 0 && (
              <Card variant="elevated" padding={18} className="liz-float liz-float--d">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon name="nutrition" size={16} fill style={{ color: 'var(--primary)' }} />
                  <p className="t-label">Fresh produce</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 8 }}>
                  <span className="t-metric num">{produce.count}</span>
                  <span className="t-xs" style={{ color: 'var(--text-2)' }}>prices</span>
                </div>
              </Card>
            )}
          </div>
        </div>
      </section>

      {/* ====================== AT A GLANCE ======================= */}
      <section className="page" style={{ paddingTop: 12 }}>
        <SectionHeader title="Zimbabwe at a glance" action="All data" actionHref="/data" />

        <div className="liz-grid-metrics stagger">
          {spread && (
            <MetricWidget
              label="Cash rate"
              value={spread.cash.toFixed(2)}
              unit="ZiG / US$"
              sub={`${spread.spreadPct.toFixed(0)}% over official`}
              icon="currency_exchange"
              href="/data/currency"
              accent
            />
          )}

          {weighted?.yoy != null && (
            <MetricWidget
              label="Inflation"
              value={`${weighted.yoy.toFixed(1)}%`}
              unit="y/y weighted"
              sub={weighted.period}
              icon="trending_up"
              href="/data"
              status="official"
            />
          )}

          {petrol && petrol.n > 0 && (
            <MetricWidget
              label="Petrol"
              value={fmtMoney(petrol.median, petrol.currency, { decimals: 2 })}
              unit="per litre"
              sub={relativeAge(petrol.observedAt)}
              icon="local_gas_station"
              href="/cost-of-living/fuel"
              spark={petrolSeries.length > 2 ? <Sparkline values={petrolSeries} width={120} label="Petrol trend" /> : undefined}
            />
          )}

          {poverty && (
            <MetricWidget
              label="Poverty line"
              value={fmtMoney(poverty.tcpl, poverty.currency, { decimals: 0 })}
              unit="per person / month"
              sub={poverty.period}
              icon="balance"
              href="/data"
              status="official"
            />
          )}
        </div>
      </section>

      {/* ========================= EXPLORE ========================= */}
      <section className="page" style={{ paddingTop: 56 }}>
        <SectionHeader title="Explore" subtitle="Browse what things cost, by area of spending." />

        <div className="liz-grid-tiles stagger">
          {groupCounts.map(({ group: g, count }) => {
            // Utilities are billed on a tariff rather than sold as items, so
            // the rate is more useful than a count of one.
            const metric =
              g.id === 'utilities' && electricity.confidence > 0
                ? `${fmtMoney(electricity.value / 150, 'USD', { decimals: 2 })}/kWh`
                : undefined
            return (
              <CategoryTile
                key={g.id}
                name={g.name}
                hint={g.hint}
                icon={g.icon}
                href={g.href}
                metric={metric}
                count={count || undefined}
                disabled={count === 0 && !metric}
              />
            )
          })}
        </div>
      </section>

      {/* ====================== PRICE MOVEMENT ===================== */}
      {movers.length > 0 && (
        <section className="page" style={{ paddingTop: 56 }}>
          <SectionHeader
            title="What's moving"
            subtitle="Items with a measured change between two observed periods."
            action="All trends"
            actionHref="/trends"
          />

          <div className="liz-grid-movers stagger">
            {movers.map((m) => (
              <Card key={m.itemId} variant="outlined" padding={16} href={`/trends?item=${m.itemId}`}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <p className="t-sm clamp-2" style={{ fontWeight: 600, minWidth: 0 }} title={m.name}>
                    {m.name}
                  </p>
                  <Trend pct={m.changePct} />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, marginTop: 10 }}>
                  <div>
                    <span className="t-metric-sm num">{fmtMoney(m.current, m.currency)}</span>
                    {m.unit && <span className="t-xs" style={{ color: 'var(--text-3)', marginLeft: 4 }}>/{unitName(m.unit)}</span>}
                  </div>
                  {m.series.length > 2 && <Sparkline values={m.series} width={64} height={22} label={`${m.name} trend`} />}
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* ===================== REGIONAL PICTURE ==================== */}
      {provinces.length > 0 && (
        <section className="page" style={{ paddingTop: 56 }}>
          <div className="liz-split">
            <ChartCard title="Inflation by province" action={
              <Link href="/cities" className="t-sm liz-section-action" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                Cities
              </Link>
            }>
              <BarList
                title="Year-on-year ZiG inflation by province"
                items={provinces.slice(0, 6).map((p) => ({ label: p.name, value: p.yoy }))}
                format={(v) => `${v.toFixed(1)}%`}
              />
              <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 14 }}>
                ZIMSTAT · {inflation[0]?.period}
              </p>
            </ChartCard>

            <div className="liz-cta-stack">
              <Card variant="filled" padding={22}>
                <Icon name="tune" size={26} style={{ color: 'var(--primary)' }} />
                <h3 className="t-h3" style={{ marginTop: 12 }}>Build your cost of living</h3>
                <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>
                  Your household, your income, your monthly picture.
                </p>
                <div style={{ marginTop: 16 }}>
                  <Button href="/build" variant="filled" size="sm" trailingIcon="arrow_forward">Start</Button>
                </div>
              </Card>

              <Card variant="filled" padding={22}>
                <Icon name="auto_awesome" size={26} style={{ color: 'var(--primary)' }} />
                <h3 className="t-h3" style={{ marginTop: 12 }}>Ask Life in Zim</h3>
                <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>
                  Answers from this data, with the working shown.
                </p>
                <div style={{ marginTop: 16 }}>
                  <Button href="/ask" variant="outlined" size="sm" trailingIcon="arrow_forward">Ask</Button>
                </div>
              </Card>
            </div>
          </div>
        </section>
      )}

      {/* ========================== TRUST =========================== */}
      <section className="page" style={{ paddingTop: 56 }}>
        <div className="liz-trust">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Icon name="database" size={18} style={{ color: 'var(--text-3)' }} />
            <span className="t-label">Data</span>
            <span className="t-sm" style={{ color: 'var(--text-2)' }}>
              {coverage.sources.filter((s) => s.kind !== 'editorial').map((s) => s.name.split(' (')[0]).join(' · ')}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            <span className="t-sm num" style={{ color: 'var(--text-2)' }}>
              <strong style={{ color: 'var(--text)' }}>{coverage.observations.toLocaleString()}</strong> observations
            </span>
            <span className="t-sm num" style={{ color: 'var(--text-2)' }}>
              <strong style={{ color: 'var(--text)' }}>{coverage.items.toLocaleString()}</strong> items
            </span>
            <Link href="/data/sources" className="t-sm liz-section-action" style={{ color: 'var(--primary)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
              Sources <Icon name="chevron_right" size={16} />
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
