import { homePower, homeEssentials, todaySnapshot, conversionRates, familyMonth } from '@/lib/home-data'
import { Hero } from '@/components/home/Hero'
import { heroFigures } from '@/components/home/HeroFigures'
import { AskBar } from '@/components/home/AskBar'
import { BasketCard } from '@/components/home/BasketCard'
import { PowerCard } from '@/components/home/PowerCard'
import { FamilyMonth } from '@/components/home/FamilyMonth'
import { MarketCard } from '@/components/home/MarketCard'
import { AskCards } from '@/components/home/AskCards'
import { StatCarousel } from '@/components/home/StatCarousel'
import { MonthCard, FxFromUrl } from '@/components/home/Remembered'
import { homeStatSlides, statistics } from '@/lib/stats'
import { soft } from '@/lib/errors'

/**
 * The front door.
 *
 * A banner, a question, and then a board of cards. Everything below the
 * banner used to float on the page background — headings in small grey
 * capitals, figures and buttons sitting loose between them — which read
 * as a document that had lost its formatting rather than as a product.
 * Now every group of numbers lives in a container with an edge, on a
 * canvas that is a shade off white, which is the arrangement people
 * already know from every bank and dashboard they use.
 *
 * Three rules it keeps.
 *
 * One figure leads each card, and it is the one the card exists to
 * answer. The supporting rows are supporting rows: smaller, quieter,
 * and adding up to the thing above them.
 *
 * There is one button in the banner, and one in the family-month band
 * halfway down, which is the sum of the cards around it and the natural
 * point to start your own. Everything else is a text link inside the
 * card it belongs to — "View full basket", "Work out my own bill" —
 * because a board of cards each shouting its own call to action is a
 * page with no hierarchy at all.
 *
 * And nothing is on screen that we did not observe. A section with no
 * data does not render; a trend arrow with no earlier reading behind it
 * is not drawn.
 */

/**
 * Built once and served from cache, not rendered per visitor.
 *
 * It used to read a cookie and the query string, which made Next render
 * it on every request: every visitor waited on the database for figures
 * that are the same for everybody and change only when a collector runs.
 * The two personal touches — the remembered household and the currency
 * switches — now happen in the browser, so the page can be static.
 *
 * The hour is only a backstop: the collectors revalidate the page the
 * moment new data lands, and a failed rebuild leaves the last good page
 * in place.
 */
export const revalidate = 3600

export default async function Home() {
  /* Each card is independent. One card's data failing costs that card,
     not the page — the banner, the question box and the planner link
     need no data at all. */
  const [power, today, fx, slides, basket, stats] = await Promise.all([
    soft('home:power', homePower),
    soft('home:today', todaySnapshot),
    soft('home:fx', conversionRates),
    soft('home:stats', homeStatSlides),
    soft('home:basket', () => homeEssentials(2, 2)),
    soft('home:statistics', statistics),
  ])

  /* Nothing at all came back: the database is unreachable. Throwing here
     rather than rendering an empty board is deliberate — a failed rebuild
     keeps serving the last good page, where an empty one would replace
     it. The build itself is the exception, so an image can be built
     without a database attached. */
  if (!power && !today && !fx && !slides && !basket && process.env.NEXT_PHASE !== 'phase-production-build') {
    throw new Error('Front page data unavailable')
  }

  const month = familyMonth(basket && basket.lines.length > 0 ? basket : null, power)

  return (
    <div className="liz-home">
      <Hero figures={heroFigures(today, stats)} />

      <AskBar />

      <div className="page liz-board">
        {/* Cost of living — the two figures a household can read without
            answering anything. */}
        {basket && basket.lines.length > 0 && <BasketCard basket={basket} rate={fx?.store?.rate ?? null} />}

        {/* Straight under the basket, where somebody who has just read
            what a month of groceries costs is closest to wanting their
            own figure. It was three cards further down. */}
        <MonthCard />

        {power && <PowerCard power={power} rate={fx?.government?.rate ?? null} />}

        {/* The two cards above, added up with the rent, halfway down the
            page: the month a family recognises, before the markets. */}
        {month && <FamilyMonth month={month} />}

        {today && <MarketCard quotes={today.quotes} fuel={today.fuel} />}

        <AskCards />

      </div>

      {/* ZIMSTAT's figures, one at a time, where the second banner was.
          The month planner it advertised is already two cards up. */}
      {slides && slides.length > 0 && <StatCarousel slides={slides} />}

      <FxFromUrl names={FX_SWITCHES} />
    </div>
  )
}

const FX_SWITCHES = ['basket', 'power']
