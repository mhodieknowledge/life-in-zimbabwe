import Link from 'next/link'
import { Icon } from '@/components/ui'
import { Trend } from './Trend'

/**
 * Market overview.
 *
 * What a US dollar buys, and what a litre costs — the figure large, its
 * label small and quiet above it, the direction beside it where we hold
 * enough history to know one.
 *
 * Three currencies rather than one. The mirror that republishes the
 * Reserve Bank's rates carries the rand and the pula on the same daily
 * series as the ZiG, and those are the two currencies Zimbabweans price
 * imports and cross-border trips in.
 *
 * The cash rate and its gap on the official one used to sit between
 * these two groups. They are gone from here — not from the platform:
 * /data/currency sets all five bases against each other, which is where
 * a question about which rate you will actually get belongs. On a front
 * page they were a third block on the tallest card in its column.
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

export function MarketCard({ quotes, fuel }: { quotes: Quote[]; fuel: Fuel[] }) {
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
