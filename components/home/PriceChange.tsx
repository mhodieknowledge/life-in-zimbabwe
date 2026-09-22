import Link from 'next/link'
import Image from 'next/image'
import { productImage } from '@/lib/taxonomy/product-images'
import type { Mover } from '@/lib/db/queries'
import type { BasketImpact } from '@/lib/calc/basket-impact'
import { fmtMoney, unitName } from '@/lib/format'
import { Icon } from '@/components/ui'
import { Trend } from '@/components/data'

/**
 * One price, and whether it matters.
 *
 * The old version of this card was a name and a percentage, which reads
 * as a stock ticker: "Strawberries ↓10.7%". Nobody budgets around
 * strawberries, and a page of them teaches the reader that this is a
 * price feed rather than a product.
 *
 * So every card carries the four things that make a movement checkable —
 * what it costs now, where that price was seen, when, and who collected
 * it — and, where the item is a staple we can actually do the arithmetic
 * for, what the move does to a monthly shop. Where we cannot derive that,
 * the card says nothing instead of something.
 *
 * A note on language: this is a single product's price moving. It is not
 * inflation, and it is never called that. Inflation is a basket-wide
 * statistic and it lives under "What's changing" with ZIMSTAT's name on
 * it.
 *
 * Laid out as a row rather than a tile. These cards carry four lines of
 * provenance and a sentence of arithmetic, which a card in a horizontal
 * rail has to truncate — and a truncated provenance line is worse than
 * none, because it looks complete. A row gives the text the page's full
 * width and puts the product's picture beside it, so the thing being
 * priced is recognisable before the number is read.
 */

/** "18 Sep" — enough to date a price without a full timestamp. */
function shortDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** "August", for the period a comparison is measured from. */
function monthName(period: string): string {
  const d = new Date(`${period}-01T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return period
  return d.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
}

/**
 * "8 loaves", "10 kg", "1 tray".
 *
 * The basket states quantities in the unit people buy in, which means a
 * mix of measures and countable things. Measures do not pluralise; the
 * countable ones do, and "8 loaf a month" is the kind of sentence that
 * makes a reader stop trusting the arithmetic above it.
 */
const MEASURES = new Set(['kg', 'g', 'l', 'ml'])

function quantityPhrase(quantity: number, unit: string): string {
  const n = Number.isInteger(quantity) ? String(quantity) : quantity.toFixed(1)
  if (MEASURES.has(unit)) return `${n} ${unit}`
  const plural = quantity === 1 ? unit : unit.endsWith('h') ? `${unit}es` : `${unit}s`
  return `${n} ${plural}`
}

/** ZIMSTAT is official; a shop is a shop; a submission is Community. */
function sourceLabel(kind: string | undefined, name: string | undefined): string {
  if (!kind || !name) return ''
  if (kind === 'community') return 'Community'
  if (kind === 'official') return name
  return name
}

export function PriceChange({
  mover,
  impact,
  impactIsExample,
  href,
}: {
  mover: Mover
  impact: BasketImpact | null
  impactIsExample: boolean
  href: string
}) {
  const where = [mover.retailer, mover.place].filter(Boolean).join(' · ')
  const source = sourceLabel(mover.source?.kind, mover.source?.name)
  const up = mover.changePct > 0

  return (
    <Link href={href} className="liz-change">
      <span className="liz-change__media">
        <Image src={productImage(mover.name)} alt="" fill sizes="84px" loading="lazy" />
      </span>

      <span className="liz-change__body">
        <span className="liz-change__top">
          <span className="liz-change__name">{mover.name}</span>
          <Trend pct={mover.changePct} />
        </span>

        <span className="liz-change__price num">
          {fmtMoney(mover.current, mover.currency)}
          {mover.unit && <span className="liz-change__unit">/{unitName(mover.unit)}</span>}
          <span className="liz-change__since">
            {' '}{up ? 'up' : 'down'} from {fmtMoney(mover.previous, mover.currency)} in{' '}
            {monthName(mover.previousPeriod)}
          </span>
        </span>

        {/* Provenance. Anything we do not hold is left out rather than
            filled with a plausible-looking shop. */}
        <span className="liz-change__meta">
          {where && <span>{where}</span>}
          <span>Seen {shortDate(mover.observedAt)}</span>
          {source && <span>{source}</span>}
        </span>

        {impact && (
          <span className="liz-change__impact">
            <Icon name="shopping_basket" size={14} />
            <span>
              {impactIsExample ? 'A family of four gets through' : 'Your household gets through'}{' '}
              {quantityPhrase(impact.quantity, impact.unit)} a month — about{' '}
              <strong>
                {fmtMoney(Math.abs(impact.monthlyDelta), mover.currency)}{' '}
                {impact.monthlyDelta > 0 ? 'more' : 'less'}
              </strong>{' '}
              than in {monthName(mover.previousPeriod)}.
            </span>
          </span>
        )}
      </span>
    </Link>
  )
}
