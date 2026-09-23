import Image from 'next/image'
import Link from 'next/link'
import { Button } from '@/components/ui'
import { productImage } from '@/lib/taxonomy/product-images'
import type { StaplesBasket } from '@/lib/calc/staples'

/**
 * This month's essentials, as actual products.
 *
 * A shelf you push sideways, not a grid you fall down. Thirteen tiles in
 * a two-column grid is thirteen hundred pixels of scrolling on a phone,
 * and this site is read on phones — so the basket is a rail: swipe it,
 * and the figure that matters sits still underneath while you do.
 *
 * Every item that makes up the total is on screen with its price, its
 * quantity and its picture, and the total is the sum of what you can
 * see. Nothing is summarised away.
 */
export function EssentialsBasket({ basket }: { basket: StaplesBasket }) {
  const money = (v: number) => `US$${v.toFixed(2)}`
  const people = basket.adults + basket.children

  return (
    <div className="liz-essentials">
      <ul className="liz-shelf">
        {basket.lines.map((l) => (
          <li key={l.itemId} className="liz-shelf__item">
            <Link href={`/products?q=${encodeURIComponent(l.name)}`} className="liz-ecard">
              <span className="liz-ecard__media">
                <Image src={productImage(l.name)} alt="" fill sizes="132px" loading="lazy" />
              </span>
              <span className="liz-ecard__name">{l.name}</span>
              <span className="liz-ecard__qty">
                {l.quantity}
                {l.unit === 'count' ? '' : ` ${l.unit}`}
              </span>
              <span className="liz-ecard__cost num">{money(l.monthly)}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="liz-essentials__foot">
        <div className="liz-essentials__sum">
          <span className="liz-essentials__total num">{money(basket.total)}</span>
          <span className="liz-essentials__per">
            a month · {people} {people === 1 ? 'person' : 'people'} · {basket.lines.length} items
          </span>
        </div>
        <Button href="/products" variant="tonal" trailingIcon="arrow_forward">
          Build your own
        </Button>
      </div>
    </div>
  )
}

/** While the basket is being curated on a cold cache. */
export function EssentialsSkeleton() {
  return (
    <div className="liz-essentials">
      <ul className="liz-shelf" aria-hidden>
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i} className="liz-shelf__item">
            <span className="liz-ecard liz-ecard--ghost" />
          </li>
        ))}
      </ul>
    </div>
  )
}
