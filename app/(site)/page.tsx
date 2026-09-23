import { cookies } from 'next/headers'
import Link from 'next/link'
import { Suspense } from 'react'
import { homePower, homeEssentials, todaySnapshot } from '@/lib/home-data'
import { SITUATION_COOKIE, parseSituation, planHref, householdLine } from '@/lib/situation'
import { Icon } from '@/components/ui'
import { Hero } from '@/components/home/Hero'
import { AskBar } from '@/components/home/AskBar'
import { BasketCard, BasketSkeleton } from '@/components/home/BasketCard'
import { PowerCard } from '@/components/home/PowerCard'
import { MarketCard } from '@/components/home/MarketCard'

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
 * There is one button on the page, in the banner. Everything else is a
 * text link inside the card it belongs to — "Edit basket", "Adjust
 * usage" — because a board of cards each shouting its own call to
 * action is a page with no hierarchy at all.
 *
 * And nothing is on screen that we did not observe. A section with no
 * data does not render; a trend arrow with no earlier reading behind it
 * is not drawn.
 */

export const dynamic = 'force-dynamic'

/**
 * The basket, in its own boundary.
 *
 * Separated so the page can stream: on a cold cache the curation calls
 * a model, and the banner should not wait on it.
 */
async function BasketSection() {
  const basket = await homeEssentials(2, 2)
  if (!basket || !basket.lines.length) return null
  return <BasketCard basket={basket} />
}

export default async function Home() {
  const remembered = parseSituation((await cookies()).get(SITUATION_COOKIE)?.value)

  const [power, today] = await Promise.all([homePower(), todaySnapshot()])

  const planLink = remembered ? planHref(remembered) : '/plan'

  return (
    <div className="liz-home">
      <Hero
        ctaHref={planLink}
        ctaLabel={remembered ? 'See your month' : 'Build your monthly picture'}
      />

      <AskBar />

      <div className="page liz-board">
        {/* Cost of living — the two figures a household can read without
            answering anything. */}
        <Suspense fallback={<BasketSkeleton />}>
          <BasketSection />
        </Suspense>

        {power && <PowerCard power={power} />}

        <MarketCard
          quotes={today.quotes}
          cash={today.cash}
          gapPct={today.gapPct}
          fuel={today.fuel}
        />

        {/* The one thing on the board that is about the reader rather
            than about the country. */}
        <Link href={planLink} className="liz-card liz-monthcard">
          <span className="liz-monthcard__text">
            <span className="liz-monthcard__eyebrow">Your month</span>
            <span className="liz-monthcard__title">Build your personal monthly picture</span>
            <span className="liz-monthcard__sub">
              {remembered
                ? `Picking up where you left off — ${householdLine(remembered.adults, remembered.children)}.`
                : 'Your home, your household, your shopping, your power — worked out line by line.'}
            </span>
          </span>
          <span className="liz-monthcard__go" aria-hidden>
            <Icon name="arrow_forward" size={20} />
          </span>
        </Link>

        <p className="liz-zimstat">
          Official statistics from ZIMSTAT, the Zimbabwe National Statistics Agency.
        </p>
      </div>
    </div>
  )
}
