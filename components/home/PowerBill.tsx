import { Button, Icon } from '@/components/ui'
import { APPLIANCE_ICON } from '@/lib/calc/appliances'
import { fmtMoney } from '@/lib/format'

/**
 * A month of electricity, shown as the house that used it.
 *
 * This was a paragraph: "a fridge, lights, a television, a kettle and a
 * stove in a family home works out at US$43 a month". Everything true,
 * nothing checkable — a reader cannot tell whether that house is theirs.
 *
 * Then it was a five-column table, which on a phone is five columns
 * fighting over three hundred pixels. Now each appliance is a tile: what
 * it is, how long it runs, what it costs. Six tiles is three rows on a
 * phone and two on anything wider, and the one question people actually
 * have — which of these is the expensive one — is answered by reading
 * down a single column of figures.
 *
 * The tariff is ZETDC's published stepped tariff and the arithmetic is
 * the same `adviseElectricity` the calculator runs, so this panel and
 * the calculator cannot disagree.
 */
const hours = (h: number) =>
  h >= 24 ? 'all day' : h >= 1 ? `${h} ${h === 1 ? 'hour' : 'hours'} a day` : `${Math.round(h * 60)} min a day`

export function PowerBill({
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
  /* Biggest user first: the answer to "what is costing me" should be the
     first thing read, not something found by scanning. */
  const shown = [...power.appliances].sort((a, b) => b.kwhPerMonth - a.kwhPerMonth)

  return (
    <div className="liz-power">
      <div className="liz-power__head">
        <div className="liz-power__sum">
          <span className="liz-power__figure num">{fmtMoney(power.usd, 'USD')}</span>
          <span className="liz-power__per">
            a month · <span className="num">{power.kwh}</span> units
          </span>
        </div>
        <Button href="/calculators/electricity" variant="tonal" trailingIcon="arrow_forward">
          Work out mine
        </Button>
      </div>

      <ul className="liz-appliances">
        {shown.map((a) => (
          <li key={a.id} className="liz-appliance">
            <span className="liz-appliance__icon" aria-hidden>
              <Icon name={APPLIANCE_ICON[a.id as keyof typeof APPLIANCE_ICON] ?? 'bolt'} size={20} />
            </span>
            <span className="liz-appliance__label">{a.label}</span>
            <span className="liz-appliance__hours">{hours(a.hoursPerDay)}</span>
            <span className="liz-appliance__cost num">{fmtMoney(a.savingIfOff, 'USD')}</span>
            <span className="liz-appliance__bar" aria-hidden>
              <span className="liz-appliance__fill" style={{ ['--pct' as string]: `${a.sharePct}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
