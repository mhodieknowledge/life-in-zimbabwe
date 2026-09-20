import type { Metadata } from 'next'
import Link from 'next/link'
import { adviseElectricity, loadElectricityTariff } from '@/lib/calc/electricity'
import { APPLIANCES, DEFAULT_PATTERN, USAGE_PATTERN_MAP } from '@/lib/calc/appliances'
import { fmtMoney, fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, EmptyState, Icon } from '@/components/ui'
import { KeyValue, StatusChip } from '@/components/data'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Work out my ZESA bill',
  description: 'Tick what you run, set the hours, and see what a month costs in US dollars and ZiG.',
}

const GROUPS: { key: string; label: string; hint: string; icon: string }[] = [
  { key: 'essential', label: 'Around the house', hint: 'Most homes run these', icon: 'home' },
  { key: 'kitchen', label: 'Kitchen and laundry', hint: 'Cooking, boiling, washing', icon: 'restaurant' },
  { key: 'comfort', label: 'Heating and water', hint: 'Usually the expensive ones', icon: 'water_drop' },
]

/** Half-hour steps read naturally and are precise enough for a bill. */
const STEP = 0.5

/**
 * A ZESA bill from what you run, not from a number you had to work out.
 *
 * Three things this page refuses to do.
 *
 * It does not ask for kilowatt-hours. To answer that you must already know
 * your consumption, and if you knew it you would not need the page.
 *
 * It does not offer a list of fixed usage phrases. "Evenings, 6pm to 10pm"
 * is a fine guess and a bad cage: a geyser that runs from five to seven
 * fits none of the options, so the reader picks the nearest lie. Hours are
 * dragged, freely, to whatever is true.
 *
 * And it does not show an answer before one is asked for. Numbers sitting
 * on screen while somebody is still ticking boxes are answering a question
 * nobody put. The bill waits behind Simulate, and the appliance-by-
 * appliance detail behind one more tap after that.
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
  const simulated = one('go') === '1'
  const showDetail = one('detail') === '1'

  /* Which appliances are ticked, and for how long each is on. Hours are
     free: the slider sets them, the query string carries them. */
  const chosen = APPLIANCES.map((a) => {
    const raw = one(`h_${a.id}`)
    const fromUrl = raw != null ? Number(raw) : null
    const preset = USAGE_PATTERN_MAP.get(DEFAULT_PATTERN[a.id])?.hoursPerDay ?? 2
    return {
      appliance: a,
      /* Before the first run, open on a plausible home rather than an
         empty one — otherwise the reader builds a house before the page
         will tell them anything. */
      on: simulated || one(`on_${a.id}`) != null
        ? one(`on_${a.id}`) === '1'
        : ['fridge', 'lights', 'tv', 'kettle', 'stove'].includes(a.id),
      hours: Number.isFinite(fromUrl) && fromUrl != null ? Math.max(0, Math.min(24, fromUrl)) : preset,
    }
  })

  const picked = chosen.filter((c) => c.on)

  const advice = simulated && picked.length
    ? await adviseElectricity(picked.map((c) => ({ id: c.appliance.id, hoursPerDay: c.hours })), people, 0)
    : null

  /* Carrying the described home through the URL means the detail view and
     the "change something" link do not lose it. */
  const carry = new URLSearchParams()
  carry.set('people', String(people))
  for (const c of chosen) {
    if (c.on) carry.set(`on_${c.appliance.id}`, '1')
    carry.set(`h_${c.appliance.id}`, String(c.hours))
  }

  /* ------------------------- Results ------------------------- */
  if (advice) {
    const detailHref = `/calculators/electricity?${carry.toString()}&go=1&detail=1`
    const editHref = `/calculators/electricity?${carry.toString()}`

    return (
      <div className="page" style={{ paddingBottom: 44 }}>
        <PageHeader
          breadcrumb={[{ label: 'Calculators', href: '/calculators' }, { label: 'Electricity', href: editHref }]}
          title="Your ZESA bill"
          chips={<><StatusChip status="official" size="md" /><Chip icon="calendar_month">Tariff from {fmtDate(tariff.validFrom)}</Chip></>}
        />

        <div className="liz-band" style={{ marginTop: 20 }}>
          <span className="liz-band__eyebrow">About a month</span>
          <p className="liz-band__figure num">{fmtMoney(advice.usd, 'USD', { decimals: 2 })}</p>
          {advice.zwg != null && (
            <p className="t-body num" style={{ color: 'var(--text-2)' }}>
              {fmtMoney(advice.zwg, 'ZWG', { decimals: 2 })} at the government rate
            </p>
          )}
          <p className="liz-band__note">
            Roughly {advice.kwh} units, for {picked.length}{' '}
            {picked.length === 1 ? 'appliance' : 'appliances'} in a home of {people}. You do not
            have to buy them all at once — this is a full month.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {!showDetail && (
              <Button href={detailHref} variant="filled" trailingIcon="arrow_forward">
                Show what each appliance uses
              </Button>
            )}
            <Button href={editHref} variant="text" icon="tune">Change something</Button>
          </div>
        </div>

        {showDetail && (
          <>
            <section style={{ marginTop: 34 }}>
              <SectionHeader
                title="What each appliance uses"
                subtitle="Share of your units, and what switching it off would take off the bill."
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
                      {Math.round(l.kwhPerMonth)} units · {Math.round(l.sharePct)}% of your usage
                    </p>
                  </div>
                ))}
              </Card>
            </section>

            {advice.tips.length > 0 && (
              <section style={{ marginTop: 28 }}>
                <SectionHeader title="Worth knowing" />
                <Card variant="filled" padding={18}>
                  <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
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

            <section style={{ marginTop: 28 }}>
              <SectionHeader title="How ZESA charged it" subtitle="Each band at its own rate, not the whole bill at the top rate." />
              <Card variant="filled" padding={18}>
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
            </section>
          </>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 32 }}>
          <Button href="/plan?step=power" variant="filled" trailingIcon="arrow_forward">
            Put this in a full monthly budget
          </Button>
          <Button href="/cost-of-living/electricity" variant="text" icon="bolt">See the full tariff</Button>
        </div>
      </div>
    )
  }

  /* ------------------------- Picker ------------------------- */
  return (
    <div className="page" style={{ paddingBottom: 96 }}>
      <PageHeader
        breadcrumb={[{ label: 'Calculators', href: '/calculators' }, { label: 'Electricity', href: '/calculators/electricity' }]}
        title="Work out my ZESA bill"
        chips={<><StatusChip status="official" size="md" /><Chip icon="calendar_month">Tariff from {fmtDate(tariff.validFrom)}</Chip></>}
      />

      <p className="t-body" style={{ color: 'var(--text-2)', marginTop: 14, maxWidth: '58ch' }}>
        Tick what you run, then drag each one to however many hours a day it is really on. Nothing
        here needs a meter reading.
      </p>

      <form method="get" style={{ marginTop: 20 }}>
        <input type="hidden" name="go" value="1" />

        {/* Jump bar, so three groups are not one long scroll. */}
        <nav className="liz-aislebar" aria-label="Sections">
          <a href="#household" className="liz-aisletab"><Icon name="group" size={17} />Household</a>
          {GROUPS.map((g) => (
            <a key={g.key} href={`#${g.key}`} className="liz-aisletab">
              <Icon name={g.icon} size={17} />
              {g.label}
            </a>
          ))}
        </nav>

        <Card variant="filled" padding={16} style={{ marginTop: 16 }}>
          <div id="household" style={{ scrollMarginTop: 90 }}>
            <label className="t-label" htmlFor="people">How many people live there?</label>
            <select id="people" name="people" defaultValue={String(people)} className="liz-usel" style={{ marginTop: 8, maxWidth: 200 }}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>{n === 8 ? '8 or more' : n}</option>
              ))}
            </select>
            <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 8 }}>
              Cooking, boiling and washing scale with the household. The fridge does not.
            </p>
          </div>
        </Card>

        {GROUPS.map((g) => (
          <section key={g.key} id={g.key} style={{ marginTop: 26, scrollMarginTop: 90 }}>
            <h3 className="liz-ugroup">
              {g.label}
              {g.hint && <span className="liz-ugroup__hint">{g.hint}</span>}
            </h3>
            <div className="liz-grid-usage">
              {chosen
                .filter((c) => c.appliance.group === g.key)
                .map(({ appliance, on, hours }) => (
                  <div key={appliance.id} className={`liz-urow${on ? ' is-on' : ''}`}>
                    <label className="liz-uhead">
                      <input
                        type="checkbox"
                        name={`on_${appliance.id}`}
                        value="1"
                        defaultChecked={on}
                        className="liz-uhead__box"
                      />
                      <span className="liz-urow__name">{appliance.label}</span>
                    </label>

                    <div className="liz-uhours">
                      <label htmlFor={`h_${appliance.id}`}>Hours a day</label>
                      <span className="num">{hours}</span>
                    </div>
                    <input
                      id={`h_${appliance.id}`}
                      type="range"
                      name={`h_${appliance.id}`}
                      min={0}
                      max={24}
                      step={STEP}
                      defaultValue={hours}
                      className="liz-urange"
                    />
                  </div>
                ))}
            </div>
          </section>
        ))}

        <div className="liz-usubmit">
          <Button type="submit" variant="filled" size="lg" trailingIcon="arrow_forward">
            Simulate my bill
          </Button>
          <span className="t-xs" style={{ color: 'var(--text-3)' }}>
            {picked.length === 0 ? 'Tick at least one appliance' : `${picked.length} ticked`}
          </span>
        </div>
      </form>

      <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 26 }}>
        Not sure what you run?{' '}
        <Link href="/plan?step=power" style={{ color: 'var(--primary)', fontWeight: 600 }}>
          Build a whole month instead
        </Link>
        .
      </p>
    </div>
  )
}
