import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { computeHouseholdAffordability, basketBreakdown } from '@/lib/calc/household'
import { parseProfile, profileToQuery } from '@/lib/calc/profile'
import { locations, searchGroceryItems, groceryItemsByIds } from '@/lib/db/queries'
import { APPLIANCES, defaultAppliances } from '@/lib/calc/appliances'
import { NETWORKS, bundlesForNetwork, hasOwnPrices, type MobilePerson } from '@/lib/calc/mobile'
import { TRANSPORT_MODES, TRIP_DISTANCES, TRIP_FREQUENCIES, DEFAULT_FARE_USD } from '@/lib/calc/transport'
import { VEHICLE_CATEGORIES } from '@/lib/calc/vehicle'
import { fmtMoney } from '@/lib/format'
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
 * One question at a time, each answered before the next appears. It asks
 * what a person can answer from memory — who lives with them, how they get
 * around, what they plug in, which bundle they buy — and works out the rest
 * from observed prices and published tariffs. It never asks for
 * kilowatt-hours, monthly data spend or a transport budget.
 *
 * Nothing is filled in on someone's behalf beyond the household they chose.
 * Steps are skipped only when an earlier answer makes them meaningless:
 * walking everywhere means no travel questions at all.
 *
 * The URL carries the whole state, so a half-finished build is shareable and
 * the back button works without JavaScript.
 *
 * Two figures are asked for outright — rent and home internet. Neither can
 * be derived: no rent reference data is held, and the only internet package
 * prices in the database are from 2021. Asking is more honest than guessing.
 */

type StepId =
  | 'household' | 'place' | 'home' | 'travel' | 'travelDetail'
  | 'power' | 'connect' | 'bundles' | 'basket'

/** Which answers each step owns, so a step never submits a key twice. */
const STEP_FIELDS: Record<StepId, string[]> = {
  household: ['adults', 'children'],
  place: ['locationId'],
  home: ['tenure', 'housingMonthly'],
  travel: ['transportMode'],
  travelDetail: ['tripDistance', 'tripFrequency', 'vehicleType', 'farePerTrip', 'commuters'],
  power: ['appliances'],
  connect: ['phoneCount', 'internetMonthly', 'incomeMonthly', 'incomeCurrency'],
  bundles: ['mobilePeople'],
  basket: ['basketExclude', 'basketInclude', 'basketExtra', 'lifestyle', 'q'],
}

const ORDER: StepId[] = [
  'household', 'place', 'home', 'travel', 'travelDetail',
  'power', 'connect', 'bundles', 'basket',
]

const TITLES: Record<StepId, string> = {
  household: 'Who are you budgeting for?',
  place: 'Where do you live?',
  home: 'What’s your living situation?',
  travel: 'How do you usually get around?',
  travelDetail: 'A bit more about that journey',
  power: 'What do you use at home?',
  connect: 'Phones and internet',
  bundles: 'Pick each bundle',
  basket: 'Your monthly shopping',
}

type SP = Record<string, string | string[] | undefined>

function one(sp: SP, k: string): string | undefined {
  const v = sp[k]
  return Array.isArray(v) ? v[0] : v
}

/**
 * Whether a step renders this field itself.
 *
 * A field a step renders must not also ride along as a hidden input, or the
 * browser submits it twice and the stale copy wins. The phone fields are
 * named by index — mobileNetwork0, mobileBundle1 — so they cannot be listed
 * one by one.
 */
function ownsField(step: StepId, key: string): boolean {
  if (STEP_FIELDS[step].includes(key)) return true
  if (step === 'connect' || step === 'bundles') return /^mobile(Network|Bundle)\d+$/.test(key)
  return false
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
            {HOUSEHOLD_PRESETS.map((h) => (
              <Card
                key={h.label}
                href={`/build?adults=${h.adults}&children=${h.children}&step=place`}
                variant="outlined"
                padding={18}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span className="t-body" style={{ fontWeight: 650 }}>{h.label}</span>
                  <Icon name="arrow_forward" size={16} style={{ color: 'var(--text-3)' }} />
                </div>
                <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 6 }}>{h.sub}</p>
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

  /* How many phones to ask about. One per adult is where the question
     starts, not an answer assumed on their behalf. */
  const phoneCount = Math.max(
    0,
    Math.min(12, Number(one(sp, 'phoneCount') ?? profile.mobilePeople?.length ?? profile.adults) || 0),
  )
  const phones: MobilePerson[] = Array.from({ length: phoneCount }, (_, i) =>
    profile.mobilePeople?.[i] ?? { network: 'econet' as const, bundleItemId: '' },
  )

  /* Real offers, per person's network. Only Econet's are collected, so the
     others show that ladder and say so rather than implying otherwise. */
  const bundleLists =
    current === 'bundles'
      ? await Promise.all(
          phones.map(async (p) => ({ person: p, list: await bundlesForNetwork(p.network, profile.incomeCurrency) })),
        )
      : []

  /* Basket: the standard list, whatever the user has added, and any search
     they are running right now. */
  const basket = current === 'basket' ? await basketBreakdown(profile, profile.incomeCurrency) : []
  const extraIds = Object.keys(profile.basketExtra ?? {})
  const extras = current === 'basket' && extraIds.length ? await groceryItemsByIds(extraIds) : []
  const query = (one(sp, 'q') ?? '').trim()
  const searchHits = current === 'basket' && query ? await searchGroceryItems(query) : []
  const alreadyAdded = new Set(extraIds)

  const applianceDefaults = profile.appliances ?? defaultAppliances(profile.adults, profile.children)

  return (
    <div className="page page-narrow" style={{ paddingBottom: 24 }}>
      <PageHeader breadcrumb={[{ label: 'Build', href: '/build' }]} title={TITLES[current]} />

      <div className="liz-progress" style={{ marginTop: 2, marginBottom: 26 }}>
        <span
          className="liz-progress__bar"
          style={{ ['--pct' as string]: `${((ORDER.indexOf(current) + 1) / ORDER.length) * 100}%` }}
        />
      </div>

      {/* Search is its own form: a form cannot be nested inside another, and
          the step's own answers must not submit when someone is only
          looking something up. */}
      {current === 'basket' && (
        <form method="get" className="liz-search" style={{ marginBottom: 22 }}>
          <CarryForward
            values={Object.fromEntries(Object.entries(answered).filter(([k]) => k !== 'q'))}
          />
          <input type="hidden" name="step" value="basket" />
          <TextInput type="search" name="q" defaultValue={query} placeholder="Search for something to add" />
          <Button type="submit" variant="tonal" icon="search">Search</Button>
        </form>
      )}

      {current === 'basket' && query && (
        <div style={{ marginBottom: 26 }}>
          <p className="t-label" style={{ marginBottom: 8 }}>
            {searchHits.length ? `${searchHits.length} match${searchHits.length === 1 ? '' : 'es'}` : 'Nothing matches that'}
          </p>
          {searchHits.length > 0 && (
            <div className="liz-basket">
              {searchHits.map((hit) => {
                /* Adding is a link, not a form control: it must not be
                   swallowed by the step's own submit. */
                const nextExtra = { ...(profile.basketExtra ?? {}), [hit.id]: 1 }
                const href = `/build?${new URLSearchParams({
                  ...answered,
                  basketExtra: Object.entries(nextExtra).map(([k, v]) => `${k}:${v}`).join(','),
                  step: 'basket',
                  q: query,
                }).toString()}`
                return (
                  <div key={hit.id} className="liz-basket__row">
                    <span className="liz-basket__body">
                      <span className="liz-basket__label">{hit.name}</span>
                      <span className="liz-basket__qty">
                        {hit.median != null && hit.currency
                          ? `${fmtMoney(hit.median, hit.currency)}${hit.unit ? ` per ${hit.unit}` : ''}`
                          : 'No current price'}
                      </span>
                    </span>
                    {/* An item we cannot price would add a row worth
                        nothing, so it is shown — so the search does not
                        look broken — but not addable. */}
                    {hit.median == null ? (
                      <span className="t-xs" style={{ color: 'var(--text-3)' }}>Can’t price</span>
                    ) : alreadyAdded.has(hit.id) ? (
                      <span className="t-xs" style={{ color: 'var(--text-3)' }}>Added</span>
                    ) : (
                      <Link href={href} className="liz-basket__add">Add</Link>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      <form method="get" className="anim-rise">
        <CarryForward
          values={Object.fromEntries(Object.entries(answered).filter(([k]) => !ownsField(current, k)))}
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
            <Field label="How many phones in the household">
              <TextInput type="number" name="phoneCount" min={0} max={12} defaultValue={phoneCount} inputMode="numeric" />
            </Field>

            {phones.length > 0 && (
              <Field label="Which network is each on" group>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {phones.map((m, i) => (
                    <div key={i} className="liz-personrow liz-personrow--single">
                      <span className="t-sm" style={{ color: 'var(--text-3)', alignSelf: 'center' }}>
                        {i === 0 ? 'You' : `Person ${i + 1}`}
                      </span>
                      <Select
                        name={`mobileNetwork${i}`}
                        defaultValue={m.network}
                        options={NETWORKS.map((n) => ({ value: n.id, label: n.label }))}
                      />
                    </div>
                  ))}
                </div>
              </Field>
            )}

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

        {current === 'bundles' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 30 }}>
            {bundleLists.length === 0 && (
              <p className="t-body" style={{ color: 'var(--text-2)' }}>No phones to price.</p>
            )}
            {bundleLists.map(({ person, list }, i) => (
              <div key={i}>
                {/* The network travels with the choice so the two cannot
                    drift apart if someone goes back and changes it. */}
                <input type="hidden" name={`mobileNetwork${i}`} value={person.network} />

                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 9, flexWrap: 'wrap' }}>
                  <span className="t-label">{i === 0 ? 'You' : `Person ${i + 1}`}</span>
                  <span className="t-xs" style={{ color: 'var(--text-3)' }}>
                    {NETWORKS.find((n) => n.id === person.network)?.label}
                    {!hasOwnPrices(person.network) && ' — showing Econet prices'}
                  </span>
                </div>

                {list.length === 0 ? (
                  <p className="t-sm" style={{ color: 'var(--text-3)' }}>No current bundles held.</p>
                ) : (
                  <div className="liz-bundles">
                    {list.map((bundle) => (
                      <label key={bundle.itemId + bundle.price} className="liz-bundle">
                        <input
                          type="radio"
                          name={`mobileBundle${i}`}
                          value={bundle.itemId}
                          defaultChecked={person.bundleItemId === bundle.itemId}
                        />
                        <span className="liz-bundle__mark" aria-hidden="true" />
                        <span className="liz-bundle__body">
                          <span className="liz-bundle__name">{bundle.name}</span>
                          <span className="liz-bundle__size">
                            {bundle.gb < 1 ? `${Math.round(bundle.gb * 1024)} MB` : `${bundle.gb} GB`}
                          </span>
                        </span>
                        <span className="liz-bundle__price num">
                          {fmtMoney(bundle.price, bundle.currency)}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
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

            {extras.length > 0 && (
              <Field label="You added" group>
                {/* Quantities ride in one packed field so a row can be set
                    to zero to drop it without a second control. */}
                <div className="liz-basket">
                  {extras.map((x) => (
                    <div key={x.id} className="liz-basket__row">
                      <span className="liz-basket__body">
                        <span className="liz-basket__label">{x.name}</span>
                        <span className="liz-basket__qty">
                          {fmtMoney(x.median, x.currency)} {x.unit ? `per ${x.unit}` : ''}
                        </span>
                      </span>
                      <input
                        className="liz-input liz-basket__num"
                        type="number"
                        name={`extraQty_${x.id}`}
                        min={0}
                        step="any"
                        defaultValue={profile.basketExtra?.[x.id] ?? 1}
                        inputMode="decimal"
                        aria-label={`Monthly quantity of ${x.name}`}
                      />
                    </div>
                  ))}
                </div>
              </Field>
            )}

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
                      {row.cost != null ? fmtMoney(row.cost, profile.incomeCurrency) : 'no price'}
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

/**
 * Household shortcuts.
 *
 * They set who lives there and stop. Filling in the housing type, the
 * appliances, the car and the spending level too — as these once did, on
 * the way to a finished result — hands someone a total for a household
 * nobody described.
 */
const HOUSEHOLD_PRESETS = [
  { label: 'Just me', sub: '1 adult', adults: 1, children: 0 },
  { label: 'Couple', sub: '2 adults', adults: 2, children: 0 },
  { label: 'Family of four', sub: '2 adults · 2 children', adults: 2, children: 2 },
  { label: 'One parent, two children', sub: '1 adult · 2 children', adults: 1, children: 2 },
]

/** Which step an estimate came from, so "Adjust" lands on the right question. */
const ADJUST_STEP: Record<string, string> = {
  housing: 'home',
  food: 'basket',
  electricity: 'power',
  transport: 'travel',
  communications: 'connect',
}
