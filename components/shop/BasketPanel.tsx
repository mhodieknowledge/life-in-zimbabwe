import Link from 'next/link'
import { Card, Button, Icon } from '@/components/ui'
import { packsText } from '@/lib/packs'

/**
 * What is in the basket, and what it would cost for a month.
 *
 * Two rules it does not bend.
 *
 * An item we cannot price is named, not dropped. A basket that quietly
 * shrinks to the things we happen to hold is a basket the reader cannot
 * check, and a subtotal built from the survivors is a smaller number
 * presented as a complete one.
 *
 * And a quantity says where it came from. The derived figure is a
 * reasonable guess at what a household of this size gets through and a
 * poor one for anybody who shops differently, so a quantity the reader
 * set is marked as theirs and one we worked out is marked as ours.
 */
export function BasketPanel({
  lines,
  unpriced,
  total,
  adults,
  children,
  planHref,
  clearHref,
  removeHref,
}: {
  lines: {
    itemId: string
    name: string
    quantity: number
    unit: 'kg' | 'l' | 'count'
    /** The pack each of `quantity` is: "2 kg", "" for one of it. */
    pack: string
    unitPrice: number
    monthly: number
    mine: boolean
  }[]
  unpriced: string[]
  total: number
  adults: number
  children: number
  planHref: string
  clearHref: string
  removeHref: (itemId: string) => string
}) {
  const money = (v: number) => `US$${v.toFixed(2)}`
  const people = adults + children
  const count = lines.length + unpriced.length

  return (
    <Card variant="filled" padding={18} className="liz-basket">
      <div className="liz-basket__head">
        <div style={{ minWidth: 0 }}>
          <p className="t-body" style={{ fontWeight: 680 }}>
            Your basket · {count} {count === 1 ? 'item' : 'items'}
          </p>
          <p className="t-xs" style={{ color: 'var(--text-2)', marginTop: 3 }}>
            Priced for a month, for {people} {people === 1 ? 'person' : 'people'}. Quantities are
            worked out from what a household this size gets through unless you set them.
          </p>
        </div>
        <Link href={clearHref} className="liz-basket__clear">Empty it</Link>
      </div>

      {lines.length > 0 && (
        <ul className="liz-basket__list">
          {lines.map((l) => (
            <li key={l.itemId} className="liz-basket__row">
              <div style={{ minWidth: 0 }}>
                <span className="liz-basket__name">{l.name}</span>
                <span className="liz-basket__qty">
                  {packsText(l.quantity, l.pack)} a month
                  {l.mine ? ' · yours' : ''} · {money(l.unitPrice)} {l.pack ? 'a pack' : 'each'}
                </span>
              </div>
              <span className="liz-basket__cost num">{money(l.monthly)}</span>
              <Link
                href={removeHref(l.itemId)}
                className="liz-basket__x"
                aria-label={`Remove ${l.name} from the basket`}
              >
                <Icon name="close" size={15} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {/* Never a silent drop, and named rather than counted — "no price
          for 2 items" tells the reader nothing they can act on, while
          "no price for Kapenta" is a gap they can close in a minute. */}
      {unpriced.length > 0 && (
        <p className="liz-basket__gap">
          No current price for {unpriced.slice(0, 4).join(', ')}
          {unpriced.length > 4 ? ` and ${unpriced.length - 4} more` : ''}
          {lines.length > 0
            ? `, so ${unpriced.length === 1 ? 'it is' : 'they are'} not in the total below — the real cost is higher.`
            : '. Nothing in this basket can be priced yet.'}{' '}
          <Link href="/contribute" className="liz-link">Know what they cost?</Link>
        </p>
      )}

      <div className="liz-basket__foot">
        <div>
          <span className="t-label">A month of this</span>
          <p className="liz-basket__total num">{lines.length ? money(total) : '—'}</p>
        </div>
        <Button href={planHref} variant="filled" trailingIcon="arrow_forward">
          Put it in a budget
        </Button>
      </div>
    </Card>
  )
}
