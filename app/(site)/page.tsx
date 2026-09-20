import Link from 'next/link'
import { dataCoverage } from '@/lib/db/queries'
import { Button, Card, Icon, SectionHeader } from '@/components/ui'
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
  const coverage = await dataCoverage()
  const cityRanking = await rankCitiesByCost()

  return (
    <>
      {/* ============================ HERO ============================ */}
      <section className="liz-hero">
        <div className="page liz-hero__inner liz-hero__inner--single">
          <div className="liz-hero__copy anim-rise">
            <h1 className="t-display">
              What would your life<br />in Zimbabwe cost?
            </h1>

            <p className="t-body" style={{ color: 'var(--text-2)', marginTop: 16, maxWidth: '44ch' }}>
              Tell us where you are going and how you live. We work out the month from real
              Zimbabwean prices.
            </p>

            {/* The primary action. Not a search box beside the real buttons —
                this IS the way in, and it goes to the assistant, which runs
                the same engine the planner does. */}
            <form method="get" action="/ask" className="liz-askbox">
              <input
                className="liz-input liz-askbox__input"
                type="search"
                name="q"
                placeholder="I'm moving to Bulawayo with my wife and two children…"
                aria-label="Describe your move"
              />
              <Button type="submit" variant="filled" icon="auto_awesome">Ask</Button>
            </form>

            <div className="liz-hero__cta">
              <Button href="/plan" variant="filled" size="lg" icon="tune">
                Work out my cost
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
        <SectionHeader title="Or start from a situation like yours" subtitle="Each one opens the planner with that household already filled in." />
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
                <span className="liz-cityrow__go"><Icon name="chevron_right" size={18} /></span>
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
            Powered by <strong style={{ color: 'var(--text)' }}>{coverage.observations.toLocaleString()}</strong>{' '}
            real Zimbabwean prices. Where we do not have one, we say so rather than guess.
            {' '}
            <Link href="/cost-of-living" style={{ color: 'var(--primary)', fontWeight: 600 }}>
              See the prices
            </Link>
          </span>
        </div>
      </section>
    </>
  )
}
