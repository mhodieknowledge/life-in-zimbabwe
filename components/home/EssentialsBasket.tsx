import Image from 'next/image'
import Link from 'next/link'
import { Button, Icon } from '@/components/ui'
import { productImage } from '@/lib/taxonomy/product-images'
import type { StaplesBasket } from '@/lib/calc/staples'

/**
 * This month's essentials, as actual products.
 *
 * What stood here was a single figure and a sentence listing what was
 * supposedly in it — "mealie meal, bread, oil, sugar, rice, beans,
 * milk, eggs, vegetables, soap and washing powder" — with no way to see
 * one real product, one real price, or where either came from. The
 * reader was asked to take US$186 on trust.
 *
 * Now the basket is the section: every item that makes up the total is
 * on screen with its price, its quantity and its picture, and the total
 * is the sum of what you can see. Nothing is summarised away.
 */
export function EssentialsBasket({ basket }: { basket: StaplesBasket }) {
  const money = (v: number) => `US$${v.toFixed(2)}`
  const people = basket.adults + basket.children

  return (
    <div className="liz-essentials">
      <div className="liz-essentials__grid">
        {basket.lines.map((l) => (
          <Link
            key={l.itemId}
            href={`/products?q=${encodeURIComponent(l.name)}`}
            className="liz-ecard"
          >
            <span className="liz-ecard__media">
              <Image src={productImage(l.name)} alt="" fill sizes="120px" loading="lazy" />
            </span>
            <span className="liz-ecard__name">{l.name}</span>
            <span className="liz-ecard__qty">
              {l.quantity}{l.unit === 'count' ? '' : ` ${l.unit}`} · {money(l.unitPrice)}
              {l.unit === 'count' ? ' each' : ` a ${l.unit}`}
            </span>
            <span className="liz-ecard__cost num">{money(l.monthly)}</span>
          </Link>
        ))}
      </div>

      <div className="liz-essentials__foot">
        <div>
          <span className="t-label">A month of this</span>
          <p className="liz-essentials__total num">{money(basket.total)}</p>
          <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>
            for {people} {people === 1 ? 'person' : 'people'} · {basket.lines.length} items, every
            price collected from a shop
          </p>
        </div>
        <Button href="/products" variant="filled" trailingIcon="arrow_forward">
          Build your own basket
        </Button>
      </div>

      <p className="liz-essentials__note">
        <Icon name="info" size={14} aria-hidden />
        <span>
          {basket.curator === 'model'
            ? 'The dozen items were chosen for this month by a model, from products we already hold prices for — it picks, it never prices.'
            : 'The items were chosen by rule this month from products we already hold prices for.'}{' '}
          Quantities are what a household this size gets through in a month, which is an assumption;
          the prices are not.
          {basket.asOf && ` Most recent price seen ${new Date(basket.asOf).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.`}
          {basket.sources.length > 0 && ` Source: ${basket.sources.map((s) => s.name).slice(0, 2).join(', ')}.`}
          {' '}Rent, school fees and transport are on top of this.
        </span>
      </p>

      {basket.unpriced.length > 0 && (
        <p className="liz-essentials__gap">
          No current price for {basket.unpriced.join(', ')}, so {basket.unpriced.length === 1 ? 'it is' : 'they are'} not
          in the total.
        </p>
      )}
    </div>
  )
}

/** While the basket is being curated on a cold cache. */
export function EssentialsSkeleton() {
  return (
    <div className="liz-essentials">
      <div className="liz-essentials__grid" aria-hidden>
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} className="liz-ecard liz-ecard--ghost" />
        ))}
      </div>
      <p className="liz-essentials__note">
        <Icon name="info" size={14} aria-hidden />
        <span>Picking this month&rsquo;s basket…</span>
      </p>
    </div>
  )
}
