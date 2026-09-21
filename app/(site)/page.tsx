import { cookies } from 'next/headers'
import Image from 'next/image'
import Link from 'next/link'
import { dataCoverage, priceMovers, locations, observationCountsByLocation } from '@/lib/db/queries'
import { computeBudget, type BudgetProfile, type Lifestyle } from '@/lib/calc/budget'
import { rankCitiesByCost, REFERENCE_HOUSEHOLD } from '@/lib/calc/cities'
import { essentialsCost } from '@/lib/calc/essentials'
import { foodBasketCost } from '@/lib/calc/basket'
import { adviseElectricity } from '@/lib/calc/electricity'
import { basketImpact } from '@/lib/calc/basket-impact'
import { formatRange } from '@/lib/calc/range'
import { memo } from '@/lib/db/reference'
import { fmtMoney } from '@/lib/format'
import { SITUATION_COOKIE, parseSituation, budgetProfileFor, planHref, householdLine } from '@/lib/situation'
import { Button, Icon, SectionHeader } from '@/components/ui'
import { Hero } from '@/components/home/Hero'
import { MonthlyPicture, PictureSwitcher, type PictureMode } from '@/components/home/MonthlyPicture'
import { PriceChange } from '@/components/home/PriceChange'
import { ImageCard } from '@/components/home/ImageCard'
import { productKeyFor } from '@/lib/taxonomy/product-images'

/**
 * The front door.
 *
 * The page is one argument, in order: this is Zimbabwe; tell us which
 * question you arrived with; here is a month worked out; here are lives
 * like yours; here is what a month is made of; here is what has moved
 * and whether it touches you; here is where you might live; ask us
 * anything; here is where the numbers come from; help keep them true.
 *
 * What it is not is an index of features. Every figure below is produced
 * by the same engine the planner runs — nothing on this page is written
 * into the copy, and any section whose data is missing does not render
 * rather than rendering a plausible number.
 *
 * Photographs carry the argument. They are real Zimbabwean places under
 * licences that permit reuse, stored in the repository rather than
 * hotlinked, and credited at /credits.
 */

export const dynamic = 'force-dynamic'

type SP = Record<string, string | string[] | undefined>

const one = (sp: SP, k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))

const money = (v: number) => `US$${Math.round(v).toLocaleString()}`
const bare = (v: number) => Math.round(v).toLocaleString()

/* ------------------------------------------------------------------ */
/* The questions people actually arrive with                           */
/* ------------------------------------------------------------------ */

/**
 * Intent routing.
 *
 * Each one lands on something that exists and is already able to answer
 * it — a planner step with the household filled in, the city comparison,
 * the price catalogue. None of them is a heading over a dead end.
 */
const INTENTS = [
  {
    label: 'I am moving to Zimbabwe',
    sub: 'Work out the month before you land.',
    href: '/plan?lifestyle=balanced&step=city',
    icon: 'public',
  },
  {
    label: 'I am planning a household budget',
    sub: 'What two adults and two children really spend.',
    href: '/plan?household=2:2&lifestyle=essential&step=city',
    icon: 'savings',
  },
  {
    label: 'I am choosing between cities',
    sub: 'The same life, priced in each one.',
    href: '/compare',
    icon: 'compare_arrows',
  },
  {
    label: 'I just want to know what things cost',
    sub: 'Prices as the shops are charging them.',
    href: '/products',
    icon: 'storefront',
  },
]

/* ------------------------------------------------------------------ */
/* Lives like yours                                                    */
/* ------------------------------------------------------------------ */

/**
 * Scenario cards.
 *
 * Each opens the planner with that household already answered, so the
 * card is a shortcut into the real flow rather than a marketing tile.
 * The photographs are of places, not of people standing in for a
 * stranger's family: a card headed "Family with children" over a
 * Zimbabwean school claims only that school is part of what a family
 * pays for, which is true.
 */
const SCENARIOS = [
  {
    label: 'Young professional',
    sub: 'See what your month could look like in Harare.',
    href: '/plan?household=1:0&lifestyle=balanced&step=city',
    src: '/images/home/scenarios/professional.webp',
    alt: 'First Street, the pedestrian mall in central Harare',
  },
  {
    label: 'Family with children',
    sub: 'Build a realistic picture of household costs.',
    href: '/plan?household=2:2&lifestyle=essential&step=city',
    src: '/images/home/scenarios/family.webp',
    alt: 'A Zimbabwean school under the national flag',
  },
  {
    label: 'Moving back to Zimbabwe',
    sub: 'Know the numbers before you arrive.',
    href: '/plan?household=2:0&lifestyle=balanced&step=city',
    src: '/images/home/scenarios/arrival.webp',
    alt: 'Coaches at Harare Roadport, where cross-border buses arrive',
  },
  {
    label: 'Student',
    sub: 'Shared rent, a small shop, a fare to class.',
    href: '/plan?household=1:0&lifestyle=essential&step=city',
    src: '/images/home/scenarios/student.webp',
    alt: 'A tree-lined avenue in Harare',
  },
  {
    label: 'Retiring here',
    sub: 'Quieter, with room for the things you keep.',
    href: '/plan?household=2:0&lifestyle=premium&step=city',
    src: '/images/home/scenarios/retire.webp',
    alt: 'Bulawayo City Hall behind palms and flowerbeds',
  },
  {
    label: 'Harare or Bulawayo?',
    sub: 'The same life, side by side.',
    href: '/compare',
    src: '/images/home/scenarios/two-cities.webp',
    alt: 'Ninth Avenue in Bulawayo at dusk',
  },
]

/* ------------------------------------------------------------------ */
/* What a month is made of                                             */
/* ------------------------------------------------------------------ */

/**
 * The parts of a month, in human terms.
 *
 * Icons rather than photographs here on purpose. These sit at tile size
 * beside a category name, where a photograph is read as a claim about
 * the category, and the freely-licensed Zimbabwean photography that
 * exists for "power and water" is a picture of a dam wall — true about
 * the country, useless about your bill.
 */
const PARTS = [
  {
    label: 'Housing',
    sub: 'What you will need for the place you call home.',
    href: '/cost-of-living/housing',
    icon: 'home_work',
  },
  {
    label: 'Food',
    sub: 'What feeding your household actually looks like.',
    href: '/cost-of-living/food-produce',
    icon: 'shopping_basket',
  },
  {
    label: 'Getting around',
    sub: 'Getting to work, to school and everywhere else.',
    href: '/cost-of-living/fuel',
    icon: 'directions_bus',
  },
  {
    label: 'Power and water',
    sub: 'The utilities that keep everyday life running.',
    href: '/cost-of-living/electricity',
    icon: 'bolt',
  },
]

const ASK_PROMPTS = [
  'Can a family of four live on US$1,500 a month?',
  'How much should I budget for food?',
  'Is Bulawayo cheaper than Harare for my situation?',
  'What would running a car cost me each month?',
]

/** How the three lifestyle presets read in a sentence about a household. */
const LIFESTYLE_LINE: Record<Lifestyle, string> = {
  essential: 'covering the basics',
  balanced: 'comfortable without extravagance',
  premium: 'more space, more convenience',
}

/** Household shapes the demonstration can be switched between. */
const HOUSEHOLDS = [
  { value: '1:0', label: 'One adult', adults: 1, children: 0 },
  { value: '2:0', label: 'A couple', adults: 2, children: 0 },
  { value: '2:2', label: 'Family of four', adults: 2, children: 2 },
]

/** A typical Zimbabwean home, priced through the real tariff band by band. */
const TYPICAL_HOME = [
  { id: 'fridge' as const, hoursPerDay: 24 },
  { id: 'lights' as const, hoursPerDay: 9 },
  { id: 'tv' as const, hoursPerDay: 4 },
  { id: 'kettle' as const, hoursPerDay: 0.5 },
  { id: 'stove' as const, hoursPerDay: 1.5 },
  { id: 'iron' as const, hoursPerDay: 0.3 },
]

/**
 * Photographs we hold for a city.
 *
 * Keyed by the photograph's own name rather than by location id, because
 * the ids are not uniform — three of the ten carry a `-city` suffix and
 * seven do not, which is exactly the kind of thing a hand-written map
 * gets wrong silently. A city with no photograph is left out of the row
 * rather than rendered as a grey box.
 */
const CITY_PHOTOS = new Set([
  'harare', 'bulawayo', 'mutare', 'gweru', 'masvingo',
  'kwekwe', 'chinhoyi', 'kadoma', 'chitungwiza', 'victoria-falls',
])

function cityPhoto(cityId: string): string | null {
  const name = cityId.replace(/-city$/, '')
  return CITY_PHOTOS.has(name) ? `/images/home/cities/${name}.webp` : null
}

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams

  /* ---------------------------------------------------------------- */
  /* Whose month are we showing?                                       */
  /* ---------------------------------------------------------------- */

  const jar = await cookies()
  const remembered = parseSituation(jar.get(SITUATION_COOKIE)?.value)

  const cities = (await locations('city')).filter((c) => c.isMajor)
  const cityById = new Map(cities.map((c) => [c.id, c]))

  /* A remembered city that no longer exists — a rename, a reseed —
     degrades to the default rather than pricing nothing. */
  const knownRemembered = remembered && cityById.has(remembered.cityId) ? remembered : null

  /* The two questions the demonstration can be switched on. A query
     parameter beats the cookie, because it is the reader's most recent
     statement about themselves. */
  const askedCity = one(sp, 'city')
  const askedHousehold = one(sp, 'household')

  const shapeFromQuery = HOUSEHOLDS.find((h) => h.value === askedHousehold) ?? null

  const cityId =
    (askedCity && cityById.has(askedCity) ? askedCity : null) ??
    knownRemembered?.cityId ??
    (cityById.has('harare-city') ? 'harare-city' : cities[0]?.id)

  const adults = shapeFromQuery?.adults ?? knownRemembered?.adults ?? REFERENCE_HOUSEHOLD.adults
  const children = shapeFromQuery?.children ?? knownRemembered?.children ?? REFERENCE_HOUSEHOLD.children
  const lifestyle: Lifestyle = knownRemembered?.lifestyle ?? REFERENCE_HOUSEHOLD.lifestyle

  /* Switching the demonstration says nothing about the reader, so it
     never promotes an example into "your month". Once we do know them,
     changing a chip is a what-if on their own situation rather than a
     restatement of it — and the rent they told us belongs only to the
     city they told us about. */
  const switched = Boolean((askedCity && askedCity !== knownRemembered?.cityId) || shapeFromQuery)
  const mode: PictureMode = !knownRemembered ? 'example' : switched ? 'whatif' : 'yours'

  /* A suburb and a rent belong to the city they were given for. Carrying
     Hillside and its US$450 into a what-if about Harare would price a
     Bulawayo suburb in the wrong city, so they are dropped — from the
     calculation and from the link out of it. */
  const keepsHome = Boolean(knownRemembered && cityId === knownRemembered.cityId)

  const situationForLink = knownRemembered
    ? {
        ...knownRemembered,
        cityId: cityId ?? knownRemembered.cityId,
        adults,
        children,
        ...(keepsHome ? {} : { suburbId: null, housingMonthly: null }),
      }
    : null

  const profile: BudgetProfile = situationForLink
    ? budgetProfileFor(situationForLink)
    : { cityId: cityId ?? '', adults, children, lifestyle }

  /* Memoised so that two readers in the same half-minute asking for the
     same city and household share one pass through the engine. The TTL
     is the reference layer's, which is short enough that a collector run
     shows up almost immediately. */
  const budget = cityId
    ? await memo(
        `home-budget:${cityId}:${adults}:${children}:${lifestyle}:${profile.housingMonthly ?? ''}:${profile.suburbId ?? ''}`,
        () => computeBudget(profile),
      )
    : null

  const cityName = cityId ? cityById.get(cityId)?.name ?? 'Zimbabwe' : 'Zimbabwe'
  const currentShape =
    HOUSEHOLDS.find((h) => h.adults === adults && h.children === children)?.value ?? `${adults}:${children}`

  /* Links that change one answer and keep the other. */
  const switchHref = (next: { city?: string; household?: string }) => {
    const q = new URLSearchParams()
    q.set('city', next.city ?? cityId ?? '')
    q.set('household', next.household ?? currentShape)
    return `/?${q.toString()}#your-month`
  }

  const resumeHref = situationForLink
    ? planHref(situationForLink, keepsHome ? 'result' : 'area')
    : `/plan?cityId=${cityId}&household=${currentShape}&lifestyle=${lifestyle}&step=area`

  /* ---------------------------------------------------------------- */
  /* Everything else on the page                                       */
  /* ---------------------------------------------------------------- */

  /* A catalogue of ten thousand lines throws up movers nobody budgets
     around — a gin, a bag of crisps, a novelty cup. Two filters keep the
     row to things that reach a household.

     The category's own `isEssential` flag does most of the work, and it
     is better than the name-matching this used to rely on: that dropped
     diesel and petrol, which are not groceries by any heuristic and are
     very much a household cost. The product-image key catches the rest —
     an item that resolves to the generic 'groceries' tile is one the
     taxonomy does not recognise, which on this catalogue means an
     import, a novelty or a mis-parsed line.

     Then the ones whose effect on a monthly shop we can actually work
     out come first, because "what does this mean for me" is the whole
     point of the section. */
  const movers = (await priceMovers(40))
    .filter((m) => Math.abs(m.changePct) >= 1)
    .filter((m) => m.essential || productKeyFor(m.name) !== 'groceries')
    .sort((a, b) => {
      const ia = basketImpact(a, adults, children) ? 1 : 0
      const ib = basketImpact(b, adults, children) ? 1 : 0
      if (ia !== ib) return ib - ia
      return Math.abs(b.changePct) - Math.abs(a.changePct)
    })
    .slice(0, 6)

  /* Food plus the cleaning basics, both from prices we actually hold.
     `essentials.total` is the NUMBER OF ITEMS in the basket, not their
     cost — reading it as money is how the front page once came to offer
     a family of four a month of basic needs for US$2.55. */
  const essentials = await essentialsCost(REFERENCE_HOUSEHOLD.adults, REFERENCE_HOUSEHOLD.children)
  const food = await foodBasketCost(REFERENCE_HOUSEHOLD.adults, REFERENCE_HOUSEHOLD.children, 1)
  const basics =
    food && essentials
      ? {
          typical: food.typical + essentials.typical,
          priced: food.priced + essentials.priced,
          of: food.total + essentials.total,
          asOf: food.asOf,
          sources: [...new Set([...food.sources, ...essentials.sources].map((s) => s.name))],
        }
      : null

  const typicalPower = await adviseElectricity(TYPICAL_HOME, 2, 2)
  const power = typicalPower.usd > 0 ? typicalPower : null

  /* Cities we can genuinely price for this household.

     `rankCitiesByCost` returns them cheapest first, which is the right
     answer to "where is it cheapest" and the wrong one to "where should
     I live". A league table invites the reader to read the top of it as
     a recommendation, when the differences between cities are mostly
     rent and rent is the line we hold least evidence for. So the row is
     re-ordered: the city being priced above comes first, then the rest
     in the platform's own city order. Every card still carries its
     figure — the comparison is there, the verdict is not. */
  const { ranked, unpriced } = await rankCitiesByCost({ adults, children, lifestyle })
  const cityOrder = new Map(cities.map((c, i) => [c.id, i]))
  const priced = new Map(ranked.map((c) => [c.cityId, c]))

  /* Every major city appears, priced or not. Dropping the ones we cannot
     price would quietly turn the row into "the cities Life in Zim knows
     about", which is a different and less honest claim than "here is
     what we hold for each place" — and it is the unpriced ones a reader
     most needs told about, because silence reads as no data needed
     rather than no data held. */
  /* How many prices we actually hold tied to each place. This is the
     honest per-city dimension: everything else on a city card comes out
     of a national figure, and a row of ten cards all reading "Food
     US$120–180" would be claiming a comparison nobody measured. */
  const localPrices = await observationCountsByLocation()

  const cityCards = cities
    .filter((c) => cityPhoto(c.id))
    .map((c) => {
      const cost = priced.get(c.id) ?? null
      return {
        id: c.id,
        name: c.name,
        /* Rent is the only line that moves between cities, and the only
           one this section can honestly compare. */
        rent: cost?.rent ?? null,
        observations: localPrices.get(c.id) ?? 0,
        priced: Boolean(cost),
      }
    })
    .sort((a, b) => {
      if (a.id === cityId) return -1
      if (b.id === cityId) return 1
      /* Priced before unpriced, then in the platform's own city order —
         which is by size, not by cost. A league table sorted on price
         would read as a recommendation, and the largest part of the
         difference between these cities is a rent band we compiled
         rather than measured. */
      if (a.priced !== b.priced) return a.priced ? -1 : 1
      return (cityOrder.get(a.id) ?? 99) - (cityOrder.get(b.id) ?? 99)
    })

  const coverage = await dataCoverage()
  const hasOfficial = coverage.officialStatistics > 0

  return (
    <>
      {/* ==================== 1. THIS IS ZIMBABWE ==================== */}
      {/* `/plan` with no parameters opens on the first question, so the
          hero's call to action needs none — and a bare path is what a
          reader sees when they hover it. */}
      <Hero
        ctaHref={knownRemembered ? '#your-month' : '/plan'}
        ctaLabel={knownRemembered ? 'See your month' : 'Tell us about your life'}
      />

      {/* ================ 2. WHAT BRINGS YOU HERE? =================== */}
      <section className="page liz-sec">
        <SectionHeader
          title="What are you trying to figure out?"
          subtitle="Pick the question you arrived with and we will start there."
        />
        <div className="liz-intents">
          {INTENTS.map((i) => (
            <Link key={i.label} href={i.href} className="liz-intent">
              <span className="liz-intent__icon" aria-hidden><Icon name={i.icon} size={22} /></span>
              <span className="liz-intent__title">{i.label}</span>
              <span className="liz-intent__sub">{i.sub}</span>
              <span className="liz-intent__go" aria-hidden><Icon name="arrow_forward" size={16} /></span>
            </Link>
          ))}
        </div>
      </section>

      {/* ================= 3. YOUR LIFE. YOUR NUMBERS. =============== */}
      {budget && (
        <section className="page liz-sec" id="your-month">
          <SectionHeader
            title="Your life. Your numbers."
            subtitle={
              mode === 'yours'
                ? 'Worked out from what you told us, on the prices we hold today.'
                : 'A real household, priced from current data. Change it and watch the month change.'
            }
          />
          <MonthlyPicture
            budget={budget}
            heading={mode === 'yours' ? `Your month in ${cityName}` : `A month in ${cityName}`}
            household={householdLine(adults, children)}
            place={LIFESTYLE_LINE[lifestyle]}
            mode={mode}
            planHref={resumeHref}
            switcher={
              <PictureSwitcher
                cities={cities.slice(0, 4).map((c) => ({ id: c.id, name: c.name }))}
                cityId={cityId ?? ''}
                households={HOUSEHOLDS.map((h) => ({ value: h.value, label: h.label }))}
                household={currentShape}
                hrefFor={switchHref}
              />
            }
          />
        </section>
      )}

      {/* ============== 4. START WITH A LIFE LIKE YOURS ============== */}
      <section className="liz-sec">
        <div className="page">
          <SectionHeader
            title="Start with a life like yours"
            subtitle="Each one opens the planner with that household already answered."
          />
        </div>
        <div className="liz-rail" role="list">
          {SCENARIOS.map((s) => (
            <div role="listitem" key={s.label}>
              <ImageCard
                href={s.href}
                src={s.src}
                alt={s.alt}
                title={s.label}
                sub={s.sub}
                cta="Start here"
              />
            </div>
          ))}
        </div>
      </section>

      {/* ========= 5. WHAT DOES A MONTH IN ZIMBABWE LOOK LIKE? ======= */}
      <section className="page liz-sec">
        <SectionHeader
          title="What does a month in Zimbabwe look like?"
          subtitle="Four things move a household total more than everything else put together."
        />
        <div className="liz-parts">
          {PARTS.map((p) => (
            <Link key={p.label} href={p.href} className="liz-part">
              <span className="liz-part__icon" aria-hidden><Icon name={p.icon} size={22} /></span>
              <span className="liz-part__body">
                <span className="liz-part__title">{p.label}</span>
                <span className="liz-part__sub">{p.sub}</span>
              </span>
              <Icon name="chevron_right" size={18} aria-hidden />
            </Link>
          ))}
        </div>

        {/* Electricity, said the way a person would ask it. The appliance
            calculator keeps every watt of detail; this is the doorway. */}
        {power && (
          <div className="liz-inline-fact">
            <p className="t-body">
              <strong>How much might keeping your home running cost?</strong> A fridge, lights, a
              television, a kettle and a stove in a family home works out at{' '}
              <span className="num">{fmtMoney(power.usd, 'USD')}</span> a month — about {power.kwh}{' '}
              units, priced band by band on the current tariff. A geyser would roughly double it.
            </p>
            <Button href="/calculators/electricity" variant="tonal" size="sm" trailingIcon="arrow_forward">
              Plan my electricity budget
            </Button>
          </div>
        )}
      </section>

      {/* ================== 6. THE MONTH'S SHOPPING ================== */}
      {basics && (
        <section className="page liz-sec">
          <div className="liz-shop">
            <div className="liz-shop__img">
              <Image
                src="/images/home/lifestyle/shopping.webp"
                alt="Shoppers in the outdoor plaza at Bulawayo Centre"
                fill
                loading="lazy"
                sizes="(max-width: 900px) 100vw, 440px"
              />
            </div>
            <div className="liz-shop__body">
              <span className="liz-shop__eyebrow">The month&rsquo;s shopping</span>
              <h2 className="t-h2">What a month&rsquo;s everyday shopping looks like</h2>
              <p className="liz-shop__figure num">
                {money(basics.typical)}
                <span className="liz-shop__per">a month</span>
              </p>
              <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 10 }}>
                Mealie meal, bread, oil, sugar, rice, beans, milk, eggs, vegetables, soap and washing
                powder, for two adults and two children.
              </p>
              <ul className="liz-shop__facts">
                <li>{basics.priced} of {basics.of} items priced from what shops are charging</li>
                {basics.asOf && <li>Most recent price seen {new Date(basics.asOf).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</li>}
                {basics.sources.length > 0 && <li>Source: {basics.sources.slice(0, 2).join(', ')}</li>}
                <li>Rent, school fees and transport are on top of this</li>
              </ul>
              <div style={{ marginTop: 16 }}>
                <Button href="/products" variant="filled" trailingIcon="arrow_forward">
                  See what things cost
                </Button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ===================== 7. WHAT'S CHANGING =================== */}
      {movers.length > 0 && (
        <section className="liz-sec">
          <div className="page">
            <SectionHeader
              title="What's changing"
              subtitle="Individual prices that have moved — and whether the move reaches your household."
              action="All trends"
              actionHref="/trends"
            />
          </div>
          <div className={movers.length > 2 ? 'liz-rail' : 'liz-rail liz-rail--few'} role="list">
            {movers.map((m) => (
              <div role="listitem" key={m.itemId}>
                <PriceChange
                  mover={m}
                  impact={basketImpact(m, adults, children)}
                  impactIsExample={mode === 'example'}
                  href={`/products?q=${encodeURIComponent(m.name)}`}
                />
              </div>
            ))}
          </div>
          <div className="page">
            <p className="t-xs liz-sec__note">
              These are single products moving. That is not inflation — inflation is a basket-wide
              figure measured across the whole economy, and ZIMSTAT&rsquo;s is on the{' '}
              <Link href="/trends">trends page</Link> under its own name.
            </p>
          </div>
        </section>
      )}

      {/* ============== 8. THINKING ABOUT WHERE TO LIVE? ============= */}
      {cityCards.length > 1 && (
        <section className="liz-sec">
          <div className="page">
            <SectionHeader
              title="Thinking about where to live?"
              subtitle={`The same household — ${householdLine(adults, children)} — line by line, in each city.`}
              action="Compare in full"
              actionHref={`/compare?household=${currentShape}&lifestyle=${lifestyle}`}
            />
          </div>
          <div className={cityCards.length > 2 ? 'liz-rail' : 'liz-rail liz-rail--few'} role="list">
            {cityCards.map((c) => (
              <div role="listitem" key={c.id}>
                <Link href={`/plan?cityId=${c.id}&household=${currentShape}&lifestyle=${lifestyle}&step=area`} className="liz-icard">
                  <span className="liz-icard__media liz-citycard__media">
                    <Image
                      src={cityPhoto(c.id) ?? ''}
                      alt={c.name}
                      fill
                      loading="lazy"
                      sizes="(max-width: 900px) 70vw, 300px"
                    />
                    <span className="liz-citycard__overlay">
                      <span className="liz-citycard__name">{c.name}</span>
                      <span className="liz-citycard__cost num">
                        {c.rent
                          ? `Rent ${formatRange(c.rent, money, bare)} a month`
                          : 'No rent band held yet'}
                      </span>
                    </span>
                  </span>
                  <span className="liz-icard__body">
                    <span className="liz-citycard__dims">
                      <span>
                        <em>{c.rent ? 'A compiled reference band, not observed rents' : 'Nothing compiled for this city yet'}</em>
                      </span>
                      <span>
                        <b>
                          {c.observations > 0
                            ? `${c.observations.toLocaleString()} price${c.observations === 1 ? '' : 's'} collected here`
                            : 'No prices tied to this city yet'}
                        </b>
                      </span>
                    </span>
                    <span className="liz-icard__go">
                      Plan for {c.name} <Icon name="arrow_forward" size={15} />
                    </span>
                  </span>
                </Link>
              </div>
            ))}
          </div>
          <div className="page">
            <p className="t-xs liz-sec__note">
              Not a ranking — the order is by size of city, not by cost, and no monthly total is
              shown here. Rent is the only line that genuinely differs between these cities, and
              it is the one thing we cannot observe: property portals do not permit collection, so
              every band above is compiled rather than measured. Food, fares and the tariff are
              national figures, so they would read the same under every photograph.{' '}
              <Link href={`/compare?household=${currentShape}&lifestyle=${lifestyle}`}>The full comparison</Link>{' '}
              has room to put a total next to what it is made of.
              {unpriced.length > 0 && (
                <> We hold no rent band for {unpriced.map((u) => u.name).join(', ')} yet.</>
              )}
            </p>
          </div>
        </section>
      )}

      {/* ========================= 9. ASK =========================== */}
      <section className="page liz-sec">
        <SectionHeader title="Have a question about life in Zimbabwe?" />
        <p className="t-body" style={{ color: 'var(--text-2)', maxWidth: '56ch' }}>
          Ask in your own words. Answers are built from the prices and tariffs we hold, and where we
          do not have something it says so rather than guessing.
        </p>
        <div className="liz-prompts">
          {ASK_PROMPTS.map((q) => (
            <Link key={q} href={`/ask?q=${encodeURIComponent(q)}`} className="liz-prompt">
              {q}
            </Link>
          ))}
        </div>
      </section>

      {/* ==================== 10. WHERE IT COMES FROM =============== */}
      <section className="page liz-sec">
        <SectionHeader title="Real Zimbabwe data, turned into something you can use" />
        <p className="t-body" style={{ color: 'var(--text-2)', maxWidth: '58ch' }}>
          Official statistics give us the foundation. Prices people actually meet in the shops keep
          the picture current. Every figure on this site carries where it came from and when.
        </p>
        <div className="liz-foundation">
          <span className="liz-foundation__tag">ZIMSTAT</span>
          <span className="liz-foundation__tag">Community</span>
        </div>
        {/* Two counts that do not divide into each other. `items` is every
            item ever observed; `currentObservations` is the prices from
            the current currency era. "N prices across M items" would say
            that M items have a current price, which is not what either
            number measures. */}
        <p className="t-sm liz-sec__note">
          {coverage.currentObservations.toLocaleString()} prices collected in the current
          currency era
          {hasOfficial && <>, alongside {coverage.officialStatistics.toLocaleString()} official statistics</>}
          {coverage.latest && <>, most recently on {new Date(coverage.latest).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</>}.{' '}
          <Link href="/data">See the evidence</Link>.
        </p>
      </section>

      {/* =================== 11. HELP KEEP IT TRUE ================== */}
      <section className="page liz-sec" style={{ paddingBottom: 8 }}>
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
            <h2 className="t-h2">Seen a price recently?</h2>
            <p className="t-body">
              Help keep the picture of Zimbabwe current. It takes a minute and no account. Every
              submission is checked before it changes a figure, and stays labelled as a community
              price afterwards.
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
