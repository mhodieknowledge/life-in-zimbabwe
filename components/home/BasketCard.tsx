import Image from 'next/image'
import Link from 'next/link'
import { Icon } from '@/components/ui'
import { productImage } from '@/lib/taxonomy/product-images'
import type { HouseholdBasket } from '@/lib/calc/preset-baskets'
import { CurrencyToggle, MoneyFigure } from './CurrencyToggle'

/**
 * The basic food basket: a figure, and the three items behind most of it.
 *
 * One column, not two. Two columns halved the height and cost every
 * product name a truncation — "PROBRANDS STERILIS…", "COLGATE
 * TOOTHPASTE-…" — which is a poor trade on a card whose rows are
 * product names. A full-width row gives the name the space it needs and
 * puts the price where a price belongs, hard right.
 *
 * Three rows are on screen, the dearest three, which answer "what is
 * this made of" at once; the total above them is still the sum of every
 * line rather than of the three you can see.
 *
 * The rest is on its own page, /baskets/<id>, not opened in place. The
 * whole basket is twenty-five lines, and unfolding them here turned the
 * front page into a shopping list three phone-heights long with the
 * electricity and the markets somewhere underneath it. The page lays
 * the list out by aisle, and it is where the other baskets and your own
 * are one tap away.
 */
const SHOWN = 3

export function BasketCard({ basket, rate }: { basket: HouseholdBasket; rate: number | null }) {
  const show = (v: number) => <MoneyFigure usd={v} rate={rate} />

  /* Dearest first. The three rows on show should be the three doing
     the most work in the figure above them. */
  const ranked = [...basket.lines].sort((a, b) => b.monthly - a.monthly)
  const head = ranked.slice(0, SHOWN)

  const row = (l: (typeof ranked)[number]) => (
    <li key={l.itemId}>
      <Link href={`/products?q=${encodeURIComponent(l.name)}`} className="liz-good">
        <span className="liz-good__media">
          <Image src={productImage(l.name)} alt="" fill sizes="40px" loading="lazy" />
        </span>
        <span className="liz-good__text">
          <span className="liz-good__name">{l.name}</span>
          <span className="liz-good__qty">{l.qty}</span>
        </span>
        <span className="liz-good__cost num">{show(l.monthly)}</span>
      </Link>
    </li>
  )

  return (
    <section className="liz-card liz-basketcard" id="basket">
      <header className="liz-card__head">
        <h2 className="liz-card__title">{basket.label}</h2>
        <CurrencyToggle name="basket" disabled={rate == null} />
      </header>

      <p className="liz-headline__figure num">{show(basket.total)}</p>

      <ul className="liz-goods">{head.map(row)}</ul>

      {/* Named, not dropped: a line the shelf cannot price today is not
          in the figure above, and the figure should not pass for the
          whole basket. */}
      {basket.missing.length > 0 && (
        <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 8 }}>
          No current price for {basket.missing.slice(0, 4).join(', ').toLowerCase()}
          {basket.missing.length > 4 ? ` and ${basket.missing.length - 4} more` : ''}, so not in this total.
        </p>
      )}

      <Link href={`/baskets/${basket.presetId}`} className="liz-more__link">
        View full basket
        {basket.lines.length > SHOWN && <span className="liz-more__count">{basket.lines.length} items</span>}
        <Icon name="arrow_forward" size={18} aria-hidden />
      </Link>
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
