import Image from 'next/image'
import Link from 'next/link'
import { dataCoverage, priceMovers } from '@/lib/db/queries'
import { rankCitiesByCost, REFERENCE_HOUSEHOLD } from '@/lib/calc/cities'
import { essentialsCost } from '@/lib/calc/essentials'
import { adviseElectricity } from '@/lib/calc/electricity'
import { formatRange } from '@/lib/calc/range'
import { fmtMoney, unitName } from '@/lib/format'
import { Button, Icon, SectionHeader } from '@/components/ui'
import { Trend } from '@/components/data'
import { productKeyFor } from '@/lib/taxonomy/product-images'
import { CityCard } from '@/components/home/ImageCard'

export const revalidate = 300

/**
 * The front door.
 *
 * This page had drifted into a catalogue — category tiles with counts, a
 * movers grid, the number of observations as the headline fact — so a
 * first-time visitor read it as "a place to check Zimbabwe prices". The
 * product is the opposite: tell it how you live and it works out the
 * month.
 *
 * So the sequence is a journey rather than an index. This is Zimbabwe;
 * this could be your life; people live differently; cities differ; here
 * is what shapes a month; things change; let us work out your number; and
 * only at the end, quietly, what the answers are built from.
 *
 * Photographs carry it. They are real Zimbabwean places under licences
 * that permit reuse, stored in the repository rather than hotlinked, and
 * credited at /credits.
 */

/*
 * Scenarios and drivers wear icons, not photographs.
 *
 * A stock photograph of a family is a photograph of somebody else's
 * family, and the ones we could license freely kept saying the wrong
 * thing — a field school standing in for "student", a dam wall for "power
 * and water". An icon claims nothing it cannot deliver. Photographs stay
 * where they are actually true: the cities, which are those cities.
 */
const SCENARIOS = [
  { label: 'Moving back to Zimbabwe', sub: 'Work out the month before you land', href: '/plan?household=2:0&lifestyle=balanced&step=city', icon: 'public' },
  { label: 'Young professional', sub: 'One adult, renting', href: '/plan?household=1:0&lifestyle=balanced&step=city', icon: 'apparel' },
  { label: 'Family with children', sub: 'Two adults, two children', href: '/plan?household=2:2&lifestyle=balanced&step=city', icon: 'group' },
  { label: 'Student', sub: 'Shared, minimal', href: '/plan?household=1:0&lifestyle=essential&step=city', icon: 'school' },
  { label: 'Retiring here', sub: 'Quieter, comfortable', href: '/plan?household=2:0&lifestyle=premium&step=city', icon: 'chair' },
  { label: 'Harare or Bulawayo?', sub: 'Same life, different city', href: '/compare', icon: 'compare_arrows' },
]

/** What a month is actually made of, as parts of a life. */
const DRIVERS = [
  { label: 'Housing', sub: 'Rent, and where you choose to live', href: '/cost-of-living/housing', icon: 'home_work' },
  { label: 'Food', sub: 'What your household eats in a month', href: '/cost-of-living/food-produce', icon: 'shopping_basket' },
  { label: 'Getting around', sub: 'Fares, fuel and running a car', href: '/cost-of-living/fuel', icon: 'directions_bus' },
  { label: 'Power and water', sub: 'What it costs to keep the lights on', href: '/cost-of-living/electricity', icon: 'bolt' },
]

/** One photograph per city, so the row is places rather than rows. */
const CITY_IMAGE: Record<string, { src: string; alt: string }> = {
  'harare-city': { src: '/images/home/cities/harare.webp', alt: 'Harare' },
  'bulawayo-city': { src: '/images/home/cities/bulawayo.webp', alt: 'Bulawayo' },
  'mutare': { src: '/images/home/cities/mutare.webp', alt: 'Mutare' },
  'gweru': { src: '/images/home/cities/gweru.webp', alt: 'Gweru' },
  'masvingo-city': { src: '/images/home/cities/masvingo.webp', alt: 'Masvingo' },
  'victoria-falls': { src: '/images/home/cities/victoria-falls.webp', alt: 'Victoria Falls' },
  'kwekwe': { src: '/images/home/cities/kwekwe.webp', alt: 'Kwekwe' },
  'chinhoyi': { src: '/images/home/cities/chinhoyi.webp', alt: 'Chinhoyi' },
  'kadoma': { src: '/images/home/cities/kadoma.webp', alt: 'Kadoma' },
  'chitungwiza': { src: '/images/home/cities/chitungwiza.webp', alt: 'Chitungwiza' },
}

const ASK_PROMPTS = [
  'Can a family of four live on US$1,500 a month?',
  'How much should I budget for food?',
  'Is Bulawayo cheaper than Harare for my life?',
  'What would running a car cost me each month?',
]

const money = (v: number) => `US$${Math.round(v).toLocaleString()}`
const bare = (v: number) => Math.round(v).toLocaleString()

export default async function Home() {
  const coverage = await dataCoverage()
  const { ranked } = await rankCitiesByCost()
  /* A catalogue of ten thousand lines throws up movers nobody budgets
     around — a gin, a bag of crisps, a novelty cup. The row only carries
     things the picture rules recognise as household goods. */
  const movers = (await priceMovers(40))
    .filter((m) => Math.abs(m.changePct) >= 1 && productKeyFor(m.name) !== 'groceries')
    .slice(0, 6)
  const people = REFERENCE_HOUSEHOLD.adults + REFERENCE_HOUSEHOLD.children

  /* Two figures the page leads with, both computed from current prices
     rather than written into the copy. If either cannot be priced today
     its band simply does not render — better a shorter page than a
     confident number with nothing behind it. */
  const essentials = await essentialsCost(REFERENCE_HOUSEHOLD.adults, REFERENCE_HOUSEHOLD.children)
  const basket =
    essentials && essentials.total > 0
      ? { low: essentials.total * 0.85, high: essentials.total * 1.2 }
      : null

  /* What a typical Zimbabwean home actually runs, priced through the real
     tariff — rather than a round number of units nobody recognises. */
  const TYPICAL_HOME = [
    { id: 'fridge' as const, hoursPerDay: 24 },
    { id: 'lights' as const, hoursPerDay: 9 },
    { id: 'tv' as const, hoursPerDay: 4 },
    { id: 'kettle' as const, hoursPerDay: 0.5 },
    { id: 'stove' as const, hoursPerDay: 1.5 },
    { id: 'iron' as const, hoursPerDay: 0.3 },
  ]
  const typicalPower = await adviseElectricity(TYPICAL_HOME, 2, 2)
  const power = typicalPower.usd > 0 ? typicalPower : null

  return (
    <>
      {/* ===================== 1. THIS IS ZIMBABWE ==================== */}
      <section className="liz-vhero">
        <div className="liz-vhero__img">
          <Image
            src="/images/home/hero/harare-skyline.webp"
            alt="The centre of Harare"
            fill
            priority
            sizes="100vw"
          />
        </div>
        <div className="liz-vhero__scrim" aria-hidden="true" />

        <div className="page liz-vhero__inner">
          <div className="liz-vhero__copy anim-rise">
            <h1 className="t-display">Know what life in Zimbabwe will really cost you.</h1>
            <p className="t-body liz-vhero__sub">
              Rent, food, transport, electricity and everyday costs — worked out for your city,
              your household and the way you actually live.
            </p>

            <div className="liz-vhero__prompt">
              <span className="liz-vhero__label">Tell us about your life</span>
              <form method="get" action="/ask" className="liz-vhero__box">
                <input
                  type="search"
                  name="q"
                  placeholder="I'm moving to Bulawayo with my wife and two children…"
                  aria-label="Describe your move"
                />
                <Button type="submit" variant="filled" icon="auto_awesome">Ask</Button>
              </form>
            </div>

            <div className="liz-vhero__actions">
              <Button href="/plan" variant="filled" size="lg" icon="tune">
                Open the Simulator
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ================ 2. PEOPLE LIVE DIFFERENTLY ================== */}
      <section className="page" style={{ paddingTop: 48 }}>
        <SectionHeader
          title="Start with a situation like yours"
          subtitle="Each one opens the planner with that household already filled in."
        />
        <div className="liz-grid-tiles">
          {SCENARIOS.map((s) => (
            <Link key={s.label} href={s.href} className="liz-tile">
              <span className="liz-tile__icon" aria-hidden><Icon name={s.icon} size={22} /></span>
              <span className="liz-tile__title">{s.label}</span>
              <span className="liz-tile__sub">{s.sub}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* =================== 3. CITIES ARE DIFFERENT ================== */}
      {ranked.length > 0 && (
        <section className="page" style={{ paddingTop: 52 }}>
          <SectionHeader
            title="Life looks different from city to city"
            subtitle={`What the same household — ${people} people, rent included — could spend in each.`}
            action="Compare cities"
            actionHref="/compare"
          />
          <div className="liz-rail">
            {ranked.map((c) => {
              const img = CITY_IMAGE[c.cityId]
              if (!img) return null
              return (
                <CityCard
                  key={c.cityId}
                  href={`/plan?cityId=${c.cityId}&household=2:2&step=area`}
                  src={img.src}
                  alt={img.alt}
                  name={c.name}
                  cost={`${formatRange(c.range, money, bare)} a month`}
                />
              )
            })}
          </div>
        </section>
      )}

      {/* ============ 3b. THE BASIC NEEDS BASKET, FEATURED ============ */}
      {basket && (
        <section className="page" style={{ paddingTop: 52 }}>
          <div className="liz-band">
            <span className="liz-band__eyebrow">The basic needs basket</span>
            <h2 className="liz-band__title">What a household has to buy before anything else</h2>
            <p className="liz-band__figure num">
              {fmtMoney(basket.low, 'USD')} – {fmtMoney(basket.high, 'USD')}
              <span className="t-sm" style={{ color: 'var(--text-3)', fontWeight: 500, marginLeft: 8 }}>a month</span>
            </p>
            <p className="liz-band__note">
              Mealie-meal, bread, cooking oil, soap and washing powder for two adults and two
              children — priced from what the shops are charging now, not a survey average.
            </p>
            <div>
              <Button href="/products" variant="filled" trailingIcon="arrow_forward">
                See what things cost
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* ============= 4. LIFE HAS DIFFERENT COST DRIVERS ============= */}
      <section className="page" style={{ paddingTop: 52 }}>
        <SectionHeader
          title="What will shape your monthly budget?"
          subtitle="The parts of a month that move the total most."
        />
        <div className="liz-grid-tiles">
          {DRIVERS.map((d) => (
            <Link key={d.label} href={d.href} className="liz-tile">
              <span className="liz-tile__icon" aria-hidden><Icon name={d.icon} size={22} /></span>
              <span className="liz-tile__title">{d.label}</span>
              <span className="liz-tile__sub">{d.sub}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* ====================== 5. THINGS CHANGE ====================== */}
      {movers.length > 0 && (
        <section className="page" style={{ paddingTop: 52 }}>
          <SectionHeader
            title="What's changing"
            subtitle="Recent moves — and what they could mean for you."
            action="All trends"
            actionHref="/trends"
          />
          <div className="liz-grid-tiles">
            {movers.map((m) => (
              <Link key={m.itemId} href={`/plan?step=city`} className="liz-icard">
                <span className="liz-icard__body" style={{ padding: '16px 16px 18px' }}>
                  <span style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                    <span className="liz-icard__title clamp-2">{m.name}</span>
                    <Trend pct={m.changePct} />
                  </span>
                  <span className="t-metric-sm num" style={{ marginTop: 8 }}>
                    {fmtMoney(m.current, m.currency)}
                    {m.unit && (
                      <span className="t-xs" style={{ color: 'var(--text-3)', marginLeft: 4 }}>
                        /{unitName(m.unit)}
                      </span>
                    )}
                  </span>
                  <span className="liz-icard__go">
                    What this means for me <Icon name="arrow_forward" size={15} />
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* =============== 6. LET US WORK OUT YOUR NUMBER =============== */}
      <section className="page" style={{ paddingTop: 56 }}>
        <div className="liz-panel">
          <div className="liz-panel__img">
            <Image
              src="/images/home/lifestyle/housing.webp"
              alt="A home in Zimbabwe"
              fill
              loading="lazy"
              sizes="(max-width: 1240px) 100vw, 1240px"
            />
          </div>
          <div className="liz-panel__scrim" aria-hidden="true" />
          <div className="liz-panel__body">
            <h2 className="t-h2">See your number.</h2>
            <p className="t-body">
              Tell us where you live, who you live with and how you live. We build the month from
              current Zimbabwean prices — and show you what would change it.
            </p>
            <div style={{ marginTop: 18 }}>
              <Button href="/plan" variant="filled" size="lg" trailingIcon="arrow_forward">
                Open the Simulator
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ============================ 7. ASK ========================== */}
      <section className="page" style={{ paddingTop: 52 }}>
        <SectionHeader title="Have a question about life in Zimbabwe?" />
        <p className="t-body" style={{ color: 'var(--text-2)', maxWidth: '56ch' }}>
          Ask in your own words. Answers come from the prices we hold — and where we do not have
          something, it says so instead of guessing.
        </p>
        <div className="liz-prompts">
          {ASK_PROMPTS.map((q) => (
            <Link key={q} href={`/ask?q=${encodeURIComponent(q)}`} className="liz-prompt">
              {q}
            </Link>
          ))}
        </div>
      </section>

      {/* ================= 8. WHAT IT IS BUILT FROM =================== */}
      {power && (
        <section className="page" style={{ paddingTop: 52 }}>
          <div className="liz-band">
            <span className="liz-band__eyebrow">What a normal home pays ZESA</span>
            <h2 className="liz-band__title">A fridge, lights, a TV, a kettle and a stove</h2>
            <p className="liz-band__figure num">
              {fmtMoney(power.usd, 'USD')}
              <span className="t-sm" style={{ color: 'var(--text-3)', fontWeight: 500, marginLeft: 8 }}>
                a month
              </span>
            </p>
            <p className="liz-band__note">
              About {power.kwh} units for a family of four, worked out on the current tariff band
              by band{power.zwg != null ? ` — ${fmtMoney(power.zwg, 'ZWG')} at the government rate` : ''}.
              A geyser would roughly double it. Put in your own appliances and hours to see yours.
            </p>
            <div>
              <Button href="/calculators/electricity" variant="filled" trailingIcon="arrow_forward">
                Plan my electricity budget
              </Button>
            </div>
          </div>
        </section>
      )}

      <section className="page" style={{ paddingTop: 52 }}>
        <SectionHeader title="Built from real Zimbabwe data" />
        <p className="t-body" style={{ color: 'var(--text-2)', maxWidth: '58ch' }}>
          Official statistics give us the foundation. Prices people actually meet in the shops
          keep it honest.
        </p>
        <div className="liz-foundation">
          <span className="liz-foundation__tag">ZIMSTAT</span>
          <span className="liz-foundation__tag">Community</span>
        </div>
        <p className="t-sm" style={{ color: 'var(--text-3)', marginTop: 14 }}>

        </p>
      </section>

      {/* ===================== 9. HELP KEEP IT TRUE =================== */}
      <section className="page" style={{ paddingTop: 40, paddingBottom: 8 }}>
        <div className="liz-panel" style={{ minHeight: 240 }}>
          <div className="liz-panel__img">
            <Image
              src="/images/home/lifestyle/market.webp"
              alt="Grains for sale at a Zimbabwean market"
              fill
              loading="lazy"
              sizes="(max-width: 1240px) 100vw, 1240px"
            />
          </div>
          <div className="liz-panel__scrim" aria-hidden="true" />
          <div className="liz-panel__body">
            <h3 className="t-h3">Seen a price recently?</h3>
            <p className="t-body">
              Help keep the picture of Zimbabwe current. It takes a minute and no account.
            </p>
            <div style={{ marginTop: 16 }}>
              <Button href="/contribute" variant="filled" trailingIcon="arrow_forward">
                Share a price
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
