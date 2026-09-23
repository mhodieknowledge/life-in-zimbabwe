import { cookies } from 'next/headers'
import Link from 'next/link'
import { Suspense } from 'react'
import { homePower, homeEssentials, todaySnapshot, conversionRates } from '@/lib/home-data'
import { SITUATION_COOKIE, parseSituation, planHref, householdLine } from '@/lib/situation'
import { Icon } from '@/components/ui'
import { Hero } from '@/components/home/Hero'
import { AskBar } from '@/components/home/AskBar'
import { BasketCard, BasketSkeleton } from '@/components/home/BasketCard'
import { PowerCard } from '@/components/home/PowerCard'
import { MarketCard } from '@/components/home/MarketCard'
import { AskCards } from '@/components/home/AskCards'
import { StatCarousel } from '@/components/home/StatCarousel'
import { homeStatSlides } from '@/lib/stats'
import type { Money } from '@/components/home/CurrencyToggle'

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
async function BasketSection({
  currency,
  rate,
  otherCurrency,
}: {
  currency: Money
  rate: number | null
  otherCurrency: Money
}) {
  const basket = await homeEssentials(2, 2)
  if (!basket || !basket.lines.length) return null
  return (
    <BasketCard basket={basket} currency={currency} rate={rate} otherCurrency={otherCurrency} />
  )
}

type SP = Record<string, string | string[] | undefined>

const one = (sp: SP, k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))
const asMoney = (v: string | undefined): Money => (v === 'zwg' ? 'zwg' : 'usd')

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const remembered = parseSituation((await cookies()).get(SITUATION_COOKIE)?.value)

  const [power, today, fx, slides] = await Promise.all([
    homePower(), todaySnapshot(), conversionRates(), homeStatSlides(),
  ])

  /* Each card holds its own choice, because each converts at its own
     rate — a till rate for the trolley, the government's for a ZESA
     token. One switch over two different rates would be the mistake. */
  const basketFx = asMoney(one(sp, 'basket'))
  const powerFx = asMoney(one(sp, 'power'))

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
          <BasketSection
            currency={basketFx}
            rate={fx.store?.rate ?? null}
            otherCurrency={powerFx}
          />
        </Suspense>

        {/* Straight under the basket, where somebody who has just read
            what a month of groceries costs is closest to wanting their
            own figure. It was three cards further down. */}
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

        {power && (
          <PowerCard
            power={power}
            currency={powerFx}
            rate={fx.government?.rate ?? null}
            otherCurrency={basketFx}
          />
        )}

        <MarketCard quotes={today.quotes} fuel={today.fuel} />

        <AskCards />

      </div>

      {/* ZIMSTAT's figures, one at a time, where the second banner was.
          The month planner it advertised is already two cards up. */}
      <StatCarousel slides={slides} />
    </div>
  )
}
