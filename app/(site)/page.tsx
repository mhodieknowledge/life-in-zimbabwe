import Link from 'next/link'
import { priceMovers, countForCategories, dataCoverage } from '@/lib/db/queries'
import { computeElectricity } from '@/lib/calc/electricity'
import { getPrice } from '@/lib/calc/prices'
import { fmtMoney, relativeAge, unitName } from '@/lib/format'
import { EXPLORE_GROUPS } from '@/lib/taxonomy'
import { Button, Card, Icon, SectionHeader, Chip } from '@/components/ui'
import { CategoryTile, Trend, StatusChip } from '@/components/data'
import { Sparkline } from '@/components/charts'
import { HeroArt } from '@/components/shell/HeroArt'
import { rankCitiesByCost, REFERENCE_HOUSEHOLD } from '@/lib/calc/cities'
import { formatRange } from '@/lib/calc/range'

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
  const movers = await priceMovers(6)
  const coverage = await dataCoverage()
  const cityRanking = await rankCitiesByCost()

  const petrol = await getPrice('petrol', { currency: 'USD', currentEraOnly: true })
  const electricity = await computeElectricity(150)
  const produce = await countForCategories(['food-produce', 'food'])
  const groupCounts = await Promise.all(
    EXPLORE_GROUPS.map(async (group) => ({ group, count: (await countForCategories(group.categories)).count })),
  )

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

          <div className="liz-hero__art" aria-hidden="true">
            <HeroArt />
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


      {/* ==================== CHEAPEST TO LIVE IN ================== */}
      {cityRanking.ranked.length > 0 && (
        <section className="page" style={{ paddingTop: 44 }}>
          <SectionHeader
            title="Where it costs less to live"
            subtitle={`What a family of ${REFERENCE_HOUSEHOLD.adults + REFERENCE_HOUSEHOLD.children} spends in a month, rent included.`}
          />

          <div className="liz-citylist">
            {cityRanking.ranked.map((c, i) => (
              <Link key={c.cityId} href={`/plan?cityId=${c.cityId}&step=area`} className="liz-cityrow">
                <span className="liz-cityrow__rank">{i + 1}</span>
                <span className="liz-cityrow__name">
                  {c.name}
                  {i === 0 && <span className="liz-cityrow__tag">Cheapest</span>}
                </span>
                <span className="liz-cityrow__cost num">
                  {formatRange(c.range, (v) => `US$${v.toLocaleString()}`, (v) => v.toLocaleString())}
                </span>
                <Icon name="chevron_right" size={18} className="liz-cityrow__go" />
              </Link>
            ))}
          </div>

          {cityRanking.unpriced.length > 0 && (
            <p className="t-sm" style={{ color: 'var(--text-3)', marginTop: 14 }}>
              We cannot price rent in {cityRanking.unpriced.map((u) => u.name).join(', ')} yet,
              so they are left out rather than ranked on an incomplete total.
            </p>
          )}
        </section>
      )}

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

      {/* ========================== NEXT STEP ======================= */}
      <section className="page" style={{ paddingTop: 56 }}>
        <div className="liz-grid-tiles">
          <Card variant="filled" padding={22}>
            <Icon name="tune" size={26} style={{ color: 'var(--primary)' }} />
            <h3 className="t-h3" style={{ marginTop: 12 }}>Work out your own costs</h3>
            <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>
              A few questions about where you live and who you live with.
            </p>
            <div style={{ marginTop: 16 }}>
              <Button href="/plan" variant="filled" size="sm" trailingIcon="arrow_forward">Start</Button>
            </div>
          </Card>

          <Card variant="filled" padding={22}>
            <Icon name="auto_awesome" size={26} style={{ color: 'var(--primary)' }} />
            <h3 className="t-h3" style={{ marginTop: 12 }}>Just ask</h3>
            <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>
              Type a question and get an answer from real prices.
            </p>
            <div style={{ marginTop: 16 }}>
              <Button href="/ask" variant="outlined" size="sm" trailingIcon="arrow_forward">Ask</Button>
            </div>
          </Card>
        </div>
      </section>

      {/* ========================== FOOTNOTE ======================== */}
      <section className="page" style={{ paddingTop: 56 }}>
        <div className="liz-trust">
          <span className="t-sm" style={{ color: 'var(--text-2)' }}>
            <strong style={{ color: 'var(--text)' }}>{coverage.observations.toLocaleString()}</strong>{' '}
            real prices collected, updated as they change. Where we do not have a price, we say so
            rather than guess.
          </span>
        </div>
      </section>
    </>
  )
}
