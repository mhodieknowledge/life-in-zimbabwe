import Image from 'next/image'
import Link from 'next/link'
import { Icon } from '@/components/ui'
import { productImage } from '@/lib/taxonomy/product-images'
import type { StaplesBasket } from '@/lib/calc/staples'
import { CurrencyToggle, money, type Money } from './CurrencyToggle'

/**
 * The basic food basket: a figure, and the three items behind most of it.
 *
 * One column, not two. Two columns halved the height and cost every
 * product name a truncation — "PROBRANDS STERILIS…", "COLGATE
 * TOOTHPASTE-…" — which is a poor trade on a card whose rows are
 * product names. A full-width row gives the name the space it needs and
 * puts the price where a price belongs, hard right.
 *
 * Height comes back through disclosure instead. Three rows are on
 * screen; the rest are one tap away. Nobody reads thirteen groceries
 * top to bottom, but the dearest three answer "what is this made of"
 * immediately, and the total above them is still the sum of all
 * thirteen rather than of the three you can see.
 *
 * The list opens in place with `<details>`, so it needs no JavaScript
 * and no second page.
 */
const SHOWN = 3

export function BasketCard({
  basket,
  currency,
  rate,
  otherCurrency,
}: {
  basket: StaplesBasket
  currency: Money
  rate: number | null
  otherCurrency: Money
}) {
  const show = (v: number) => money(v, currency, rate)

  /* Dearest first. The three rows on show should be the three doing
     the most work in the figure above them. */
  const ranked = [...basket.lines].sort((a, b) => b.monthly - a.monthly)
  const head = ranked.slice(0, SHOWN)
  const rest = ranked.slice(SHOWN)

  const row = (l: (typeof ranked)[number]) => (
    <li key={l.itemId}>
      <Link href={`/products?q=${encodeURIComponent(l.name)}`} className="liz-good">
        <span className="liz-good__media">
          <Image src={productImage(l.name)} alt="" fill sizes="40px" loading="lazy" />
        </span>
        <span className="liz-good__text">
          <span className="liz-good__name">{l.name}</span>
          <span className="liz-good__qty">
            {l.quantity}
            {l.unit === 'count' ? '' : ` ${l.unit}`}
          </span>
        </span>
        <span className="liz-good__cost num">{show(l.monthly)}</span>
      </Link>
    </li>
  )

  return (
    <section className="liz-card liz-basketcard" id="basket">
      <header className="liz-card__head">
        <h2 className="liz-card__title">Basic food basket</h2>
        <CurrencyToggle
          value={currency}
          param="basket"
          otherParam="power"
          otherValue={otherCurrency}
          anchor="basket"
        />
      </header>

      <p className="liz-headline__figure num">{show(basket.total)}</p>

      <ul className="liz-goods">{head.map(row)}</ul>

      {rest.length > 0 && (
        <details className="liz-more">
          <summary className="liz-more__open">
            <span className="liz-more__closed">View all {basket.lines.length} items</span>
            <span className="liz-more__opened">Show fewer</span>
            <Icon name="expand_more" size={18} aria-hidden />
          </summary>
          <ul className="liz-goods">{rest.map(row)}</ul>
        </details>
      )}
    </section>
  )
}

/** While the basket is being curated on a cold cache. */
export function BasketSkeleton() {
  return (
    <section className="liz-card liz-basketcard" id="basket">
      <header className="liz-card__head">
        <h2 className="liz-card__title">Basic food basket</h2>
      </header>
      <span className="liz-ghost liz-ghost--figure" aria-hidden />
      <ul className="liz-goods" aria-hidden>
        {Array.from({ length: SHOWN }, (_, i) => (
          <li key={i}>
            <span className="liz-good liz-ghost" />
          </li>
        ))}
      </ul>
    </section>
  )
}
