import type { Metadata } from 'next'
import { adviseElectricity, loadElectricityTariff } from '@/lib/calc/electricity'
import {
  APPLIANCES, DEFAULT_PATTERN, USAGE_PATTERN_MAP, patternsFor,
  type ApplianceId, type UsagePatternId,
} from '@/lib/calc/appliances'
import { fmtMoney, fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, EmptyState, Icon } from '@/components/ui'
import { KeyValue, StatusChip } from '@/components/data'
import { StepChart } from '@/components/charts'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Work out my ZESA bill',
  description: 'Say what you run and when you run it. We work out the units and the bill, in US dollars and ZiG.',
}

const GROUPS: { key: string; label: string; hint: string }[] = [
  { key: 'essential', label: 'Around the house', hint: 'Most homes run these' },
  { key: 'kitchen', label: 'Kitchen and laundry', hint: '' },
  { key: 'comfort', label: 'Heating, cooling and water', hint: 'These are usually the expensive ones' },
]

/**
 * A ZESA bill from what you run, not from a number you had to work out.
 *
 * This page used to ask for "units bought this month" in kilowatt-hours,
 * which is the platform handing its own job back to the reader: to answer
 * it you already had to know your consumption, and if you knew that you
 * did not need the page. Almost nobody knows their kWh. Everybody knows
 * the geyser goes on before a bath and the lights come on at eight.
 *
 * So the question is what you run and when. Typical wattages turn that
 * into units, the stepped tariff turns units into money, and the answer
 * comes in both currencies because the bill is quoted in one and paid in
 * the other.
 */
export default async function ElectricityCalc({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const one = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))

  const tariff = await loadElectricityTariff()
  if (!tariff) {
    return (
      <div className="page page-narrow" style={{ paddingBottom: 44 }}>
        <PageHeader breadcrumb={[{ label: 'Calculators', href: '/calculators' }]} title="Work out my ZESA bill" />
        <EmptyState icon="bolt" title="No tariff is currently held" action="See what we do hold" actionHref="/data" />
      </div>
    )
  }

  const people = Math.max(1, Math.min(12, Number(one('people') ?? 3) || 3))

  /* First visit gets a plausible home already filled in, so the page
     answers something before it asks anything. */
  const touched = APPLIANCES.some((a) => one(`u_${a.id}`) != null)
  const chosen = APPLIANCES.map((a) => {
    const raw = one(`u_${a.id}`) as UsagePatternId | undefined
    const patternId: UsagePatternId = touched
      ? (raw ?? 'off')
      : (['fridge', 'lights', 'tv', 'kettle', 'stove'] as ApplianceId[]).includes(a.id)
        ? DEFAULT_PATTERN[a.id]
        : 'off'
    const hoursPerDay = USAGE_PATTERN_MAP.get(patternId)?.hoursPerDay ?? 0
    return { appliance: a, patternId, hoursPerDay }
  })

  const advice = await adviseElectricity(
    chosen.map((c) => ({ id: c.appliance.id, hoursPerDay: c.hoursPerDay })),
    people,
    0,
  )

  const anythingOn = chosen.some((c) => c.hoursPerDay > 0)

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        breadcrumb={[{ label: 'Calculators', href: '/calculators' }, { label: 'Electricity', href: '/calculators/electricity' }]}
        title="Work out my ZESA bill"
        chips={
          <>
            <StatusChip status="official" size="md" />
            <Chip icon="calendar_month">Tariff from {fmtDate(tariff.validFrom)}</Chip>
          </>
        }
      />

      {/* The answer, first ------------------------------------------- */}
      <div className="liz-band" style={{ marginTop: 22 }}>
        <span className="liz-band__eyebrow">About a month</span>
        {anythingOn ? (
          <>
            <p className="liz-band__figure num">{fmtMoney(advice.usd, 'USD', { decimals: 2 })}</p>
            {advice.zwg != null && (
              <p className="t-body num" style={{ color: 'var(--text-2)' }}>
                {fmtMoney(advice.zwg, 'ZWG', { decimals: 2 })} at the government rate
              </p>
            )}
            <p className="liz-band__note">
              About {advice.kwh} units. You do not need to buy them all at once — this is what a
              full month of what you have described would cost.
            </p>
          </>
        ) : (
          <p className="liz-band__note">Switch something on below and the bill appears here.</p>
        )}
      </div>

      {/* What you run ------------------------------------------------- */}
      <form method="get" style={{ marginTop: 28 }}>
        <SectionHeader
          title="What do you run, and when?"
          subtitle="Set each one to how your home actually works. Nothing here needs a meter reading."
        />

        <Card variant="filled" padding={16} style={{ marginBottom: 16 }}>
          <label className="t-label" htmlFor="people">How many people live there?</label>
          <select id="people" name="people" defaultValue={String(people)} className="liz-usel" style={{ marginTop: 8, maxWidth: 200 }}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>{n === 8 ? '8 or more' : n}</option>
            ))}
          </select>
          <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 8 }}>
            Cooking, washing and boiling scale with the household. The fridge does not.
          </p>
        </Card>

        {GROUPS.map((g) => (
          <section key={g.key} style={{ marginBottom: 18 }}>
            <h3 className="liz-ugroup">
              {g.label}
              {g.hint && <span className="liz-ugroup__hint">{g.hint}</span>}
            </h3>
            <div className="liz-grid-usage">
              {chosen
                .filter((c) => c.appliance.group === g.key)
                .map(({ appliance, patternId, hoursPerDay }) => (
                  <div key={appliance.id} className={`liz-urow${hoursPerDay > 0 ? ' is-on' : ''}`}>
                    <label className="liz-urow__name" htmlFor={`u_${appliance.id}`}>
                      {appliance.label}
                    </label>
                    <select
                      id={`u_${appliance.id}`}
                      name={`u_${appliance.id}`}
                      defaultValue={patternId}
                      className="liz-usel"
                    >
                      {patternsFor(appliance.id).map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                  </div>
                ))}
            </div>
          </section>
        ))}

        <Button type="submit" variant="filled" size="lg" trailingIcon="arrow_forward">
          Work out my bill
        </Button>
      </form>

      {/* Where the money goes ----------------------------------------- */}
      {anythingOn && advice.lines.length > 0 && (
        <section style={{ marginTop: 40 }}>
          <SectionHeader
            title="Where the money goes"
            subtitle="Share of the units you use, and what switching each one off would take off the bill."
          />
          <Card variant="filled" padding={4}>
            {advice.lines.map((l) => (
              <div key={l.id} className="liz-uline">
                <div className="liz-uline__head">
                  <span className="liz-uline__name">{l.label}</span>
                  <span className="liz-uline__cost num">−{fmtMoney(l.savingIfOff, 'USD', { decimals: 2 })}</span>
                </div>
                <div className="liz-uline__bar" aria-hidden>
                  <span style={{ width: `${Math.max(2, Math.min(100, l.sharePct))}%` }} />
                </div>
                <p className="liz-uline__sub">
                  {l.patternLabel} · {Math.round(l.kwhPerMonth)} units · {Math.round(l.sharePct)}% of your usage
                </p>
              </div>
            ))}
          </Card>
        </section>
      )}

      {/* Advice -------------------------------------------------------- */}
      {advice.tips.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <SectionHeader title="Worth knowing" />
          <Card variant="filled" padding={18}>
            <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {advice.tips.map((t, i) => (
                <li key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <Icon name="info" size={18} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: 1 }} />
                  <span className="t-sm" style={{ color: 'var(--text-2)' }}>{t}</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {/* The tariff itself -------------------------------------------- */}
      <section style={{ marginTop: 40 }}>
        <SectionHeader title="How ZESA charges" subtitle="Each band is charged at its own rate, not the whole bill at the top rate." />
        <Card variant="filled" padding={20}>
          <StepChart
            bands={tariff.bands.map((b) => ({
              from: b.fromUnits,
              to: b.toUnits,
              price: b.unitPrice,
              label: b.toUnits ? `${b.fromUnits}–${b.toUnits}` : `${b.fromUnits}+`,
            }))}
            height={200}
            format={(v) => `$${v.toFixed(3)}`}
            title="ZETDC domestic tariff, price per unit by band"
          />
        </Card>

        {anythingOn && (
          <Card variant="filled" padding={18} style={{ marginTop: 12 }}>
            {advice.bandSteps.map((s, i) => (
              <KeyValue
                key={i}
                label={s.label}
                sub={s.detail}
                value={s.value != null ? fmtMoney(s.value, 'USD', { decimals: 2 }) : ''}
                emphasis={s.label === 'Total'}
              />
            ))}
          </Card>
        )}
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 32 }}>
        <Button href="/plan?step=power" variant="filled" trailingIcon="arrow_forward">
          Put this in a full monthly budget
        </Button>
        <Button href="/cost-of-living/electricity" variant="text" icon="bolt">See the full tariff</Button>
      </div>
    </div>
  )
}
