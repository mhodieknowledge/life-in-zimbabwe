import Link from 'next/link'
import { Icon } from '@/components/ui'
import { APPLIANCE_ICON } from '@/lib/calc/appliances'
import { CurrencyToggle, money, type Money } from './CurrencyToggle'

/**
 * A month of electricity, as the house that used it.
 *
 * The appliances read sideways now. Six rows down the card made it the
 * tallest thing in its column for a list nobody reads top to bottom —
 * what people do is look for their own geyser or their own stove. A
 * rail suits that: each appliance is a tile you can take in at once,
 * carrying the three numbers that matter about it and nothing else.
 *
 *   how long it runs · what it draws in a month · what that costs
 *
 * The units are the honest middle term. A cost on its own cannot be
 * argued with, and hours on their own cannot be priced; the kilowatt
 * hours between them are what let a reader check the figure against
 * their own bill.
 *
 * Converted, it goes at the government's rate, because a ZESA token is
 * bought at the government's rate. The trolley on the card beside it is
 * paid for at a till, and those are not the same number.
 */
const hours = (h: number) =>
  h >= 24 ? 'All day' : h >= 1 ? `${h} ${h === 1 ? 'hr' : 'hrs'}/day` : `${Math.round(h * 60)} min/day`

export function PowerCard({
  power,
  currency,
  rate,
  otherCurrency,
}: {
  power: {
    usd: number
    kwh: number
    appliances: {
      id: string
      label: string
      hoursPerDay: number
      kwhPerMonth: number
      sharePct: number
      savingIfOff: number
    }[]
  }
  currency: Money
  rate: number | null
  otherCurrency: Money
}) {
  /* Biggest user first: "what is costing me" should be the first tile
     read, not something found by scrolling. */
  const shown = [...power.appliances].sort((a, b) => b.kwhPerMonth - a.kwhPerMonth)
  const show = (v: number) => money(v, currency, rate)

  return (
    <section className="liz-card liz-powercard" id="power">
      <header className="liz-card__head">
        <h2 className="liz-card__title">Typical month of electricity</h2>
        <Link href="/calculators/electricity" className="liz-card__action">
          Adjust usage
          <Icon name="chevron_right" size={15} aria-hidden />
        </Link>
      </header>

      <div className="liz-headline">
        <span className="liz-headline__figure num">{show(power.usd)}</span>
        <span className="liz-headline__label">
          a month · <span className="num">{power.kwh}</span> units on ZETDC&rsquo;s stepped tariff
        </span>
      </div>

      <CurrencyToggle
        value={currency}
        param="power"
        otherParam="basket"
        otherValue={otherCurrency}
        anchor="power"
        rate={rate}
        rateLabel="government rate"
      />

      <ul className="liz-appliances">
        {shown.map((a) => (
          <li key={a.id} className="liz-appliance">
            <span className="liz-appliance__icon" aria-hidden>
              <Icon name={APPLIANCE_ICON[a.id as keyof typeof APPLIANCE_ICON] ?? 'bolt'} size={19} />
            </span>
            <span className="liz-appliance__name">{a.label}</span>
            <span className="liz-appliance__hours">{hours(a.hoursPerDay)}</span>
            <span className="liz-appliance__kwh num">{Math.round(a.kwhPerMonth)} kWh</span>
            <span className="liz-appliance__cost num">{show(a.savingIfOff)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
