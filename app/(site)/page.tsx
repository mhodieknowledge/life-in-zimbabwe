import { cookies } from 'next/headers'
import Image from 'next/image'
import Link from 'next/link'
import { type BudgetProfile, type Lifestyle } from '@/lib/calc/budget'
import { REFERENCE_HOUSEHOLD } from '@/lib/calc/cities'
import { basketImpact } from '@/lib/calc/basket-impact'
import {
  homeCities, homeMovers, homeCoverage,
  homeShopping, homePower, homeBudget,
} from '@/lib/home-data'
import { fmtMoney } from '@/lib/format'
import { SITUATION_COOKIE, parseSituation, budgetProfileFor, planHref, householdLine } from '@/lib/situation'
import { Button, Icon, SectionHeader } from '@/components/ui'
import { Hero } from '@/components/home/Hero'
import { MonthlyPicture, PictureSwitcher, type PictureMode } from '@/components/home/MonthlyPicture'
import { BudgetStarter } from '@/components/home/BudgetStarter'
import { PriceChange } from '@/components/home/PriceChange'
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

/* ------------------------------------------------------------------ */
/* The questions people actually arrive with                           */
/* ------------------------------------------------------------------ */

/**
 * The four lines that move a household total more than the rest put
 * together, each linking to the evidence behind it.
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
    /* The shelf, where a price can become a basket and then a budget. */
    href: '/products',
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

/**
 * The journeys that are not a budget.
 *
 * Two of the four cards that stood here opened the planner with a
 * household pre-answered, which is what the form above them now does
 * properly and with the reader's own city. What is left is the three
 * other reasons somebody arrives, each landing on a page already able
 * to answer it rather than on a heading over a dead end.
 */
const INTENTS = [
  {
    label: 'Compare two cities',
    sub: 'The same household, priced in each, line by line.',
    href: '/compare',
    icon: 'compare_arrows',
  },
  {
    label: 'Find what something costs',
    sub: 'Prices as the shops are charging them, with dates.',
    href: '/products',
    icon: 'storefront',
  },
  {
    label: 'Ask a question',
    sub: 'Answered from what we hold, or told it is not held.',
    href: '/ask',
    icon: 'auto_awesome',
  },
]

/* ------------------------------------------------------------------ */
/* Lives like yours                                                    */

/* ------------------------------------------------------------------ */
/* What a month is made of                                             */
/* ------------------------------------------------------------------ */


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


export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams

  /* ---------------------------------------------------------------- */
  /* Whose month are we showing?                                       */
  /* ---------------------------------------------------------------- */

  const jar = await cookies()
  const remembered = parseSituation(jar.get(SITUATION_COOKIE)?.value)

  const cities = await homeCities()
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

  const budget = cityId ? await homeBudget(profile) : null

  /* The month they told us about, when they are looking at a what-if.
   *
   * The page already knew the difference between "your situation" and
   * "a what-if" and labelled them differently, which was most of the
   * work. What it did not do was answer the question a what-if is: the
   * reader changed the city and got a second standalone total, leaving
   * them to hold the first one in their head and subtract. The
   * comparison is the point, so the baseline is priced too — through
   * the same cache, so it is usually free — and stated as a difference. */
  const baseline =
    mode === 'whatif' && knownRemembered
      ? await homeBudget(budgetProfileFor(knownRemembered))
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
  const movers = (await homeMovers())
    .filter((m) => Math.abs(m.changePct) >= 1)
    .filter((m) => m.essential || productKeyFor(m.name) !== 'groceries')
    .sort((a, b) => {
      const ia = basketImpact(a, adults, children) ? 1 : 0
      const ib = basketImpact(b, adults, children) ? 1 : 0
      if (ia !== ib) return ib - ia
      return Math.abs(b.changePct) - Math.abs(a.changePct)
    })
    .slice(0, 6)

  const basics = await homeShopping(REFERENCE_HOUSEHOLD.adults, REFERENCE_HOUSEHOLD.children)
  const power = await homePower()

  /* The city rail that stood here is gone.
     It showed ten photographed cities with a rent band under each and a
     paragraph explaining that the order was not a ranking, that rent was
     the only line that differed, and that the band was compiled rather
     than observed. Three disclaimers is what a section looks like when
     it cannot honestly do the job it is shaped for. /compare now asks
     the reader which two cities they mean and answers properly, so this
     was a worse version of a page one link away. */

  const coverage = await homeCoverage()
  const hasOfficial = coverage.officialStatistics > 0

  return (
    <>
      {/* ==================== 1. THIS IS ZIMBABWE ==================== */}
      {/* `/plan` with no parameters opens on the first question, so the
          hero's call to action needs none — and a bare path is what a
          reader sees when they hover it. */}
      {/* The call to action points at the form immediately below rather
          than at the planner's first question. "Tell us about your life"
          used to open a nine-screen wizard; the four answers that matter
          are now on this page, so the button scrolls to them instead of
          navigating away from the thing it is asking for. */}
      <Hero
        ctaHref={knownRemembered ? '#your-month' : '#start'}
        ctaLabel={knownRemembered ? 'See your month' : 'Work out my costs'}
      />

      {/* ==================== 2. START HERE ========================== */}
      {/* This replaces two sections that were doing the same job badly.
          A row of intent cards and a rail of scenario cards were both
          ways of being sent somewhere else to begin, and between them
          the page offered no way of beginning on it. The form below is
          the beginning; the three links under it are the journeys that
          are not a budget. */}
      <section className="page liz-sec" id="start">
        <SectionHeader
          title="Start with your situation"
          subtitle="Four answers and we will work out a month from the prices we actually hold."
        />
        <BudgetStarter
          cities={cities.map((c) => ({ id: c.id, name: c.name }))}
          defaults={
            knownRemembered
              ? {
                  cityId: knownRemembered.cityId,
                  household: `${knownRemembered.adults}:${knownRemembered.children}`,
                  housingMonthly: knownRemembered.housingMonthly ?? undefined,
                }
              : undefined
          }
        />

        <div className="liz-elsewhere">
          {INTENTS.map((i) => (
            <Link key={i.label} href={i.href} className="liz-elsewhere__link">
              <Icon name={i.icon} size={17} aria-hidden />
              <span>
                <strong>{i.label}</strong>
                <em>{i.sub}</em>
              </span>
              <Icon name="chevron_right" size={16} aria-hidden />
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
            baseline={
              baseline && cityId !== knownRemembered?.cityId
                ? {
                    total: baseline.total,
                    label: cityById.get(knownRemembered!.cityId)?.name ?? 'your city',
                  }
                : baseline
                  ? { total: baseline.total, label: 'the household you told us about' }
                  : undefined
            }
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

      {/* ==================== 4. WHAT THINGS COST =================== */}
      {/* Two sections used to stand here. "What does a month look like"
          offered four category doorways; "The month's shopping" gave a
          real basket figure and then offered the same doorway to
          /products. They were one answer to one question split across
          two headings and two scroll-lengths, so they are one section
          with the figure leading and the doorways under it. */}
      <section className="page liz-sec">
        <SectionHeader
          title="What things cost"
          subtitle="Collected from what shops are charging, with the date on every figure."
        />

        {basics && (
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
              <span className="liz-shop__eyebrow">A month&rsquo;s everyday shopping</span>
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
                  Build your own basket
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="liz-parts" style={{ marginTop: basics ? 26 : 0 }}>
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

      {/* ============ 6. WHERE THE NUMBERS COME FROM ================ */}
      {/* Three sections stood here: a row of Ask prompts, a paragraph
          about sources with two tags under it, and a photographed panel
          asking for contributions. They are one argument — this is
          evidence, here is how much of it there is, here is how it gets
          better — so they are one section. */}
      <section className="page liz-sec">
        <SectionHeader
          title="Where the numbers come from"
          subtitle="Official statistics for the foundation, collected shop prices to keep it current, and community reports for what neither reaches."
        />

        <div className="liz-evidence">
          <div className="liz-evidence__figures">
            <div className="liz-evidence__stat">
              <span className="liz-evidence__n num">{coverage.currentObservations.toLocaleString()}</span>
              <span className="liz-evidence__k">prices in the current currency era</span>
            </div>
            {hasOfficial && (
              <div className="liz-evidence__stat">
                <span className="liz-evidence__n num">{coverage.officialStatistics.toLocaleString()}</span>
                <span className="liz-evidence__k">official statistics</span>
              </div>
            )}
            {coverage.latest && (
              <div className="liz-evidence__stat">
                <span className="liz-evidence__n">
                  {new Date(coverage.latest).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                </span>
                <span className="liz-evidence__k">most recent collection</span>
              </div>
            )}
          </div>

          <p className="t-sm" style={{ color: 'var(--text-2)', maxWidth: '60ch' }}>
            Every figure on this site carries where it came from and when. Where we hold nothing, the
            page says so rather than estimating — a missing rent is a missing rent, not a zero.{' '}
            <Link href="/data">See the evidence</Link> or{' '}
            <Link href="/about">read how it is collected</Link>.
          </p>

          <div className="liz-evidence__actions">
            <Button href="/contribute" variant="filled" trailingIcon="arrow_forward">
              Report a price you paid
            </Button>
            <Button href="/ask" variant="text" icon="auto_awesome">
              Ask a question instead
            </Button>
          </div>
        </div>
      </section>

    </>
  )
}
