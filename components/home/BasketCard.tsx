import Image from 'next/image'
import Link from 'next/link'
import { Icon } from '@/components/ui'
import { productImage } from '@/lib/taxonomy/product-images'
import type { StaplesBasket } from '@/lib/calc/staples'

/**
 * The basic food basket, as one figure with its evidence under it.
 *
 * The total leads, because the total is the answer. Under it, every
 * product that makes it up — a micro-grid rather than a shelf you push
 * sideways, so nothing is hidden off the edge of the card and the sum
 * can be checked by eye.
 *
 * The grid is deliberately tight. Twelve products at full tile size is
 * a page of shopping; at this size it reads as a receipt, which is what
 * it is.
 */
export function BasketCard({ basket }: { basket: StaplesBasket }) {
  const money = (v: number) => `US$${v.toFixed(2)}`
  const people = basket.adults + basket.children

  return (
    <section className="liz-card liz-basketcard">
      <header className="liz-card__head">
        <h2 className="liz-card__title">Basic food basket</h2>
        <Link href="/products" className="liz-card__action">
          Edit basket
          <Icon name="chevron_right" size={15} aria-hidden />
        </Link>
      </header>

      <div className="liz-headline">
        <span className="liz-headline__figure num">{money(basket.total)}</span>
        <span className="liz-headline__label">
          a month for {people} {people === 1 ? 'person' : 'people'} · {basket.lines.length} items
        </span>
      </div>

      <ul className="liz-items">
        {basket.lines.map((l) => (
          <li key={l.itemId}>
            <Link href={`/products?q=${encodeURIComponent(l.name)}`} className="liz-item">
              <span className="liz-item__media">
                <Image src={productImage(l.name)} alt="" fill sizes="64px" loading="lazy" />
              </span>
              <span className="liz-item__text">
                <span className="liz-item__name">{l.name}</span>
                <span className="liz-item__qty">
                  {l.quantity}
                  {l.unit === 'count' ? '' : ` ${l.unit}`}
                </span>
              </span>
              <span className="liz-item__cost num">{money(l.monthly)}</span>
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
    <section className="liz-card liz-basketcard">
      <header className="liz-card__head">
        <h2 className="liz-card__title">Basic food basket</h2>
      </header>
      <div className="liz-headline">
        <span className="liz-headline__figure liz-ghost liz-ghost--figure" aria-hidden />
      </div>
      <ul className="liz-items" aria-hidden>
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i}>
            <span className="liz-item liz-ghost" />
          </li>
        ))}
      </ul>
    </section>
  )
}
