import Image from 'next/image'
import Link from 'next/link'
import { Icon } from '@/components/ui'
import { productImage } from '@/lib/taxonomy/product-images'

/**
 * One product, as a tile.
 *
 * A shelf read as a table of names and numbers; a shelf read as pictures
 * is a shop. There is no photograph of "Bread Lobels" in particular, and
 * there does not need to be — the picture says "this is bread", the name
 * says which, and between them a shopper finds what they want far faster
 * than they would down a column of text.
 */
export function ProductTile({
  name,
  unit,
  pack,
  perUnit,
  price,
  range,
  basis,
  inBasket = false,
  toggleHref,
}: {
  name: string
  unit?: string | null
  /**
   * The pack the price is for, as the shelf label reads it: "2 kg",
   * "pack of 4". Empty for a single thing. Given instead of `unit`,
   * because a shopper buys the bag, not the kilogram.
   */
  pack?: string | null
  /** The price per kilogram or litre, already formatted, for comparing packs. */
  perUnit?: string | null
  /** Already formatted: the tile does no arithmetic and no rounding. */
  price: string | null
  /** The spread, where the shops disagree about what this costs. */
  range?: string | null
  /**
   * What the figure rests on, in four words or fewer.
   *
   * A median of nine shop readings taken this week and a single reading
   * from one shop last year rendered identically, and the reader had no
   * way to tell which they were looking at. The page can no longer
   * describe "the middle of what the shops charge" in general terms and
   * leave it there, because for a good many products there is only one
   * shop.
   */
  basis?: { label: string; weak: boolean } | null
  /** Whether this product is already in the reader's basket. */
  inBasket?: boolean
  /**
   * This page with the product added or removed.
   *
   * A link rather than a control, so the shelf keeps working with
   * JavaScript off and a basket stays shareable — it is query state,
   * and the browser already knows how to change query state.
   */
  toggleHref?: string
}) {
  return (
    <div className={`liz-ptile${inBasket ? ' is-in' : ''}`}>
      <div className="liz-ptile__media">
        <Image src={productImage(name)} alt="" fill sizes="(max-width: 420px) 45vw, 170px" loading="lazy" />
      </div>
      <div className="liz-ptile__body">
        <span className="liz-ptile__name">{name}</span>
        <PackLine pack={pack} unit={unit} perUnit={perUnit} />
        <div className="liz-ptile__prices">
          <span className="liz-ptile__usd num">{price ?? '—'}</span>
          {range && <span className="liz-ptile__zwg num">{range}</span>}
        </div>
        {basis && (
          <span className={`liz-ptile__basis${basis.weak ? ' is-weak' : ''}`}>{basis.label}</span>
        )}
        {/* Every tile links to "this page with one more item", so the
            basket URLs are endless: crawlers must not follow them, and
            prefetching sixty of them per page is sixty server renders. */}
        {toggleHref && (
          <Link href={toggleHref} className="liz-ptile__add" scroll={false} prefetch={false} rel="nofollow">
            <Icon name={inBasket ? 'check' : 'add'} size={14} />
            {inBasket ? 'In your basket' : 'Add'}
          </Link>
        )}
      </div>
    </div>
  )
}

/**
 * The same tile, as a checkbox, for building a shopping list.
 *
 * The whole card is the target rather than a small box beside it, which
 * matters most on a phone.
 *
 * `price` may be null. The aisles only ever offer things we can price,
 * but a search of the whole catalogue can turn up an item nobody has
 * collected a price for yet — and the honest tile for that says so and
 * still lets it be ticked. The basket names what it could not price
 * rather than quietly leaving it out.
 */
export function ProductPick({
  name,
  unit,
  pack,
  perUnit,
  price,
  currency = 'US$',
  inputName,
  value,
  checked,
}: {
  name: string
  unit?: string | null
  pack?: string | null
  perUnit?: string | null
  price: number | null
  currency?: string
  inputName: string
  value: string
  checked: boolean
}) {
  return (
    <label className="liz-ptile liz-pick">
      <input type="checkbox" name={inputName} value={value} defaultChecked={checked} />
      <span className="liz-ptile__media">
        <Image src={productImage(name)} alt="" fill sizes="(max-width: 420px) 45vw, 170px" loading="lazy" />
        <span className="liz-pick__mark" aria-hidden="true">
          <Icon name="check" size={15} />
        </span>
      </span>
      <span className="liz-ptile__body">
        <span className="liz-ptile__name">{name}</span>
        <PackLine pack={pack} unit={unit} perUnit={perUnit} />
        <span className="liz-ptile__prices">
          {price != null ? (
            <span className="liz-ptile__usd num">{currency}{price.toFixed(2)}</span>
          ) : (
            <span className="liz-ptile__unpriced">No price held yet</span>
          )}
        </span>
      </span>
    </label>
  )
}

/** "2 kg · US$1.45/kg": the pack, then what it works out at, for comparing. */
function PackLine({ pack, unit, perUnit }: { pack?: string | null; unit?: string | null; perUnit?: string | null }) {
  if (pack === undefined) return unit ? <span className="liz-ptile__unit">per {unit}</span> : null
  if (!pack && !perUnit) return null
  return (
    <span className="liz-ptile__unit">
      {pack}
      {pack && perUnit ? ' · ' : ''}
      {perUnit}
    </span>
  )
}
