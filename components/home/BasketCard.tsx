import Image from 'next/image'
import Link from 'next/link'
import { Icon } from '@/components/ui'
import { productImage } from '@/lib/taxonomy/product-images'
import type { StaplesBasket } from '@/lib/calc/staples'
import { CurrencyToggle, money, type Money } from './CurrencyToggle'

/**
 * The basic food basket, as one figure with its evidence under it.
 *
 * Two columns rather than one. Thirteen products down a single column
 * is most of a phone screen spent scrolling past groceries, and a rail
 * you push sideways hides half the basket off the edge — which is the
 * wrong trade for the one card whose whole argument is "here is every
 * item, and they add up to the number above".
 *
 * So the rows got shorter instead. The picture is an avatar rather than
 * a thumbnail, the name sits over its own price, and the quantity rides
 * beside the name. Two of those fit across a phone, which halves the
 * card without taking anything off it.
 *
 * Prices are observed in US dollars. Converted, they go at the mean of
 * the supermarket till rates, because a trolley is paid for at a till —
 * not at the government's rate, which is a fifth away from it.
 */
export function BasketCard({
  basket,
  currency,
  rate,
  shops,
  otherCurrency,
}: {
  basket: StaplesBasket
  currency: Money
  rate: number | null
  shops: number
  otherCurrency: Money
}) {
  const people = basket.adults + basket.children
  const show = (v: number) => money(v, currency, rate)

  return (
    <section className="liz-card liz-basketcard" id="basket">
      <header className="liz-card__head">
        <h2 className="liz-card__title">Basic food basket</h2>
        <Link href="/products" className="liz-card__action">
          Edit basket
          <Icon name="chevron_right" size={15} aria-hidden />
        </Link>
      </header>

      <div className="liz-headline">
        <span className="liz-headline__figure num">{show(basket.total)}</span>
        <span className="liz-headline__label">
          a month for {people} {people === 1 ? 'person' : 'people'} · {basket.lines.length} items
        </span>
      </div>

      <CurrencyToggle
        value={currency}
        param="basket"
        otherParam="power"
        otherValue={otherCurrency}
        anchor="basket"
        rate={rate}
        rateLabel={shops === 1 ? 'shop rate' : `mean of ${shops} shops`}
      />

      <ul className="liz-goods">
        {basket.lines.map((l) => (
          <li key={l.itemId}>
            <Link href={`/products?q=${encodeURIComponent(l.name)}`} className="liz-good">
              <span className="liz-good__media">
                <Image src={productImage(l.name)} alt="" fill sizes="44px" loading="lazy" />
              </span>
              <span className="liz-good__text">
                <span className="liz-good__name">{l.name}</span>
                <span className="liz-good__line">
                  <span className="liz-good__cost num">{show(l.monthly)}</span>
                  <span className="liz-good__qty">
                    {l.quantity}
                    {l.unit === 'count' ? '' : ` ${l.unit}`}
                  </span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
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
      <div className="liz-headline">
        <span className="liz-ghost liz-ghost--figure" aria-hidden />
      </div>
      <ul className="liz-goods" aria-hidden>
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i}>
            <span className="liz-good liz-ghost" />
          </li>
        ))}
      </ul>
    </section>
  )
}
