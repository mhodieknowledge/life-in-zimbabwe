import Link from 'next/link'
import { Icon } from '@/components/ui'
import { Trend } from './Trend'

/**
 * Market overview.
 *
 * What a US dollar buys, and what a litre costs — in the shape a
 * financial dashboard uses: the figure large, its label small and quiet
 * above it, the direction beside it where we hold enough history to
 * know one.
 *
 * Three currencies rather than one. The mirror that republishes the
 * Reserve Bank's rates carries the rand and the pula on the same daily
 * series as the ZiG, and those are the two currencies Zimbabweans
 * actually price imports and cross-border trips in — so showing only
 * the ZiG was leaving two thirds of a feed we already collect sitting
 * in the database.
 *
 * The cash rate stays separate from them, deliberately. It is the same
 * currency at a different rate, not a fourth currency, and the gap
 * between it and the official figure is the reason a wage quoted in ZiG
 * and a wage quoted in dollars are not the same wage.
 */
type Quote = {
  code: string
  label: string
  value: number
  observedAt: string
  previous: { value: number; observedAt: string } | null
}

type Fuel = {
  id: string
  name: string
  price: number
  observedAt: string
  previous: { value: number; observedAt: string } | null
}

export function MarketCard({
  quotes,
  cash,
  gapPct,
  fuel,
}: {
  quotes: Quote[]
  cash: { rate: number; observedAt: string } | null
  gapPct: number | null
  fuel: Fuel[]
}) {
  if (!quotes.length && !fuel.length) return null

  return (
    <section className="liz-card liz-market">
      <header className="liz-card__head">
        <h2 className="liz-card__title">Market overview</h2>
        <Link href="/data/currency" className="liz-card__action">
          All rates
          <Icon name="chevron_right" size={15} aria-hidden />
        </Link>
      </header>

      <div className="liz-market__body">
        {quotes.length > 0 && (
          <div className="liz-market__group">
            <p className="liz-market__group-label">One US dollar, official rate</p>
            <dl className="liz-stats">
              {quotes.map((q) => (
                <div key={q.code} className="liz-stat">
                  <dt>{q.label}</dt>
                  <dd>
                    <span className="liz-stat__figure num">{q.value.toFixed(2)}</span>
                    <Trend now={q.value} previous={q.previous} tone="neutral" />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {cash && (
          <div className="liz-market__group">
            <p className="liz-market__group-label">ZiG, cash</p>
            <dl className="liz-stats">
              <div className="liz-stat">
                <dt>Cash rate</dt>
                <dd>
                  <span className="liz-stat__figure num">{cash.rate.toFixed(2)}</span>
                </dd>
              </div>
              {gapPct != null && (
                <div className="liz-stat liz-stat--accent">
                  <dt>Gap on official</dt>
                  <dd>
                    <span className="liz-stat__figure num">{Math.round(gapPct)}%</span>
                  </dd>
                </div>
              )}
            </dl>
          </div>
        )}

        {fuel.length > 0 && (
          <div className="liz-market__group">
            <p className="liz-market__group-label">Fuel, per litre</p>
            <dl className="liz-stats">
              {fuel.map((f) => (
                <div key={f.id} className="liz-stat">
                  <dt>{f.name}</dt>
                  <dd>
                    <span className="liz-stat__figure num">US${f.price.toFixed(2)}</span>
                    <Trend now={f.price} previous={f.previous} />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </section>
  )
}
