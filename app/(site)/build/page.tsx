import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { computeHouseholdAffordability, basketBreakdown } from '@/lib/calc/household'
import { parseProfile, ARCHETYPES, profileToQuery, archetypeProfile } from '@/lib/calc/profile'
import { locations } from '@/lib/db/queries'
import { APPLIANCES, defaultAppliances } from '@/lib/calc/appliances'
import { NETWORKS, DATA_TIERS, encodeMobilePeople, type MobilePerson } from '@/lib/calc/mobile'
import { TRANSPORT_MODES, TRIP_DISTANCES, TRIP_FREQUENCIES, DEFAULT_FARE_USD } from '@/lib/calc/transport'
import { VEHICLE_CATEGORIES } from '@/lib/calc/vehicle'
import { PageHeader, SectionHeader, Card, Button, Icon } from '@/components/ui'
import { Field, FieldGrid, TextInput, Select, SegmentedField, ChoiceCards, CheckCards, StepActions, CarryForward } from '@/components/form'
import { CostResult } from '@/components/data/CostResult'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Build your cost of living',
  description: 'Answer a few questions about your life and get a monthly cost built from real prices and published tariffs.',
}

/**
 * The builder.
 *
 * It asks what a person can answer from memory — who lives with them, how
 * they get around, what they plug in — and works out the rest from observed
 * prices and published tariffs. It does not ask for kilowatt-hours, monthly
 * data spend or a transport budget, because almost nobody knows those.
 *
 * Steps are skipped when earlier answers make them pointless: no car means
 * no questions about fuel, walking everywhere means no transport questions
 * at all. The URL still carries the whole state, so a half-finished build is
 * shareable and the back button works without JavaScript.
 *
 * Two figures are asked for outright — rent and home internet. Neither can
 * be derived: no rent reference data is held, and the only internet package
 * prices in the database are from 2021. Asking is more honest than guessing.
 */

type StepId = 'household' | 'place' | 'home' | 'travel' | 'travelDetail' | 'power' | 'connect' | 'basket'

/** Which answers each step owns, so a step never submits a key twice. */
const STEP_FIELDS: Record<StepId, string[]> = {
  household: ['adults', 'children'],
  place: ['locationId'],
  home: ['tenure', 'housingMonthly'],
  travel: ['transportMode'],
  travelDetail: ['tripDistance', 'tripFrequency', 'vehicleType', 'farePerTrip', 'commuters'],
  power: ['appliances'],
  connect: ['mobilePeople', 'internetMonthly', 'incomeMonthly', 'incomeCurrency'],
  basket: ['basketExclude', 'basketInclude', 'lifestyle'],
}

const ORDER: StepId[] = ['household', 'place', 'home', 'travel', 'travelDetail', 'power', 'connect', 'basket']

const TITLES: Record<StepId, string> = {
  household: 'Who are you budgeting for?',
  place: 'Where do you live?',
  home: 'What’s your living situation?',
  travel: 'How do you usually get around?',
  travelDetail: 'A bit more about that journey',
  power: 'What do you use at home?',
  connect: 'Phones and internet',
  basket: 'Your monthly shopping',
}

type SP = Record<string, string | string[] | undefined>

function one(sp: SP, k: string): string | undefined {
  const v = sp[k]
  return Array.isArray(v) ? v[0] : v
}

/**
 * Whether a step has anything to ask, given what is already known.
 *
 * Someone who walks everywhere has no distance, frequency, fare or vehicle
 * to tell us about, so the whole step is passed over.
 */
function stepApplies(s: StepId, mode: string | undefined): boolean {
  if (s === 'travelDetail') return mode != null && mode !== 'walk'
  return true
}

/**
 * The form's destination is fixed when the page renders, which is before
 * the user has answered it — so the step that asks how someone travels
 * cannot yet know whether the follow-up applies. It always points at the
 * follow-up, which redirects past itself when there is nothing to ask.
 */
function nextStep(current: StepId, mode: string | undefined): StepId | 'result' {
  for (let i = ORDER.indexOf(current) + 1; i < ORDER.length; i++) {
    const s = ORDER[i]
    if (current === 'travel' && s === 'travelDetail') return s
    if (stepApplies(s, mode)) return s
  }
  return 'result'
}

function prevStep(current: StepId, mode: string | undefined): StepId | null {
  for (let i = ORDER.indexOf(current) - 1; i >= 0; i--) {
    if (stepApplies(ORDER[i], mode)) return ORDER[i]
  }
  return null
}

export default async function BuildPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const step = one(sp, 'step')
  const profile = parseProfile(sp)
  const cities = (await locations('city')).filter((l) => l.isMajor)
  const cityName = cities.find((c) => c.id === profile.locationId)?.name ?? 'Zimbabwe'

  /* Everything answered so far, minus the step marker, to carry forward. */
  const answered: Record<string, string> = {}
  for (const [k, v] of Object.entries(sp)) {
    if (k === 'step' || v == null) continue
    answered[k] = Array.isArray(v) ? v.join(',') : v
  }
  const hrefFor = (s: string) => `/build?${new URLSearchParams({ ...answered, step: s }).toString()}`

  /* ---------------------------------------------------------------- */
  /* Result                                                            */
  /* ---------------------------------------------------------------- */
  if (step === 'result') {
    const { cost, affordability } = await computeHouseholdAffordability(profile, profile.incomeCurrency)
    const q = profileToQuery(profile)

    const household = `${profile.adults} adult${profile.adults === 1 ? '' : 's'}${
      profile.children ? ` · ${profile.children} child${profile.children === 1 ? '' : 'ren'}` : ''
    }`

    return (
      <div className="page" style={{ paddingBottom: 48 }}>
        <PageHeader
          breadcrumb={[{ label: 'Build', href: '/build' }]}
          eyebrow="Your estimate"
          title={`${household} in ${cityName}`}
        />

        <div style={{ marginTop: 24 }}>
          <CostResult
            cost={cost}
            affordability={affordability}
            title={`Monthly cost · ${cityName}`}
            adjustHref={(categoryId) => hrefFor(ADJUST_STEP[categoryId] ?? 'household')}
          />
        </div>

        <section style={{ marginTop: 40 }}>
          <SectionHeader title="Take it further" />
          <div className="liz-grid-tiles">
            <Card href={`/simulate?${q}`} variant="outlined" padding={18}>
              <Icon name="science" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Simulate a change</p>
            </Card>
            <Card href={`/compare?${q}`} variant="outlined" padding={18}>
              <Icon name="compare_arrows" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Compare cities</p>
            </Card>
            <Card href="/contribute" variant="outlined" padding={18}>
              <Icon name="add_circle" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Add a price you paid</p>
            </Card>
          </div>
        </section>
      </div>
    )
  }

  /* ---------------------------------------------------------------- */
  /* Start                                                             */
  /* ---------------------------------------------------------------- */
  if (!step || !ORDER.includes(step as StepId)) {
    return (
      <div className="page page-narrow" style={{ paddingBottom: 48 }}>
        <PageHeader eyebrow="Build" title="What does your life cost?" />

        <div style={{ marginTop: 24, display: 'flex', justifyContent: 'center' }}>
          <Button href="/build?step=household" variant="filled" size="lg" trailingIcon="arrow_forward">
            Start
          </Button>
        </div>

        <section style={{ marginTop: 40 }}>
          <SectionHeader title="Or start from a household like yours" />
          <div className="liz-grid-metrics stagger">
            {ARCHETYPES.map((a) => (
              <Card
                key={a.id}
                href={`/build?${profileToQuery(archetypeProfile(a.id))}&step=result`}
                variant="outlined"
                padding={18}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span className="t-body" style={{ fontWeight: 650 }}>{a.label}</span>
                  <Icon name="arrow_forward" size={16} style={{ color: 'var(--text-3)' }} />
                </div>
                <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 6 }}>{a.description}</p>
              </Card>
            ))}
          </div>
        </section>
      </div>
    )
  }

  /* ---------------------------------------------------------------- */
  /* Steps                                                             */
  /* ---------------------------------------------------------------- */
  const current = step as StepId
  const mode = profile.transportMode

  /* Nothing to ask here for someone who walks, so they never see it. */
  if (current === 'travelDetail' && !stepApplies('travelDetail', mode)) {
    redirect(hrefFor(nextStep('travelDetail', mode)))
  }
  const back = prevStep(current, mode)
  const isLast = current === 'basket'

  /* Defaults are seeded from what the household already told us, so every
     step arrives with a sensible answer already filled in. */
  const basket = current === 'basket' ? await basketBreakdown(profile, profile.incomeCurrency) : []
  const applianceDefaults = profile.appliances ?? defaultAppliances(profile.adults, profile.children)
  const mobileDefaults: MobilePerson[] =
    profile.mobilePeople ?? Array.from({ length: profile.adults }, () => ({ network: 'econet' as const, tier: 'moderate' as const }))

  return (
    <div className="page page-narrow" style={{ paddingBottom: 24 }}>
      <PageHeader breadcrumb={[{ label: 'Build', href: '/build' }]} title={TITLES[current]} />

      <div className="liz-progress" style={{ marginTop: 2, marginBottom: 26 }}>
        <span className="liz-progress__bar" style={{ ['--pct' as string]: `${((ORDER.indexOf(current) + 1) / ORDER.length) * 100}%` }} />
      </div>

      <form method="get" className="anim-rise">
        <CarryForward
          values={Object.fromEntries(
            Object.entries(answered).filter(([k]) => !STEP_FIELDS[current].includes(k)),
          )}
        />
        <input type="hidden" name="step" value={isLast ? 'result' : nextStep(current, mode)} />

        {current === 'household' && (
          <FieldGrid>
            <Field label="Adults">
              <TextInput type="number" name="adults" min={1} max={12} defaultValue={profile.adults} inputMode="numeric" />
            </Field>
            <Field label="Children">
              <TextInput type="number" name="children" min={0} max={12} defaultValue={profile.children} inputMode="numeric" />
            </Field>
          </FieldGrid>
        )}

        {current === 'place' && (
          <Field label="City" span>
            <Select
              name="locationId"
              defaultValue={profile.locationId}
              options={cities.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Field>
        )}

        {current === 'home' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <Field label="Your home" group>
              <ChoiceCards
                name="tenure"
                value={profile.tenure}
                columns={3}
                options={[
                  { value: 'rent', label: 'Renting', icon: 'home_work' },
                  { value: 'own', label: 'I own it', icon: 'home' },
                  { value: 'family', label: 'With family', icon: 'group' },
                ]}
              />
            </Field>

            {/* Rent cannot be derived — no rent reference data is held — so
                it is asked for rather than invented. */}
            <Field
              label="What you pay a month"
              hint="Leave blank if you’d rather not say — it’ll be left out of the total."
            >
              <TextInput
                type="number"
                name="housingMonthly"
                min={0}
                step="any"
                defaultValue={profile.housingMonthly ?? ''}
                placeholder="0"
                prefix="US$"
                inputMode="decimal"
              />
            </Field>
          </div>
        )}

        {current === 'travel' && (
          <Field label="Usually" group>
            <ChoiceCards
              name="transportMode"
              value={mode ?? 'public'}
              columns={2}
              options={TRANSPORT_MODES.map((m) => ({ value: m.id, label: m.label, sub: m.hint, icon: m.icon }))}
            />
          </Field>
        )}

        {current === 'travelDetail' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <Field label="How far, one way" group>
              <ChoiceCards
                name="tripDistance"
                value={profile.tripDistance ?? 'medium'}
                columns={3}
                options={TRIP_DISTANCES.map((d) => ({ value: d.id, label: d.label, sub: `about ${d.km} km` }))}
              />
            </Field>

            <Field label="How often" group>
              <ChoiceCards
                name="tripFrequency"
                value={profile.tripFrequency ?? 'daily-return'}
                columns={2}
                options={TRIP_FREQUENCIES.map((f) => ({ value: f.id, label: f.label }))}
              />
            </Field>

            {(mode === 'car' || mode === 'mixed') && (
              <Field label="Your car">
                <Select
                  name="vehicleType"
                  defaultValue={profile.vehicleType ?? 'saver'}
                  options={Object.entries(VEHICLE_CATEGORIES).map(([k, v]) => ({
                    value: k,
                    label: `${v.label} · ${v.kmPerLitre} km/l`,
                  }))}
                />
              </Field>
            )}

            {(mode === 'public' || mode === 'mixed') && (
              <>
                <Field label="Fare for one trip" hint="Fares aren’t collected as data — change this to what you pay.">
                  <TextInput
                    type="number"
                    name="farePerTrip"
                    min={0}
                    step="any"
                    defaultValue={profile.farePerTrip ?? DEFAULT_FARE_USD}
                    prefix="US$"
                    inputMode="decimal"
                  />
                </Field>
                <Field label="How many of you travel this way">
                  <TextInput type="number" name="commuters" min={1} max={12} defaultValue={profile.commuters ?? profile.adults} inputMode="numeric" />
                </Field>
              </>
            )}
          </div>
        )}

        {current === 'power' && (
          <Field label="Tick what you have" group>
            <CheckCards
              name="appliances"
              values={applianceDefaults}
              columns={2}
              options={APPLIANCES.map((a) => ({ value: a.id, label: a.label, sub: a.usageNote }))}
            />
          </Field>
        )}

        {current === 'connect' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <Field label="Phones in the household" group>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {mobileDefaults.map((m, i) => (
                  <div key={i} className="liz-personrow">
                    <Select
                      name={`mobileNetwork${i}`}
                      defaultValue={m.network}
                      options={NETWORKS.map((n) => ({ value: n.id, label: n.label }))}
                    />
                    <Select
                      name={`mobileTier${i}`}
                      defaultValue={m.tier}
                      options={DATA_TIERS.map((t) => ({ value: t.id, label: t.label }))}
                    />
                  </div>
                ))}
              </div>
            </Field>

            {/* Internet package prices held are all from 2021, so the figure
                has to come from the user. */}
            <Field label="Home internet a month" hint="Leave blank if you don’t have it.">
              <TextInput
                type="number"
                name="internetMonthly"
                min={0}
                step="any"
                defaultValue={profile.internetMonthly ?? ''}
                placeholder="0"
                prefix="US$"
                inputMode="decimal"
              />
            </Field>

            <FieldGrid>
              <Field label="Monthly take-home" hint="Optional — shows what the total leaves over.">
                <TextInput type="number" name="incomeMonthly" min={0} step="any" defaultValue={profile.incomeMonthly || ''} placeholder="0" inputMode="decimal" />
              </Field>
              <Field label="Paid in" group>
                <SegmentedField
                  name="incomeCurrency"
                  value={profile.incomeCurrency}
                  options={[{ value: 'USD', label: 'USD' }, { value: 'ZWG', label: 'ZiG' }]}
                />
              </Field>
            </FieldGrid>
          </div>
        )}

        {current === 'basket' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <Field label="Spending level" group>
              <SegmentedField
                name="lifestyle"
                value={profile.lifestyle}
                options={[
                  { value: 'lean', label: 'Lean' },
                  { value: 'modest', label: 'Typical' },
                  { value: 'comfortable', label: 'Comfortable' },
                ]}
              />
            </Field>

            <Field label="Untick anything you don’t buy" group>
              {/* Submits what to keep, so the tick means what it looks
                  like it means. The empty hidden value makes "none of
                  these" a value the form actually sends. */}
              <input type="hidden" name="basketInclude" value="" />
              <div className="liz-basket">
                {basket.map((row) => (
                  <label key={row.key} className="liz-basket__row">
                    <input
                      type="checkbox"
                      name="basketInclude"
                      value={row.key}
                      defaultChecked={!row.excluded}
                    />
                    <span className="liz-basket__mark" aria-hidden="true" />
                    <span className="liz-basket__body">
                      <span className="liz-basket__label">{row.label}</span>
                      <span className="liz-basket__qty">{row.qty} {row.unit} a month</span>
                    </span>
                    <span className="liz-basket__cost num">
                      {row.cost != null ? `$${row.cost.toFixed(2)}` : 'no price'}
                    </span>
                  </label>
                ))}
              </div>
            </Field>
          </div>
        )}

        <StepActions
          backHref={back ? hrefFor(back) : '/build'}
          submitLabel={isLast ? 'See my estimate' : 'Continue'}
        />
      </form>
    </div>
  )
}

/** Which step an estimate came from, so "Adjust" lands on the right question. */
const ADJUST_STEP: Record<string, string> = {
  housing: 'home',
  food: 'basket',
  electricity: 'power',
  transport: 'travel',
  communications: 'connect',
}
