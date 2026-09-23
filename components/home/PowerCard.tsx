import Link from 'next/link'
import { Icon } from '@/components/ui'
import { APPLIANCE_ICON } from '@/lib/calc/appliances'
import { fmtMoney } from '@/lib/format'

/**
 * A month of electricity, as a utility bill.
 *
 * The figure leads, then the appliances that produced it as plain list
 * rows: what it is, how long it runs, what it costs.
 *
 * The bar under each row used to be a thick accent-coloured slab, which
 * read as a divider rather than as a quantity and put six bright blue
 * lines down the card. It is now a hairline track with a filled portion,
 * sized to that appliance's share of the units — a proportion you can
 * compare across rows at a glance, and which disappears into the card
 * when you are not looking for it.
 */
const hours = (h: number) =>
  h >= 24 ? 'All day' : h >= 1 ? `${h} ${h === 1 ? 'hour' : 'hours'} a day` : `${Math.round(h * 60)} min a day`

export function PowerCard({
  power,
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
}) {
  /* Biggest user first: "what is costing me" should be the first row
     read, not something found by scanning. */
  const shown = [...power.appliances].sort((a, b) => b.kwhPerMonth - a.kwhPerMonth)

  return (
    <section className="liz-card liz-powercard">
      <header className="liz-card__head">
        <h2 className="liz-card__title">Typical month of electricity</h2>
        <Link href="/calculators/electricity" className="liz-card__action">
          Adjust usage
          <Icon name="chevron_right" size={15} aria-hidden />
        </Link>
      </header>

      <div className="liz-headline">
        <span className="liz-headline__figure num">{fmtMoney(power.usd, 'USD')}</span>
        <span className="liz-headline__label">
          a month · <span className="num">{power.kwh}</span> units on ZETDC&rsquo;s stepped tariff
        </span>
      </div>

      <ul className="liz-rows">
        {shown.map((a) => (
          <li key={a.id} className="liz-row">
            <span className="liz-row__icon" aria-hidden>
              <Icon name={APPLIANCE_ICON[a.id as keyof typeof APPLIANCE_ICON] ?? 'bolt'} size={18} />
            </span>

            <span className="liz-row__text">
              <span className="liz-row__name">{a.label}</span>
              <span className="liz-row__sub">{hours(a.hoursPerDay)}</span>
            </span>

            {/* Share of the month's units. A hairline beside the
                figure, not a rule under the row. */}
            <span
              className="liz-row__meter"
              role="img"
              aria-label={`${Math.round(a.sharePct)}% of the units`}
            >
              <span className="liz-row__fill" style={{ ['--pct' as string]: `${a.sharePct}%` }} />
            </span>

            <span className="liz-row__cost num">{fmtMoney(a.savingIfOff, 'USD')}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
