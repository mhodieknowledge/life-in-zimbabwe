import Image from 'next/image'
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
  price,
  range,
  basis,
}: {
  name: string
  unit?: string | null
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
}) {
  return (
    <div className="liz-ptile">
      <div className="liz-ptile__media">
        <Image src={productImage(name)} alt="" fill sizes="(max-width: 420px) 45vw, 170px" loading="lazy" />
      </div>
      <div className="liz-ptile__body">
        <span className="liz-ptile__name">{name}</span>
        {unit && <span className="liz-ptile__unit">per {unit}</span>}
        <div className="liz-ptile__prices">
          <span className="liz-ptile__usd num">{price ?? '—'}</span>
          {range && <span className="liz-ptile__zwg num">{range}</span>}
        </div>
        {basis && (
          <span className={`liz-ptile__basis${basis.weak ? ' is-weak' : ''}`}>{basis.label}</span>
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
  price,
  currency = 'US$',
  inputName,
  value,
  checked,
}: {
  name: string
  unit?: string | null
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
        {unit && <span className="liz-ptile__unit">per {unit}</span>}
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
