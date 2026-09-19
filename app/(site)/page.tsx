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

/* Cached and revalidated rather than rebuilt per request. Collectors
   run at most daily, so serving a five-minute-old page costs nothing in
   accuracy and turns every navigation from a round trip to the database
   into a static serve. */
export const revalidate = 300

/**
 * Situations people actually arrive with, each seeding the planner with
 * the household it implies and nothing else. They are entry points, not
 * finished answers — the planner still asks where and how you want to live.
 */
const SCENARIOS = [
  { label: 'Moving back to Zimbabwe', sub: 'Budget before you land', icon: 'public', href: '/plan?household=2:0&lifestyle=balanced' },
  { label: 'Young professional', sub: 'One adult, renting', icon: 'group', href: '/plan?household=1:0&lifestyle=balanced' },
  { label: 'Student', sub: 'Shared, minimal', icon: 'school', href: '/plan?household=1:0&lifestyle=essential' },
  { label: 'Family of four', sub: 'Two adults, two children', icon: 'home_work', href: '/plan?household=2:2&lifestyle=balanced' },
  { label: 'Retiring in Zimbabwe', sub: 'Quieter, comfortable', icon: 'savings', href: '/plan?household=2:0&lifestyle=premium' },
  { label: 'Harare vs Bulawayo', sub: 'Same household, both cities', icon: 'compare_arrows', href: '/compare' },
]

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
        <div className="page liz-hero__inner liz-hero__inner--single">
          <div className="liz-hero__copy anim-rise">
            <Chip tone="primary" icon="bolt">Updated {relativeAge(coverage.latest)}</Chip>

            <h1 className="t-display" style={{ marginTop: 18 }}>
              Know what life in Zimbabwe<br />will really cost you.
            </h1>

            <p className="t-body" style={{ color: 'var(--text-2)', marginTop: 16, maxWidth: '46ch' }}>
              Rent, food, transport, electricity and everyday costs, worked out for your city,
              your household and the way you actually live.
            </p>

            {/* Say it in your own words. This goes to the assistant, which
                answers from the same engine the planner uses. */}
            <form method="get" action="/ask" className="liz-askbox">
              <input
                className="liz-input liz-askbox__input"
                type="search"
                name="q"
                placeholder="I'm moving to Bulawayo with my wife and two children…"
                aria-label="Ask about the cost of living in Zimbabwe"
              />
              <Button type="submit" variant="filled" icon="auto_awesome">Ask</Button>
            </form>

            <div className="liz-hero__cta">
              <Button href="/plan" variant="filled" size="lg" icon="tune">
                Build my budget
              </Button>
              <Button href="/compare" variant="outlined" size="lg">
                Compare cities
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ========================= SCENARIOS ========================= */}
      <section className="page" style={{ paddingTop: 44 }}>
        <SectionHeader title="Start from a situation like yours" />
        <div className="liz-grid-tiles stagger">
          {SCENARIOS.map((s) => (
            <Card key={s.label} href={s.href} variant="outlined" padding={18}>
              <Icon name={s.icon} size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 650, marginTop: 10 }}>{s.label}</p>
              <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>{s.sub}</p>
            </Card>
          ))}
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
