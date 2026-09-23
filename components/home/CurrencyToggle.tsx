import Link from 'next/link'

/**
 * US dollars or ZiG, per card.
 *
 * Two links, not a switch. The choice lives in the query string, so it
 * survives a reload, can be sent to somebody, and works with
 * JavaScript off — the same way every other piece of state on this site
 * is held. Each link carries the other card's choice with it, so
 * switching one does not reset the other, and lands on its own section
 * rather than throwing the reader back to the top of the page.
 *
 * The rate is named beside it, deliberately. An official rate, a till
 * rate and a cash rate are three different numbers, and a ZiG figure
 * without the rate attached is a figure you cannot check. This is the
 * one label on the front page that is not decoration: take it away and
 * the number above it means nothing in particular.
 */
export type Money = 'usd' | 'zwg'

export function CurrencyToggle({
  value,
  param,
  otherParam,
  otherValue,
  anchor,
  rate,
  rateLabel,
}: {
  value: Money
  /** The query key this toggle owns. */
  param: string
  /** The other card's key and value, carried so it is not reset. */
  otherParam: string
  otherValue: Money
  anchor: string
  rate: number | null
  rateLabel: string
}) {
  const href = (to: Money) => {
    const q = new URLSearchParams()
    if (to === 'zwg') q.set(param, 'zwg')
    if (otherValue === 'zwg') q.set(otherParam, 'zwg')
    const s = q.toString()
    return `${s ? `/?${s}` : '/'}#${anchor}`
  }

  return (
    <div className="liz-fx">
      {value === 'zwg' && rate != null && (
        <span className="liz-fx__rate num">
          {rate.toFixed(2)} <span className="liz-fx__basis">{rateLabel}</span>
        </span>
      )}
      <div className="liz-fx__switch" role="group" aria-label="Currency">
        <Link
          href={href('usd')}
          className="liz-fx__opt"
          data-on={value === 'usd' || undefined}
          aria-current={value === 'usd' || undefined}
          scroll={false}
        >
          USD
        </Link>
        <Link
          href={href('zwg')}
          className="liz-fx__opt"
          data-on={value === 'zwg' || undefined}
          aria-current={value === 'zwg' || undefined}
          scroll={false}
        >
          ZiG
        </Link>
      </div>
    </div>
  )
}

/**
 * A figure in the currency asked for.
 *
 * Every price we hold is observed in US dollars, so a ZiG figure is a
 * conversion and is rounded like one — to the whole ZiG, because a shop
 * that converts at 31.67 is not pricing to the cent.
 */
export function money(usd: number, currency: Money, rate: number | null): string {
  if (currency === 'zwg' && rate != null) {
    return `ZiG ${Math.round(usd * rate).toLocaleString()}`
  }
  return `US$${usd.toFixed(2)}`
}
