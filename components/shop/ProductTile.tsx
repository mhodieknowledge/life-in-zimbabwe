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
  usd,
  zwg,
  usdConverted,
  zwgConverted,
}: {
  name: string
  unit?: string | null
  usd: number | null
  zwg: number | null
  /** Marked so an arithmetic result is never taken for a shelf label. */
  usdConverted?: boolean
  zwgConverted?: boolean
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
          <span className="liz-ptile__usd num">
            {usd == null ? '—' : `${usdConverted ? '≈' : ''}US$${usd.toFixed(2)}`}
          </span>
          <span className="liz-ptile__zwg num">
            {zwg == null ? '' : `${zwgConverted ? '≈' : ''}${zwg.toFixed(2)} ZiG`}
          </span>
        </div>
      </div>
    </div>
  )
}

/**
 * The same tile, as a checkbox, for building a shopping list.
 *
 * The whole card is the target rather than a small box beside it, which
 * matters most on a phone.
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
  price: number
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
          <span className="liz-ptile__usd num">{currency}{price.toFixed(2)}</span>
        </span>
      </span>
    </label>
  )
}
