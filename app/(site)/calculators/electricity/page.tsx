import type { Metadata } from 'next'
import Link from 'next/link'
import { adviseElectricity, loadElectricityTariff } from '@/lib/calc/electricity'
import {
  APPLIANCES, APPLIANCE_ICON, DEFAULT_PATTERN, DEFAULT_WINDOW, USAGE_PATTERN_MAP,
  suggestionsFor, windowHours, type ClockWindow,
} from '@/lib/calc/appliances'
import { fmtMoney, fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, EmptyState, Icon } from '@/components/ui'
import { KeyValue, StatusChip } from '@/components/data'
import { ApplianceCard } from '@/components/appliance-card'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Work out my ZESA bill',
  description: 'Tick what you run, say roughly when, and see what a month costs in US dollars and ZiG.',
}

const GROUPS: { key: string; label: string; hint: string; icon: string }[] = [
  { key: 'essential', label: 'Around the house', hint: 'Most homes run these', icon: 'home' },
  { key: 'kitchen', label: 'Kitchen and laundry', hint: 'Cooking, boiling, washing', icon: 'restaurant' },
  { key: 'comfort', label: 'Heating, water and air', hint: 'Usually the expensive ones', icon: 'water_drop' },
]

/** The home the picker opens on, as a link straight to its answer. */
const TYPICAL: string[] = ['fridge', 'lights', 'tv', 'kettle', 'stove']

const TYPICAL_HREF = `/calculators/electricity?${new URLSearchParams([
  ['people', '3'],
  ...TYPICAL.map((id) => [`on_${id}`, '1'] as [string, string]),
  ['go', '1'],
]).toString()}`

/** "20-6" back into a window, ignoring anything that is not two hours. */
function parseWindow(raw: string | undefined): ClockWindow | null {
  if (!raw) return null
  const m = raw.match(/^(\d{1,2})-(\d{1,2})$/)
  if (!m) return null
  const from = Number(m[1])
  const to = Number(m[2])
  if (from > 23 || to > 23) return null
  return { from, to }
}

/**
 * A ZESA bill from what you run, not from a number you had to work out.
 *
 * The appliances are a grid of tiles you tick, grouped by where they live
 * in a house. Adjusting one happens in a dialog over the page rather than
 * inline: every appliance used to carry its own slider whether or not you
 * owned it, which put about fourteen hundred pixels of controls between
 * the reader and the button.
 *
 * What it refuses to do:
 *
 * It does not ask for kilowatt-hours. To answer that you must already know
 * your consumption, and if you knew it you would not need the page.
 *
 * It does not make the clock arithmetic your problem. The geyser goes on at
 * five and off at seven, and that is what you tell it — the hours are ours
 * to work out, including across midnight.
 *
 * And it does not show an answer before one is asked for. Numbers sitting
 * on screen while somebody is still ticking boxes are answering a question
 * nobody put.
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

  const chosen = APPLIANCES.map((a) => {
    const win = parseWindow(one(`w_${a.id}`)) ?? DEFAULT_WINDOW[a.id] ?? null

    /* A clock appliance's hours are whatever its window says, so the two
       can never drift apart — the window is the answer, the hours are the
       arithmetic we do on it. */
    const raw = one(`h_${a.id}`)
    const fromUrl = raw != null ? Number(raw) : null
    const preset = USAGE_PATTERN_MAP.get(DEFAULT_PATTERN[a.id])?.hoursPerDay ?? 2
    const stated = Number.isFinite(fromUrl) && fromUrl != null ? Math.max(0, Math.min(24, fromUrl)) : null

    return {
      appliance: a,
      /* Before the first run, open on a plausible home rather than an
         empty one — otherwise the reader builds a house before the page
         will tell them anything. */
      on: simulated || one(`on_${a.id}`) != null
        ? one(`on_${a.id}`) === '1'
        : TYPICAL.includes(a.id),
      hours: stated ?? (a.usageStyle === 'clock' && win ? windowHours(win) : preset),
      window: win,
    }
  })

  const picked = chosen.filter((c) => c.on)

  const advice = simulated && picked.length
    ? await adviseElectricity(picked.map((c) => ({ id: c.appliance.id, hoursPerDay: c.hours })), people, 0)
    : null

  const carry = new URLSearchParams()
  carry.set('people', String(people))
  for (const c of chosen) {
    if (c.on) carry.set(`on_${c.appliance.id}`, '1')
    carry.set(`h_${c.appliance.id}`, String(c.hours))
    if (c.window) carry.set(`w_${c.appliance.id}`, `${c.window.from}-${c.window.to}`)
  }

  /* ------------------------- Results ------------------------- */
  if (advice) {
    /* The same home, in the planner's vocabulary. */
    const handoff = new URLSearchParams()
    handoff.set('appliances', picked.map((c) => c.appliance.id).join(','))
    for (const c of picked) handoff.set(`h_${c.appliance.id}`, String(c.hours))
    /* The household deliberately does not come across.
     *
     * This page asks "who lives there?" to scale cooking and washing,
     * and knows only a head count — it never asks how many are
     * children. Turning three people into "two adults, no children"
     * would answer the planner's household question from one the
     * reader was asked about electricity, and quietly set the basis for
     * their food and everyday-costs lines too. The appliance hours
     * already carry everything this page actually established. */
    handoff.set('step', 'result')
    const budgetHref = `/plan?${handoff.toString()}`

    const detailHref = `/calculators/electricity?${carry.toString()}&go=1&detail=1`
    const editHref = `/calculators/electricity?${carry.toString()}`
    const biggest = advice.lines[0]
    const perUnit = advice.kwh > 0 ? advice.usd / advice.kwh : 0

    return (
      <div className="page" style={{ paddingBottom: 44 }}>
        <PageHeader
          breadcrumb={[{ label: 'Calculators', href: '/calculators' }, { label: 'Electricity', href: editHref }]}
          title="Your ZESA bill"
          chips={<><StatusChip status="official" size="md" /><Chip icon="calendar_month">Tariff from {fmtDate(tariff.validFrom)}</Chip></>}
        />

        {/* The answer and the facts behind it, side by side on anything
            wider than a phone — the figure should not need a scroll to
            reach its own context. */}
        <div className="liz-bill">
          <div className="liz-bill__main">
            <span className="liz-band__eyebrow">About a month</span>
            <p className="liz-bill__figure num">{fmtMoney(advice.usd, 'USD', { decimals: 2 })}</p>
            {advice.zwg != null && (
              <p className="t-body num liz-bill__alt">
                {fmtMoney(advice.zwg, 'ZWG', { decimals: 2 })} at the government rate
              </p>
            )}
            <p className="liz-bill__note">
              {picked.length} {picked.length === 1 ? 'appliance' : 'appliances'} in a home of {people}.
              You do not have to buy it all at once — this is a full month.
            </p>
          </div>

          <div className="liz-bill__side">
            <div className="liz-bill__stat">
              <span className="liz-bill__stat-k">Units a month</span>
              <span className="liz-bill__stat-v num">{advice.kwh}</span>
            </div>
            <div className="liz-bill__stat">
              <span className="liz-bill__stat-k">Average per unit</span>
              <span className="liz-bill__stat-v num">{fmtMoney(perUnit, 'USD', { decimals: 3 })}</span>
            </div>
            {biggest && (
              <div className="liz-bill__stat">
                <span className="liz-bill__stat-k">Biggest user</span>
                <span className="liz-bill__stat-v">{biggest.label}</span>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
          {!showDetail && (
            <Button href={detailHref} variant="filled" trailingIcon="arrow_forward">
              Show what each appliance uses
            </Button>
          )}
          <Button href={editHref} variant="text" icon="tune">Change something</Button>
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
              <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 10 }}>
                The shares add up to your whole bill. The savings do not — because the tariff is
                stepped, every appliance can fairly claim to be the one pushing you into the dearest
                band. Each saving is true on its own.
              </p>
            </section>

            {/* Tips and bands share a row on a wide screen rather than
                stacking into another two screens of scrolling. */}
            <div className="liz-bill__cols">
              {advice.tips.length > 0 && (
                <section>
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

              <section>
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
            </div>
          </>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 32 }}>
          {/* The whole working comes with it, translated.
              This page names a ticked appliance `on_fridge=1`; the
              planner reads a single `appliances=fridge,lights` list. A
              first attempt handed over this page's own parameters and
              the planner quietly ignored every one of them — the
              calculator said US$34.50 and the budget said US$15–25 for
              the same home, which is the two-engines-disagreeing
              failure in miniature. Hours already share a name. */}
          <Button href={budgetHref} variant="filled" trailingIcon="arrow_forward">
            Put this in a full monthly budget
          </Button>
          <Button href="/cost-of-living/electricity" variant="text" icon="bolt">See the full tariff</Button>
        </div>
      </div>
    )
  }

  /* ------------------------- Picker ------------------------- */
  return (
    <div className="page" style={{ paddingBottom: 110 }}>
      <PageHeader
        breadcrumb={[{ label: 'Calculators', href: '/calculators' }, { label: 'Electricity', href: '/calculators/electricity' }]}
        title="Work out my ZESA bill"
        chips={<><StatusChip status="official" size="md" /><Chip icon="calendar_month">Tariff from {fmtDate(tariff.validFrom)}</Chip></>}
      />

      {/* A figure for someone who has not come to fill in a form.
          The page is right that it should not print an answer while
          somebody is still ticking boxes — an unasked answer is noise.
          But a good many readers arrive wanting to know roughly what a
          month costs and have no intention of describing their kitchen,
          and for them two taps is one too many. This is a question they
          asked, on a home the page describes out loud, and it leaves
          every box below exactly where they were. */}
      <Card variant="filled" padding={16} style={{ marginTop: 18 }}>
        <div className="liz-quickrow">
          <div style={{ minWidth: 0 }}>
            <p className="t-sm" style={{ fontWeight: 650 }}>Not sure yet?</p>
            <p className="t-xs" style={{ color: 'var(--text-2)', marginTop: 3 }}>
              See what a home of three pays running a fridge, lights, a television, a kettle and an
              electric stove — then change it.
            </p>
          </div>
          <Button href={TYPICAL_HREF} variant="tonal" size="sm" trailingIcon="arrow_forward">
            Show me that
          </Button>
        </div>
      </Card>

      <form method="get" style={{ marginTop: 18 }}>
        <input type="hidden" name="go" value="1" />

        {/* Step one, kept to a single line so it never looks like a form of
            its own. */}
        <section className="liz-step">
          <div className="liz-step__num" aria-hidden>1</div>
          <div className="liz-step__body">
            <h2 className="liz-step__title">Who lives there?</h2>
            <p className="liz-step__hint">Only cooking, boiling and washing scale with people. The fridge does not.</p>
            <select id="people" name="people" defaultValue={String(people)} className="liz-usel" style={{ marginTop: 10, maxWidth: 220 }}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>{n === 8 ? '8 or more people' : n === 1 ? 'Just me' : `${n} people`}</option>
              ))}
            </select>
          </div>
        </section>

        <section className="liz-step" style={{ marginTop: 14 }}>
          <div className="liz-step__num" aria-hidden>2</div>
          <div className="liz-step__body">
            <h2 className="liz-step__title">What do you run?</h2>
            <p className="liz-step__hint">
              Tap what you have. Each one opens so you can say roughly when it is on — no meter
              reading, no units.
            </p>
          </div>
        </section>

        {GROUPS.map((g) => (
          <section key={g.key} id={g.key} className="liz-apgroup">
            <h3 className="liz-ugroup">
              <Icon name={g.icon} size={15} />
              {g.label}
              {g.hint && <span className="liz-ugroup__hint">{g.hint}</span>}
            </h3>
            <div className="liz-apgrid">
              {chosen
                .filter((c) => c.appliance.group === g.key)
                .map(({ appliance, on, hours, window }) => (
                  <ApplianceCard
                    key={appliance.id}
                    id={appliance.id}
                    label={appliance.label}
                    icon={APPLIANCE_ICON[appliance.id]}
                    style={appliance.usageStyle}
                    suggestions={suggestionsFor(appliance.id)}
                    defaultOn={on}
                    defaultHours={hours}
                    defaultWindow={appliance.usageStyle === 'clock' ? window : null}
                  />
                ))}
            </div>
          </section>
        ))}

        <div className="liz-usubmit">
          <Button type="submit" variant="filled" size="lg" trailingIcon="arrow_forward">
            Simulate my bill
          </Button>
          <span className="t-xs" style={{ color: 'var(--text-3)' }}>
            {picked.length === 0 ? 'Tap at least one appliance' : `${picked.length} selected`}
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
