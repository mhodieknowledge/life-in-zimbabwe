import Link from '@/components/ui/Link'
import { Icon } from '@/components/ui'
import { Change } from './Trend'

/**
 * Market overview, as two small tables: a row per currency, then a row
 * per fuel, with the figure and its change across.
 *
 * A table because these are the same question asked of several things,
 * and rows are how the eye compares like with like: every rate lines up
 * under every other, and every change sits in one column, green when it
 * rose and red when it fell.
 *
 * Three currencies rather than one: the rand and the pula come on the
 * same daily official series as the ZiG, and they are what imports and
 * cross-border trips are priced in. Other rate bases (cash, informal)
 * are on /data/currency, which the card links to.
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
          <table className="liz-mtable liz-mtable--rates">
            <caption className="liz-market__group-label">One US dollar, official rate</caption>
            <thead>
              <tr>
                <th scope="col">Currency</th>
                <th scope="col">Rate</th>
                <th scope="col">Change</th>
              </tr>
            </thead>
            <tbody>
              {quotes.map((q) => (
                <tr key={q.code}>
                  <th scope="row">{q.label}</th>
                  <td className="num">{q.value.toFixed(2)}</td>
                  <td><Change now={q.value} previous={q.previous} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {fuel.length > 0 && (
          <table className="liz-mtable liz-mtable--fuel">
            <caption className="liz-market__group-label">Fuel, per litre</caption>
            <thead>
              <tr>
                <th scope="col">Fuel</th>
                <th scope="col">Price</th>
                <th scope="col">Change</th>
              </tr>
            </thead>
            <tbody>
              {fuel.map((f) => (
                <tr key={f.id}>
                  <th scope="row">{f.name}</th>
                  <td className="num">US${f.price.toFixed(2)}</td>
                  <td><Change now={f.price} previous={f.previous} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}
