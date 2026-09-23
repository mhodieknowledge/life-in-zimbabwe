import { cookies } from 'next/headers'
import Link from 'next/link'
import { Suspense } from 'react'
import { homeCoverage, homePower, homeEssentials, todaySnapshot } from '@/lib/home-data'
import { SITUATION_COOKIE, parseSituation, planHref, householdLine } from '@/lib/situation'
import { Button, Icon } from '@/components/ui'
import { Hero } from '@/components/home/Hero'
import { EssentialsBasket, EssentialsSkeleton } from '@/components/home/EssentialsBasket'
import { PowerBill } from '@/components/home/PowerBill'

/**
 * The front door.
 *
 * Five blocks, in the order somebody actually needs them: what this is,
 * what the essentials cost, what the country's numbers are today, a
 * month worked out for you, and a way to ask.
 *
 * What it is not, any more, is a tour of a database. It used to open
 * with a city switcher, a comparison between two cities and a monthly
 * picture labelled with a place — all of it built on rent bands that
 * were compiled rather than observed, over price observations that were
 * never tied to a location in the first place. Removing cities removed
 * most of the page, which is the correct amount of page to remove when
 * the data underneath it was never there.
 *
 * Everything below is either an observation we hold or a figure the
 * reader gave us. A section with no data does not render.
 */

export const dynamic = 'force-dynamic'

/**
 * The basket, in its own boundary.
 *
 * Separated so the page can stream: on a cold cache the curation calls
 * a model, and the banner should not wait on it.
 */
async function EssentialsSection() {
  const basket = await homeEssentials(2, 2)
  if (!basket || !basket.lines.length) return null
  return <EssentialsBasket basket={basket} />
}

const money = (v: number) => `US$${v.toFixed(2)}`

export default async function Home() {
  const remembered = parseSituation((await cookies()).get(SITUATION_COOKIE)?.value)

  const [power, today, coverage] = await Promise.all([
    homePower(),
    todaySnapshot(),
    homeCoverage(),
  ])

  const planLink = remembered ? planHref(remembered) : '/plan'

  return (
    <>
      <Hero
        ctaHref={planLink}
        ctaLabel={remembered ? 'See your month' : 'Build your monthly picture'}
      />

      {/* ==================== ESSENTIALS ============================= */}
      <section className="page liz-sec" id="essentials">
        <h2 className="liz-eyebrow">Essentials</h2>

        <div className="liz-essgroup">
          <div className="liz-essgroup__item">
            <h3 className="liz-h3">Basic food basket</h3>
            <Suspense fallback={<EssentialsSkeleton />}>
              <EssentialsSection />
            </Suspense>
          </div>

          {power && (
            <div className="liz-essgroup__item">
              <h3 className="liz-h3">A typical month of electricity</h3>
              <PowerBill power={power} />
            </div>
          )}
        </div>
      </section>

      {/* ================= TODAY IN ZIMBABWE ========================= */}
      <section className="page liz-sec" id="today">
        <h2 className="liz-eyebrow">Today in Zimbabwe</h2>

        <div className="liz-today">
          {today.rates && (
            <Link href="/data/currency" className="liz-today__card">
              <span className="liz-today__body">
                <span className="liz-today__label">
                  <Icon name="currency_exchange" size={17} aria-hidden />
                  Exchange rates
                </span>
                <span className="liz-today__figures">
                  <span className="liz-today__fig">
                    <em>Official</em>
                    <strong className="num">{today.rates.official.toFixed(2)}</strong>
                  </span>
                  <span className="liz-today__fig">
                    <em>Cash</em>
                    <strong className="num">{today.rates.cash.toFixed(2)}</strong>
                  </span>
                  <span className="liz-today__fig">
                    <em>Gap</em>
                    <strong className="num">{Math.round(today.rates.spreadPct)}%</strong>
                  </span>
                </span>
              </span>
              <Icon name="chevron_right" size={18} aria-hidden />
            </Link>
          )}

          {today.fuel.length > 0 && (
            <Link href="/calculators/fuel" className="liz-today__card">
              <span className="liz-today__body">
                <span className="liz-today__label">
                  <Icon name="local_gas_station" size={17} aria-hidden />
                  Fuel prices
                </span>
                <span className="liz-today__figures">
                  {today.fuel.map((f) => (
                    <span key={f.id} className="liz-today__fig">
                      <em>{f.name}</em>
                      <strong className="num">{money(f.price)}</strong>
                    </span>
                  ))}
                </span>
              </span>
              <Icon name="chevron_right" size={18} aria-hidden />
            </Link>
          )}
        </div>
      </section>

      {/* ==================== YOUR MONTH ============================= */}
      <section className="page liz-sec" id="your-month">
        <h2 className="liz-eyebrow">Your month</h2>

        <Link href={planLink} className="liz-yourmonth">
          <span className="liz-yourmonth__body">
            <strong className="liz-yourmonth__title">Build your personal monthly picture</strong>
            <span className="liz-yourmonth__sub">
              {remembered
                ? `Picking up where you left off — ${householdLine(remembered.adults, remembered.children)}.`
                : 'Your home, your household, your shopping, your power. Worked out line by line.'}
            </span>
          </span>
          <Icon name="arrow_forward" size={20} aria-hidden />
        </Link>
      </section>

      {/* ================= ASK LIFE IN ZIM =========================== */}
      <section className="page liz-sec" id="ask">
        <h2 className="liz-eyebrow">Ask Life in Zim</h2>

        <form method="get" action="/ask" className="liz-askbox">
          <label className="liz-askbox__label" htmlFor="liz-home-ask">
            Ask about prices, rates or what a month costs
          </label>
          <div className="liz-askbox__row">
            <input
              id="liz-home-ask"
              type="search"
              name="q"
              maxLength={500}
              placeholder="What is a loaf of bread costing now?"
            />
            <Button type="submit" variant="filled" icon="auto_awesome">
              Ask
            </Button>
          </div>
        </form>
      </section>

      {/* The one attribution that stays. */}
      {coverage && (
        <section className="page liz-sec liz-sec--last">
          <p className="liz-zimstat">
            Official statistics from ZIMSTAT, the Zimbabwe National Statistics Agency.
          </p>
        </section>
      )}
    </>
  )
}
