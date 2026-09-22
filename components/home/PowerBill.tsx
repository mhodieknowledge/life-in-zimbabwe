import { Button, Icon } from '@/components/ui'
import { APPLIANCE_ICON } from '@/lib/calc/appliances'
import { fmtMoney } from '@/lib/format'

/**
 * A month of electricity, shown as the house that used it.
 *
 * This was a paragraph: "a fridge, lights, a television, a kettle and a
 * stove in a family home works out at US$43 a month — about 350 units,
 * priced band by band on the current tariff." Everything true, nothing
 * checkable. A reader cannot tell whether that house is theirs, and the
 * one question they actually have — is my geyser the problem — is not
 * answerable from a sentence.
 *
 * So the appliances are the section. Each one carries its icon, the
 * hours a day it is assumed to run, the units that produces and what
 * switching it off would take off the bill. The reader can look at
 * their own kitchen and see where the assumption is wrong, which is the
 * only way a figure like this earns any trust.
 *
 * The tariff is ZETDC's published stepped tariff and the arithmetic is
 * the same `adviseElectricity` the calculator runs, so this panel and
 * the calculator cannot disagree.
 */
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
        <div>
          <span className="liz-power__eyebrow">A month of electricity</span>
          <p className="liz-power__figure num">{fmtMoney(power.usd, 'USD')}</p>
          <p className="liz-power__sub">
            about <span className="num">{power.kwh}</span> units, priced band by band on ZETDC&rsquo;s
            current stepped tariff
          </p>
        </div>
        <Button href="/calculators/electricity" variant="filled" trailingIcon="arrow_forward">
          Work out mine
        </Button>
      </div>

      <ul className="liz-power__list">
        {shown.map((a) => (
          <li key={a.id} className="liz-power__item">
            <span className="liz-power__icon" aria-hidden>
              <Icon name={APPLIANCE_ICON[a.id as keyof typeof APPLIANCE_ICON] ?? 'bolt'} size={22} />
            </span>

            <span className="liz-power__what">
              <span className="liz-power__label">{a.label}</span>
              <span className="liz-power__hours">
                {a.hoursPerDay >= 24
                  ? 'all day and night'
                  : a.hoursPerDay >= 1
                    ? `${a.hoursPerDay} ${a.hoursPerDay === 1 ? 'hour' : 'hours'} a day`
                    : `${Math.round(a.hoursPerDay * 60)} minutes a day`}
              </span>
            </span>

            {/* The bar is the share of units, drawn from the number
                beside it rather than from a fixed scale. */}
            <span className="liz-power__bar" aria-hidden>
              <span className="liz-power__fill" style={{ ['--pct' as string]: `${a.sharePct}%` }} />
            </span>

            <span className="liz-power__units num">{Math.round(a.kwhPerMonth)} kWh</span>
            <span className="liz-power__cost num">{fmtMoney(a.savingIfOff, 'USD')}</span>
          </li>
        ))}
      </ul>

      <p className="liz-power__note">
        <Icon name="info" size={14} aria-hidden />
        <span>
          The last column is what the bill would drop by if that one were switched off for the
          month — which is not the same as its share of the units, because the tariff is stepped and
          the last unit you use costs more than the first. Hours are an assumption about a typical
          home; the tariff and the bands are not.
        </span>
      </p>
    </div>
  )
}
