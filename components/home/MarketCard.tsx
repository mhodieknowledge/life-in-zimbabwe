import Link from 'next/link'
import { Icon } from '@/components/ui'
import { Trend } from './Trend'

/**
 * Market overview.
 *
 * The rate and the pump price, in the shape a financial dashboard uses:
 * the figure large, its label small and quiet above it, the direction
 * beside it where we hold enough history to know one.
 *
 * These were two separate link-cards with the figures crammed into a
 * row that ran off the side of a phone. They belong together — they are
 * the two numbers that move everything else on this page — so they are
 * one widget with a divider down the middle.
 *
 * The gap between official and cash is a figure in its own right and
 * the most important one here, because it is the reason a wage quoted
 * in ZiG and a wage quoted in dollars are not the same wage.
 */
type Rates = {
  official: number
  cash: number
  spreadPct: number
  observedAt: string
  officialPrevious: { value: number; observedAt: string } | null
}

type Fuel = {
  id: string
  name: string
  price: number
  observedAt: string
  previous: { value: number; observedAt: string } | null
}

export function MarketCard({ rates, fuel }: { rates: Rates | null; fuel: Fuel[] }) {
  if (!rates && !fuel.length) return null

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
        {rates && (
          <div className="liz-market__group">
            <p className="liz-market__group-label">US dollar to ZiG</p>
            <dl className="liz-stats">
              <div className="liz-stat">
                <dt>Official</dt>
                <dd>
                  <span className="liz-stat__figure num">{rates.official.toFixed(2)}</span>
                  <Trend now={rates.official} previous={rates.officialPrevious} tone="neutral" />
                </dd>
              </div>
              <div className="liz-stat">
                <dt>Cash</dt>
                <dd>
                  <span className="liz-stat__figure num">{rates.cash.toFixed(2)}</span>
                </dd>
              </div>
              <div className="liz-stat liz-stat--accent">
                <dt>Gap</dt>
                <dd>
                  <span className="liz-stat__figure num">{Math.round(rates.spreadPct)}%</span>
                </dd>
              </div>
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
