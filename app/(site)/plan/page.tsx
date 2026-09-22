import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { LIFESTYLES, TENURES, type Budget, type BudgetProfile, type Lifestyle, type Tenure } from '@/lib/calc/budget'
import { planBudget } from '@/lib/home-data'
import { formatRange } from '@/lib/calc/range'
import { suburbsOf, suggestHome } from '@/lib/calc/housing'
import { PROPERTY_TYPES } from '@/data/housing'
import { APPLIANCES, DEFAULT_PATTERN, USAGE_PATTERN_MAP, patternsFor, type ApplianceId } from '@/lib/calc/appliances'
import { TRANSPORT_MODES, TRIP_DISTANCES, TRIP_FREQUENCIES, DEFAULT_FARE_USD, type TransportMode, type TripDistance, type TripFrequency } from '@/lib/calc/transport'
import { VEHICLE_CATEGORIES } from '@/lib/calc/vehicle'
import { NETWORKS, bundlesForNetwork, hasOwnPrices, type Network } from '@/lib/calc/mobile'
import { locations, shoppableItems, searchGroceryItems } from '@/lib/db/queries'
import { groupByAisle, aisleFor, type AisleId } from '@/lib/taxonomy/aisles'
import { ProductPick } from '@/components/shop/ProductTile'
import { PageHeader, SectionHeader, Card, Chip, Icon } from '@/components/ui'
import { Field, FieldGrid, TextInput, Select, ChoiceCards, CheckCards, StepActions, CarryForward } from '@/components/form'
import { BudgetResult } from '@/components/data/BudgetResult'
import { computeLevers, biggestVariable } from '@/lib/calc/levers'
import { RememberSituation } from '@/components/home/RememberSituation'
import { encodeSituation, situationFrom } from '@/lib/situation'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Life in Zimbabwe Simulator',
  description: 'Answer one question at a time and see what that life costs.',
}

/**
 * One question per screen.
 *
 * The flow used to ask where and who, then compute a whole life from two
 * answers — appliances, fares, bundles and shopping all decided by a
 * preset the user never saw. That produced a confident number about
 * somebody else. Now each part is asked for, in its own step, and nothing
 * is assumed on the user's behalf without them passing through the screen
 * that sets it.
 *
 * It also fixes a plainer bug. City and suburb used to sit in the same
 * form, so changing the city did not change the suburb list — you picked
 * Harare and were still offered Bulawayo's suburbs, because the list was
 * rendered before your answer was submitted. Anything that depends on an
 * earlier answer is now on a later screen: suburbs after the city, phone
 * bundles after the network.
 */

type SP = Record<string, string | string[] | undefined>

function one(sp: SP, k: string): string | undefined {
  const v = sp[k]
  return Array.isArray(v) ? v[0] : v
}

function many(sp: SP, k: string): string[] {
  const v = sp[k]
  const raw = Array.isArray(v) ? v : v != null ? [v] : []
  return raw.flatMap((s) => s.split(',')).map((s) => s.trim()).filter(Boolean)
}

function num(sp: SP, k: string, fallback: number): number {
  const n = Number(one(sp, k))
  return Number.isFinite(n) ? n : fallback
}

/**
 * Per-appliance hours, as the electricity calculator writes them.
 *
 * Without this the planner read the appliance list and dropped the
 * hours, so a reader who worked out their bill properly — geyser on
 * for one hour, not six — and then pressed "put this in a budget" got a
 * different number than the one they had just been shown.
 */
function applianceHoursFrom(sp: SP): Partial<Record<ApplianceId, number>> | undefined {
  const out: Partial<Record<ApplianceId, number>> = {}
  for (const [key, raw] of Object.entries(sp)) {
    if (!key.startsWith('h_')) continue
    const n = Number(Array.isArray(raw) ? raw[0] : raw)
    if (Number.isFinite(n) && n >= 0 && n <= 24) out[key.slice(2) as ApplianceId] = n
  }
  return Object.keys(out).length ? out : undefined
}

/** The whole plan lives in the URL, so it can be shared or bookmarked. */
function readProfile(sp: SP): BudgetProfile {
  const lifestyle = (one(sp, 'lifestyle') ?? 'balanced') as Lifestyle
  const shortcut = parseHousehold(one(sp, 'household'))
  const appliances = many(sp, 'appliances') as ApplianceId[]
  const network = one(sp, 'network') as Network | undefined
  const bundleItemId = one(sp, 'bundleItemId')

  const adults = one(sp, 'adults') ? Math.max(1, Math.min(12, num(sp, 'adults', 1))) : shortcut?.adults ?? 1

  /* How many phones the household buys for.
   *
   * Defaults to one per adult, which is what the budget engine assumes
   * when nobody has chosen a bundle. Picking a bundle used to replace
   * that with a single phone for the whole household — so answering the
   * question made the bill go DOWN for a couple, which is the wrong way
   * round and is not what anybody meant by "which bundle do you buy".
   */
  const phoneCount = one(sp, 'phoneCount')
    ? Math.max(0, Math.min(12, num(sp, 'phoneCount', adults)))
    : adults

  return {
    cityId: one(sp, 'cityId') ?? 'bulawayo-city',
    suburbId: one(sp, 'suburbId') || null,
    adults,
    children: one(sp, 'children') ? Math.max(0, Math.min(12, num(sp, 'children', 0))) : shortcut?.children ?? 0,
    lifestyle: LIFESTYLES.some((l) => l.id === lifestyle) ? lifestyle : 'balanced',
    /* Present but empty means "I have none of these", which is different
       from never having been asked. Only the latter falls back to a
       preset, so the key has to be absent, not empty. */
    appliances: sp.appliances !== undefined ? appliances : undefined,
    /* Hours come across as `h_<id>`, which is the naming the electricity
       calculator already uses — so its result can be handed to a budget
       without a translation layer, and the two produce the same
       figure. */
    applianceHours: applianceHoursFrom(sp),
    transportMonthly: one(sp, 'transportMonthly') ? num(sp, 'transportMonthly', 0) : undefined,
    transportMode: (one(sp, 'transportMode') as TransportMode) || undefined,
    tripDistance: (one(sp, 'tripDistance') as TripDistance) || undefined,
    tripFrequency: (one(sp, 'tripFrequency') as TripFrequency) || undefined,
    vehicleType: (one(sp, 'vehicleType') as BudgetProfile['vehicleType']) || undefined,
    farePerTrip: one(sp, 'farePerTrip') ? num(sp, 'farePerTrip', DEFAULT_FARE_USD) : undefined,
    phones:
      network && bundleItemId
        ? Array.from({ length: phoneCount }, () => ({ network, bundleItemId }))
        : undefined,
    includeEssentials: one(sp, 'essentials') === 'yes',
    /* Absent means they have not reached the step; present-and-empty
       means they cleared the list, which is a different answer. */
    foodItems: sp.foodItems !== undefined ? many(sp, 'foodItems') : undefined,
    /* How the home is held. An unrecognised value is somebody's stale
       link, not an answer, so it falls back to renting rather than
       throwing. */
    tenure: TENURES.some((t) => t.id === one(sp, 'tenure'))
      ? (one(sp, 'tenure') as Tenure)
      : undefined,
    housingMonthly: one(sp, 'housingMonthly') ? num(sp, 'housingMonthly', 0) : undefined,
    /* The lines only the household knows. Zero is a real answer here —
       somebody with no school fees saying so is different from somebody
       who never reached the question — so an entered 0 is kept and an
       absent parameter stays undefined. */
    waterMonthly: one(sp, 'waterMonthly') ? num(sp, 'waterMonthly', 0) : undefined,
    schoolMonthly: one(sp, 'schoolMonthly') ? num(sp, 'schoolMonthly', 0) : undefined,
    healthMonthly: one(sp, 'healthMonthly') ? num(sp, 'healthMonthly', 0) : undefined,
    extraMonthly: one(sp, 'extraMonthly') ? num(sp, 'extraMonthly', 0) : undefined,
    extraLabel: one(sp, 'extraLabel')?.slice(0, 40) || undefined,
    internetMonthly: one(sp, 'internetMonthly') ? num(sp, 'internetMonthly', 0) : undefined,
    incomeMonthly: one(sp, 'incomeMonthly') ? num(sp, 'incomeMonthly', 0) : undefined,
    bedrooms: one(sp, 'bedrooms') ? num(sp, 'bedrooms', 2) : undefined,
    propertyType: (one(sp, 'propertyType') as BudgetProfile['propertyType']) || undefined,
  }
}

const HOUSEHOLDS = [
  { value: '1:0', label: 'Just me' },
  { value: '2:0', label: 'Me and my partner' },
  { value: '2:2', label: 'Family with children' },
  { value: 'custom', label: 'Something else' },
]

function parseHousehold(raw: string | undefined): { adults: number; children: number } | null {
  if (!raw || raw === 'custom') return null
  const [a, c] = raw.split(':').map(Number)
  if (!Number.isFinite(a) || !Number.isFinite(c)) return null
  return { adults: Math.max(1, Math.min(12, a)), children: Math.max(0, Math.min(12, c)) }
}

/** The questions, in order. The bar and the Back links both read this. */
/* `home` sits straight after the city because how a household holds its
   home decides the largest line in the budget, and `other` sits last
   because it is the only step that adds categories the engine cannot
   price for anybody. */
const STEPS = ['city', 'home', 'area', 'who', 'food', 'power', 'travel', 'travelDetail', 'phone', 'bundle', 'other'] as const
type Step = (typeof STEPS)[number]

const STEP_TITLE: Record<Step, string> = {
  city: 'Which city?',
  home: 'How do you hold your home?',
  area: 'Which part of town?',
  who: 'Who are you planning for?',
  food: 'How do you shop?',
  power: 'What do you run at home?',
  travel: 'How do you get around?',
  travelDetail: 'A bit more about that journey',
  phone: 'Which network do you use?',
  bundle: 'Which bundle do you buy?',
  other: 'Anything else you pay for?',
}

/**
 * Whether the follow-up travel question has anything to ask.
 *
 * A driver is asked what they drive, because a Vitz and a Hilux are not
 * the same fuel bill. Somebody on kombis is asked the fare, because
 * nobody publishes fares and the reader is the only source there is.
 * Someone who walks is asked neither, and the step is skipped outright
 * rather than shown empty — which is how the old builder behaved, and
 * the reason this question exists at all.
 */
function travelDetailApplies(mode: TransportMode | undefined): boolean {
  return mode === 'car' || mode === 'public' || mode === 'mixed'
}

/** Appliances a fairly ordinary home runs, offered as a shortcut. */
const TYPICAL_APPLIANCES: ApplianceId[] = ['fridge', 'lights', 'tv', 'kettle', 'stove', 'iron']

/**
 * Which questions the reader has actually answered.
 *
 * The plan lives entirely in the URL, so this is readable off it: a
 * parameter is present because a step set it. What it buys is the
 * distinction the result page could not previously draw — between a
 * figure the reader gave us and one the Balanced preset gave us on
 * their behalf. Both end up in the same total, and only one of them is
 * about them.
 */
const ANSWERED_BY: Record<Step, string[]> = {
  city: ['cityId'],
  home: ['tenure', 'housingMonthly'],
  area: ['suburbId', 'propertyType', 'bedrooms'],
  who: ['adults', 'children', 'household'],
  food: ['foodItems', 'essentials'],
  power: ['appliances'],
  travel: ['transportMode'],
  travelDetail: ['vehicleType', 'farePerTrip'],
  phone: ['network'],
  bundle: ['bundleItemId'],
  other: ['waterMonthly', 'schoolMonthly', 'healthMonthly', 'internetMonthly', 'extraMonthly'],
}

/** What the preset decided, in the reader's words, when they did not. */
const ASSUMED_LABEL: Record<Step, string> = {
  city: 'which city',
  home: 'how you hold your home',
  area: 'the part of town and the size of home',
  who: 'how many of you there are',
  food: 'what you buy at the shops',
  power: 'what you run at home',
  travel: 'how you get around',
  travelDetail: 'the detail of that journey',
  phone: 'which network you use',
  bundle: 'which bundle you buy',
  other: 'water, school fees and anything else',
}

function answeredSteps(sp: SP): Set<Step> {
  const out = new Set<Step>()
  for (const step of STEPS) {
    if (ANSWERED_BY[step].some((k) => sp[k] !== undefined)) out.add(step)
  }
  return out
}

export default async function PlanPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const rawStep = one(sp, 'step') ?? 'city'
  const profile = readProfile(sp)

  const cities = (await locations('city')).filter((l) => l.isMajor)
  const cityName = cities.find((c) => c.id === profile.cityId)?.name ?? 'Zimbabwe'
  const suburbs = await suburbsOf(profile.cityId)

  /* A suburb carried over from a different city is worse than none: it
     silently prices the wrong place. Changing city drops it. */
  if (profile.suburbId && !suburbs.some((s) => s.id === profile.suburbId)) {
    profile.suburbId = null
  }

  const carried: Record<string, string> = {}
  for (const [k, v] of Object.entries(sp)) {
    /* `q` is what the reader typed into the basket search a moment ago,
       not an answer to a question. Carrying it forward would drag a
       stale search term through every later step's URL. */
    /* `dropped` is a one-time message from the /simulate redirect, not
       an answer. Carrying it would re-show the notice at every step. */
    if (k === 'step' || k === 'q' || k === 'dropped' || v == null) continue
    carried[k] = Array.isArray(v) ? v.join(',') : v
  }
  if (!profile.suburbId) delete carried.suburbId
  const hrefFor = (s: string, extra: Record<string, string> = {}) =>
    `/plan?${new URLSearchParams({ ...carried, ...extra, step: s }).toString()}`

  const stepIndex = STEPS.indexOf(rawStep as Step)
  const isQuestion = stepIndex >= 0
  const nextStep = isQuestion ? (STEPS[stepIndex + 1] ?? 'result') : 'result'
  const backHref = isQuestion && stepIndex > 0 ? hrefFor(STEPS[stepIndex - 1]) : '/'

  /* ---------------------------------------------------------------- */
  /* The answer                                                        */
  /* ---------------------------------------------------------------- */
  if (rawStep === 'result') {
    const budget = await planBudget(profile)
    const answered = answeredSteps(sp)
    /* The /simulate redirect names what it could not translate, so the
       reader is told rather than handed a plan that quietly ignores the
       thing they clicked for. */
    const dropped = (one(sp, 'dropped') ?? '').split('|').filter(Boolean)
    const assumed = STEPS.filter((st) => !answered.has(st) && !(st === 'travelDetail' && !travelDetailApplies(profile.transportMode)))
    const levers = await computeLevers(profile, budget)
    const driving = biggestVariable(budget)
    const suburbName = suburbs.find((s) => s.id === profile.suburbId)?.name
    const household =
      profile.children > 0
        ? `${profile.adults} adult${profile.adults === 1 ? '' : 's'} · ${profile.children} child${profile.children === 1 ? '' : 'ren'}`
        : `${profile.adults} adult${profile.adults === 1 ? '' : 's'}`

    return (
      <div className="page" style={{ paddingBottom: 48 }}>
        <PageHeader
          eyebrow="Your plan"
          title={suburbName ? `${suburbName}, ${cityName}` : cityName}
          chips={
            <>
              <Chip icon="group">{household}</Chip>
              <Chip icon="tune">{LIFESTYLES.find((l) => l.id === profile.lifestyle)?.label ?? ''}</Chip>
            </>
          }
        />

        {/* Having worked this out once, the front page should open on it
            next time rather than asking the same questions again. One
            cookie, written client-side; with scripting off the plan is
            unaffected and nothing is remembered, which is the right
            thing to lose. */}
        <RememberSituation value={encodeSituation(situationFrom(profile))} />

        {dropped.length > 0 && (
          <Card
            variant="outlined"
            padding={16}
            style={{ marginTop: 18, borderColor: 'var(--caution)', background: 'var(--caution-bg)' }}
          >
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <Icon name="swap_horiz" size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <p className="t-sm" style={{ fontWeight: 650 }}>
                  This came from the old scenario page, and some of it could not come with it
                </p>
                <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>
                  Your link asked for {dropped.join(', ')}. This plan prices a household as it is
                  rather than applying a change to one, so {dropped.length === 1 ? 'that is' : 'those are'}{' '}
                  not in the figure below. The changes under “Want to bring this down?” are priced
                  against your own answers, and <a href="/ask" className="liz-link">Ask</a> will still
                  work out an arbitrary what-if.
                </p>
              </div>
            </div>
          </Card>
        )}

        <div style={{ marginTop: 22 }}>
          <BudgetResult
            budget={budget}
            adjustHref={(id) => hrefFor(ADJUST_STEP[id] ?? 'adjust')}
            levers={levers}
            driving={driving}
          />
        </div>

        {/* Yours against ours ---------------------------------------
            A total made of nine answers and a total made of two look
            identical once they are a number, and they are not the same
            claim. This says which parts of it are about this reader,
            and puts the unanswered ones one tap away. */}
        <section style={{ marginTop: 40 }}>
          <SectionHeader
            title="What this is built on"
            subtitle={
              assumed.length === 0
                ? 'Every part of this came from your own answers.'
                : `${STEPS.length - assumed.length} of ${STEPS.length} questions are yours. The rest came from the ${LIFESTYLES.find((l) => l.id === profile.lifestyle)?.label.toLowerCase()} starting point.`
            }
          />
          <Card variant="filled" padding={18}>
            <div className="liz-assumed">
              {STEPS.map((st) => {
                const mine = answered.has(st)
                const skipped = st === 'travelDetail' && !travelDetailApplies(profile.transportMode)
                if (skipped) return null
                return (
                  <div key={st} className="liz-assumed__row">
                    <Icon
                      name={mine ? 'check_circle' : 'radio_button_unchecked'}
                      size={17}
                      style={{ color: mine ? 'var(--positive)' : 'var(--text-3)', flexShrink: 0 }}
                    />
                    <span
                      className="liz-assumed__what"
                      style={{ color: mine ? 'var(--text-1)' : 'var(--text-2)' }}
                    >
                      {ASSUMED_LABEL[st].charAt(0).toUpperCase() + ASSUMED_LABEL[st].slice(1)}
                    </span>
                    {!mine && (
                      <a href={hrefFor(st)} className="liz-assumed__fix">
                        Tell us
                      </a>
                    )}
                  </div>
                )
              })}
            </div>
          </Card>
        </section>

        <section style={{ marginTop: 40 }}>
          <SectionHeader title="Change something" />
          <div className="liz-grid-tiles">
            <Card href={hrefFor('adjust')} variant="outlined" padding={18}>
              <Icon name="tune" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Rent and income</p>
              <p className="t-xs" style={{ color: 'var(--text-3)' }}>Put in what you actually pay</p>
            </Card>
            <Card href={hrefFor('city')} variant="outlined" padding={18}>
              <Icon name="location_on" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Start again</p>
              <p className="t-xs" style={{ color: 'var(--text-3)' }}>Somewhere else, or someone else</p>
            </Card>
            <Card href="/ask" variant="outlined" padding={18}>
              <Icon name="auto_awesome" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Ask a question</p>
              <p className="t-xs" style={{ color: 'var(--text-3)' }}>About this estimate</p>
            </Card>
          </div>
        </section>
      </div>
    )
  }

  /* ---------------------------------------------------------------- */
  /* Adjust — the numbers only the user can know                       */
  /* ---------------------------------------------------------------- */
  if (rawStep === 'adjust') {
    const home = profile.propertyType && profile.bedrooms
      ? { propertyType: profile.propertyType, bedrooms: profile.bedrooms }
      : suggestHome(profile.adults, profile.children)

    return (
      <div className="page page-narrow" style={{ paddingBottom: 24 }}>
        <PageHeader breadcrumb={[{ label: 'Your plan', href: hrefFor('result') }]} title="Your own numbers" />

        <form method="get" className="anim-rise" style={{ marginTop: 20 }}>
          <CarryForward
            values={Object.fromEntries(
              Object.entries(carried).filter(
                ([k]) => !['housingMonthly', 'internetMonthly', 'incomeMonthly', 'propertyType', 'bedrooms'].includes(k),
              ),
            )}
          />
          <input type="hidden" name="step" value="result" />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
            <FieldGrid>
              <Field label="Type of home">
                <Select
                  name="propertyType"
                  defaultValue={home.propertyType}
                  options={PROPERTY_TYPES.map((t) => ({ value: t.id, label: t.label }))}
                />
              </Field>
              <Field label="Bedrooms">
                <TextInput type="number" name="bedrooms" min={1} max={5} defaultValue={home.bedrooms} inputMode="numeric" />
              </Field>
            </FieldGrid>

            <Field label="Rent you actually pay" hint="Leave this blank and we will use the range for your area.">
              <TextInput
                type="number" name="housingMonthly" min={0} step="any"
                defaultValue={profile.housingMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
              />
            </Field>

            <Field label="Home internet a month" hint="We do not have package prices, so this one is yours to fill in.">
              <TextInput
                type="number" name="internetMonthly" min={0} step="any"
                defaultValue={profile.internetMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
              />
            </Field>

            <Field label="What you earn a month" hint="Optional. It shows you what is left over.">
              <TextInput
                type="number" name="incomeMonthly" min={0} step="any"
                defaultValue={profile.incomeMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
              />
            </Field>
          </div>

          <StepActions backHref={hrefFor('result')} submitLabel="Update my plan" />
        </form>
      </div>
    )
  }

  /* ---------------------------------------------------------------- */
  /* The questions                                                     */
  /* ---------------------------------------------------------------- */
  const step = (isQuestion ? rawStep : 'city') as Step
  const idx = STEPS.indexOf(step)
  const pct = Math.round(((idx + 1) / STEPS.length) * 100)

  /* ---------------------------------------------------------------- */
  /* The running estimate                                              */
  /* ---------------------------------------------------------------- */

  /**
   * A figure from the first question onwards, not the ninth.
   *
   * Nine questions before any number is a bet that the reader will
   * finish, and most of them do not — they came to find out roughly
   * what a month costs, and the form gives them nothing to show for
   * four answers. So from the moment a city is chosen there is a band
   * on screen, computed from what has been answered with the preset
   * standing in for the rest, and every step from there offers to stop.
   *
   * It is the same call the result page makes, through the same cache,
   * so the number a reader watches is the number they land on. A
   * running total that disagreed with the result would be worse than
   * no running total.
   */
  const answered = answeredSteps(sp)
  const showRunning = answered.has('city')
  const running = showRunning ? await planBudget(profile) : null

  /* Each step clears the answers it is about to ask for, so going back and
     changing one does not leave the old value in a hidden field. */
  const clears: Record<Step, string[]> = {
    city: ['cityId', 'suburbId'],
    home: ['tenure', 'housingMonthly'],
    area: ['suburbId', 'propertyType', 'bedrooms'],
    who: ['adults', 'children', 'household'],
    food: ['lifestyle', 'essentials', 'foodItems'],
    power: ['appliances'],
    travel: ['transportMode', 'tripDistance', 'tripFrequency', 'vehicleType', 'farePerTrip'],
    travelDetail: ['vehicleType', 'farePerTrip'],
    phone: ['network', 'bundleItemId'],
    bundle: ['bundleItemId', 'phoneCount'],
    other: ['waterMonthly', 'schoolMonthly', 'healthMonthly', 'internetMonthly', 'extraMonthly', 'extraLabel', 'incomeMonthly'],
  }

  const carryFor = (s: Step) =>
    Object.fromEntries(Object.entries(carried).filter(([k]) => !clears[s].includes(k)))

  /* `aside` is rendered outside the step's form. The basket search is a
     form of its own — a form cannot be nested inside another — and it
     has to keep working with JavaScript off, so it submits back to this
     same step carrying every answer so far. */
  const frame = (
    body: React.ReactNode,
    opts: { submitLabel?: string; note?: string; skip?: string; aside?: React.ReactNode } = {},
  ) => (
    <div className="page page-narrow" style={{ paddingBottom: 24 }}>
      <PageHeader eyebrow={`Question ${idx + 1} of ${STEPS.length}`} title={STEP_TITLE[step]} />
      <Progress pct={pct} />

      {running && (
        <RunningTotal
          budget={running}
          answered={answered.size}
          of={STEPS.length}
          resultHref={hrefFor('result')}
        />
      )}

      {opts.aside}

      <form method="get" className="anim-rise">
        <CarryForward values={carryFor(step)} />
        <input type="hidden" name="step" value={nextStep} />
        {body}
        <StepActions backHref={backHref} submitLabel={opts.submitLabel ?? 'Next'} note={opts.note} />
      </form>

      {opts.skip && (
        <p style={{ marginTop: 14, textAlign: 'center' }}>
          <a href={opts.skip} className="liz-inline-link">
            Skip this question
            <Icon name="arrow_forward" size={15} />
          </a>
        </p>
      )}
    </div>
  )

  if (step === 'city') {
    return frame(
      <Field label="Where are you planning to live?" group>
        <ChoiceCards
          name="cityId"
          value={profile.cityId}
          columns={2}
          options={cities.map((c) => ({ value: c.id, label: c.name, icon: 'location_city' }))}
        />
      </Field>,
    )
  }

  if (step === 'home') {
    /* Asked second, because it decides the largest line in the budget.
       Everybody used to be priced as a tenant — an owner and somebody
       living rent-free with family both got a compiled rental band for
       a home they are not renting, which is a wrong number rather than
       a missing one. */
    return frame(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <Field label="Which of these is you?" group>
          <ChoiceCards
            name="tenure"
            value={profile.tenure ?? 'rent'}
            columns={2}
            options={TENURES.map((t) => ({ value: t.id, label: t.label, sub: t.hint }))}
          />
        </Field>

        <Field
          label="What do you pay a month?"
          hint="Leave it blank and we will use the band for your area — which is compiled rather than observed, so your own figure is always better."
        >
          <TextInput
            type="number" name="housingMonthly" min={0} step="any"
            defaultValue={profile.housingMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
          />
        </Field>
      </div>,
      { note: 'Living with family and paying nothing? Choose that and leave the box empty.' },
    )
  }

  if (step === 'area') {
    const home = profile.propertyType && profile.bedrooms
      ? { propertyType: profile.propertyType, bedrooms: profile.bedrooms }
      : suggestHome(profile.adults, profile.children)

    return frame(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
        <Field
          label={`Suburbs in ${cityName}`}
          hint={suburbs.length ? 'Rent varies a lot between suburbs, so this sharpens the answer.' : undefined}
        >
          <Select
            name="suburbId"
            defaultValue={profile.suburbId ?? ''}
            options={[
              { value: '', label: suburbs.length ? 'Anywhere in the city' : 'We have no suburbs for this city yet' },
              ...suburbs.map((s) => ({ value: s.id, label: s.name })),
            ]}
          />
        </Field>

        <FieldGrid>
          <Field label="Type of home">
            <Select
              name="propertyType"
              defaultValue={home.propertyType}
              options={PROPERTY_TYPES.map((t) => ({ value: t.id, label: t.label }))}
            />
          </Field>
          <Field label="Bedrooms">
            <TextInput type="number" name="bedrooms" min={1} max={5} defaultValue={home.bedrooms} inputMode="numeric" />
          </Field>
        </FieldGrid>
      </div>,
    )
  }

  if (step === 'who') {
    const householdValue =
      HOUSEHOLDS.find((h) => {
        const p = parseHousehold(h.value)
        return p && p.adults === profile.adults && p.children === profile.children
      })?.value ?? 'custom'

    return frame(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <Field label="Pick the closest" group>
          <ChoiceCards
            name="household"
            value={householdValue}
            columns={2}
            options={HOUSEHOLDS.map((h) => ({ value: h.value, label: h.label }))}
          />
        </Field>
        <FieldGrid>
          <Field label="Or set the exact number of adults">
            <TextInput type="number" name="adults" min={1} max={12} defaultValue={profile.adults} inputMode="numeric" />
          </Field>
          <Field label="Children">
            <TextInput type="number" name="children" min={0} max={12} defaultValue={profile.children} inputMode="numeric" />
          </Field>
        </FieldGrid>
      </div>,
    )
  }

  if (step === 'food') {
    const shoppable = await shoppableItems()
    const chosen = new Set(profile.foodItems ?? [])
    const aisles = groupByAisle(shoppable)

    /* The aisles carry the three hundred things most households buy.
       Everything else in the catalogue — matemba, a particular brand of
       oil, whatever somebody actually eats — is reachable by name. The
       builder at /build had this and the planner did not, which was the
       main reason two flows existed. Anything found here prices through
       exactly the same path as an aisle item. */
    const query = (one(sp, 'q') ?? '').slice(0, 60)
    const hits = query.trim().length >= 2 ? await searchGroceryItems(query, 12) : []

    /* Suggestions, not defaults. Tapping one fills the list in; it can
       then be edited item by item. Nothing is ticked until somebody
       taps something, because the whole complaint about the old flow was
       that it decided the shopping for you. */
    const suggest = (ids: AisleId[]) =>
      shoppable.filter((i) => ids.includes(aisleFor(i.name))).map((i) => i.itemId)

    const SUGGESTIONS: { label: string; hint: string; ids: string[] }[] = [
      { label: 'Everyday staples', hint: 'Mealie-meal, bread, rice, oil, sugar', ids: suggest(['staples', 'cooking']) },
      { label: 'Add meat & chicken', hint: 'Cuts, whole birds, offals', ids: suggest(['meat', 'tinned']) },
      { label: 'Add fruit & vegetables', hint: 'Fresh produce', ids: suggest(['produce']) },
      { label: 'Add washing & bathroom', hint: 'Soap, washing powder, toothpaste', ids: suggest(['cleaning', 'personal', 'household']) },
    ]

    const withSuggestion = (ids: string[]) =>
      hrefFor('food', { foodItems: [...new Set([...chosen, ...ids])].join(',') })

    return frame(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <Field label="How much do you spend on food?" group>
          <ChoiceCards
            name="lifestyle"
            value={profile.lifestyle}
            columns={1}
            options={LIFESTYLES.map((l) => ({ value: l.id, label: l.label, sub: l.hint }))}
          />
        </Field>

        <div>
          <p className="t-label" style={{ marginBottom: 8 }}>Fill the list quickly</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {SUGGESTIONS.map((sug) => (
              <a key={sug.label} href={withSuggestion(sug.ids)} className="liz-suggest">
                <span className="liz-suggest__body">
                  <span className="liz-suggest__label">{sug.label}</span>
                  <span className="liz-suggest__hint">{sug.hint}</span>
                </span>
                <span className="liz-suggest__count">+{sug.ids.length}</span>
              </a>
            ))}
            {chosen.size > 0 && (
              <a href={hrefFor('food', { foodItems: '' })} className="liz-inline-link" style={{ marginTop: 2 }}>
                Clear the whole list
              </a>
            )}
          </div>
          <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 8 }}>
            These only tick boxes for you — untick anything you do not buy.
          </p>
        </div>

        {query.trim().length >= 2 && (
          <div>
            <p className="t-label" style={{ marginBottom: 8 }}>
              {hits.length
                ? `Found for “${query}”`
                : `Nothing in the catalogue matches “${query}”`}
            </p>
            {hits.length > 0 ? (
              <div className="liz-grid-products">
                {hits.map((h) => (
                  <ProductPick
                    key={h.id}
                    name={h.name}
                    unit={h.unit}
                    price={h.median}
                    inputName="foodItems"
                    value={h.id}
                    checked={chosen.has(h.id)}
                  />
                ))}
              </div>
            ) : (
              <p className="t-sm" style={{ color: 'var(--text-3)' }}>
                We may simply not collect a price for it yet. Pick the nearest thing from the
                aisles below, or <a className="liz-inline-link" href="/contribute">tell us what it cost</a>.
              </p>
            )}
          </div>
        )}

        <div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
            <p className="t-label">Your shopping list</p>
            <span className="t-sm num" style={{ color: 'var(--text-2)', fontWeight: 650 }}>
              {chosen.size} item{chosen.size === 1 ? '' : 's'}
            </span>
          </div>

          {/* Jump straight to an aisle rather than scrolling a hundred
              and thirty products to find the soap. */}
          <nav className="liz-aislebar" aria-label="Aisles">
            {aisles.map(({ aisle, items }) => (
              <a key={aisle.id} href={`#pick-${aisle.id}`} className="liz-aisletab">
                <Icon name={aisle.icon} size={16} />
                {aisle.label}
                <span className="liz-aisletab__n">{items.length}</span>
              </a>
            ))}
          </nav>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 22, marginTop: 14 }}>
            {aisles.map(({ aisle, items }) => (
              <section key={aisle.id} id={`pick-${aisle.id}`} className="liz-aisle">
                <div className="liz-aisle__head">
                  <Icon name={aisle.icon} size={18} style={{ color: 'var(--text-3)' }} />
                  <span className="liz-aisle__name">{aisle.label}</span>
                  <span className="liz-aisle__count">{items.length}</span>
                </div>

                {/* One hidden field per aisle so that clearing every box
                    in it still submits "nothing from here", rather than
                    the key vanishing and meaning "never asked". */}
                <input type="hidden" name="foodItems" value="" />

                <div className="liz-grid-products">
                  {items.map((i) => (
                    <ProductPick
                      key={i.itemId}
                      name={i.name}
                      unit={i.unit}
                      price={i.price}
                      inputName="foodItems"
                      value={i.itemId}
                      checked={chosen.has(i.itemId)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>,
      {
        note: chosen.size ? `${chosen.size} chosen` : 'Pick what your household actually buys',
        aside: (
          <form method="get" className="liz-picksearch" role="search">
            {/* `carryFor('food')` drops the answers this screen owns, so
                the lifestyle choice is put back explicitly — otherwise a
                search would silently reset it to the default. A choice
                changed but not yet submitted cannot survive this, which
                is why the radio re-renders at the last known value. */}
            <CarryForward values={{ ...carryFor('food'), lifestyle: profile.lifestyle }} />
            {/* Everything ticked so far rides along, or searching would
                empty the basket the reader has just filled. */}
            {[...chosen].map((id) => (
              <input key={id} type="hidden" name="foodItems" value={id} />
            ))}
            <input type="hidden" name="step" value="food" />
            <input
              type="search"
              name="q"
              defaultValue={query}
              maxLength={60}
              placeholder="Search for anything else — matemba, Mazoe, Sunlight…"
              aria-label="Search the catalogue for an item to add"
            />
            <button type="submit" className="liz-picksearch__go">Search</button>
          </form>
        ),
      },
    )
  }

  if (step === 'power') {
    const groups: { key: string; label: string }[] = [
      { key: 'essential', label: 'Most homes have these' },
      { key: 'kitchen', label: 'Kitchen and laundry' },
      { key: 'comfort', label: 'Heating and cooling' },
    ]
    /* A cold start used to show every appliance switched off, so the
       reader had to build their own house before the step would price
       anything. It opens on a plausible home instead, and they correct
       it — which is the whole difference between a tool and a form. */
    const untouched = profile.appliances == null && profile.applianceHours == null
    const chosen = untouched ? TYPICAL_APPLIANCES : (profile.appliances ?? [])

    return frame(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <p className="t-sm" style={{ color: 'var(--text-2)' }}>
          Set each one to when it is actually on in your home — the lights at eight, the geyser
          before a bath. Your bill is worked out from this, so anything left off costs nothing.
        </p>

        {groups.map((g) => (
          <div key={g.key}>
            <h3 className="liz-ugroup">{g.label}</h3>
            <div className="liz-grid-usage">
              {APPLIANCES.filter((a) => a.group === g.key).map((a) => {
                const set = profile.applianceHours?.[a.id]
                const current =
                  set != null
                    ? set
                    : chosen.includes(a.id)
                      ? (USAGE_PATTERN_MAP.get(DEFAULT_PATTERN[a.id])?.hoursPerDay ?? 0)
                      : 0
                return (
                  <div key={a.id} className={`liz-urow${current > 0 ? ' is-on' : ''}`}>
                    <label className="liz-urow__name" htmlFor={`ah_${a.id}`}>{a.label}</label>
                    <select
                      id={`ah_${a.id}`}
                      name="applianceHours"
                      defaultValue={`${a.id}:${current}`}
                      className="liz-usel"
                    >
                      {patternsFor(a.id).map((pt) => (
                        <option key={pt.id} value={`${a.id}:${pt.hoursPerDay}`}>{pt.label}</option>
                      ))}
                    </select>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>,
      { skip: hrefFor('power', { appliances: TYPICAL_APPLIANCES.join(',') }) },
    )
  }

  if (step === 'travel') {
    return frame(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
        <Field label="How do you usually travel?" group>
          <ChoiceCards
            name="transportMode"
            value={profile.transportMode ?? 'public'}
            columns={2}
            options={TRANSPORT_MODES.map((m) => ({ value: m.id, label: m.label, sub: m.hint, icon: m.icon }))}
          />
        </Field>

        <Field label="How far is a usual trip?" group>
          <ChoiceCards
            name="tripDistance"
            value={profile.tripDistance ?? 'medium'}
            columns={3}
            options={TRIP_DISTANCES.map((d) => ({ value: d.id, label: d.label, sub: d.hint }))}
          />
        </Field>

        <Field label="How often?" group>
          <ChoiceCards
            name="tripFrequency"
            value={profile.tripFrequency ?? 'daily-return'}
            columns={1}
            options={TRIP_FREQUENCIES.map((f) => ({ value: f.id, label: f.label }))}
          />
        </Field>
      </div>,
    )
  }

  if (step === 'travelDetail') {
    /* Reached by submitting the travel step, which cannot know the mode
       the reader has just chosen. So the skip happens here, on arrival,
       exactly as the old builder did it. */
    if (!travelDetailApplies(profile.transportMode)) {
      redirect(hrefFor('phone'))
    }

    const drives = profile.transportMode === 'car' || profile.transportMode === 'mixed'
    const rides = profile.transportMode === 'public' || profile.transportMode === 'mixed'

    return frame(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
        {drives && (
          <Field label="What do you drive?" hint="Consumption differs more than fuel prices do.">
            <Select
              name="vehicleType"
              defaultValue={profile.vehicleType ?? 'saver'}
              options={Object.entries(VEHICLE_CATEGORIES).map(([id, v]) => ({
                value: id,
                label: `${v.label} — ${v.examples}`,
              }))}
            />
          </Field>
        )}

        {rides && (
          <Field
            label="What is one trip?"
            hint="Nobody publishes kombi fares, so this is the one figure only you can tell us."
          >
            <TextInput
              type="number"
              name="farePerTrip"
              min={0}
              step="any"
              defaultValue={profile.farePerTrip ?? ''}
              placeholder={String(DEFAULT_FARE_USD)}
              prefix="US$"
              inputMode="decimal"
            />
          </Field>
        )}
      </div>,
      { skip: hrefFor('phone') },
    )
  }

  if (step === 'phone') {
    return frame(
      <Field label="Your mobile network" group>
        <ChoiceCards
          name="network"
          value={one(sp, 'network') ?? 'econet'}
          columns={2}
          options={NETWORKS.map((n) => ({ value: n.id, label: n.label, icon: 'smartphone' }))}
        />
      </Field>,
      { note: 'Next we will show you that network’s bundles.' },
    )
  }

  if (step === 'bundle') {
  /* bundle — the real packages for the network chosen on the last screen */
  const network = (one(sp, 'network') as Network) ?? 'econet'
  const bundles = await bundlesForNetwork(network)
  const networkLabel = NETWORKS.find((n) => n.id === network)?.label ?? 'your network'
  const ownPrices = hasOwnPrices(network)

  return frame(
    bundles.length ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {!ownPrices && (
          <Card variant="outlined" padding={16}>
            <p className="t-sm" style={{ color: 'var(--text-2)' }}>
              We only collect Econet&rsquo;s published bundles, so these are Econet prices.
              {' '}{networkLabel}&rsquo;s own packages may cost more or less.
            </p>
          </Card>
        )}
        <Field label={ownPrices ? `${networkLabel} bundles` : 'Pick the closest to what you buy'} group>
          <ChoiceCards
            name="bundleItemId"
            value={one(sp, 'bundleItemId') ?? bundles[0].itemId}
            columns={1}
            options={bundles.map((b) => ({
              value: b.itemId,
              label: b.name,
              sub: `US$${b.price.toFixed(2)} · ${formatData(b.gb)}`,
            }))}
          />
        </Field>

        {/* A household buys this bundle more than once. The default is
            one per adult; anyone with a teenager on airtime, or one
            phone between two, can say so. */}
        <Field label="How many phones buy it" hint="One for each adult unless you say otherwise.">
          <TextInput
            type="number"
            name="phoneCount"
            min={0}
            max={12}
            defaultValue={one(sp, 'phoneCount') ?? profile.adults}
            inputMode="numeric"
          />
        </Field>
      </div>
    ) : (
      <Card variant="outlined" padding={18}>
        <p className="t-body" style={{ fontWeight: 600 }}>We do not have {networkLabel}’s prices yet</p>
        <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>
          Your plan will leave mobile out rather than guess at it. You can still carry on.
        </p>
      </Card>
    ),
    { submitLabel: 'Next' },
  )
  }

  /* -------------------------- Other ------------------------------- */
  /* The last question, and the only one that adds categories the engine
     cannot price for anybody. No municipal water tariff is published in
     Zimbabwe, school fees are set by the school rather than the city,
     and medical aid is a subscription — so these are not gaps we can
     close by collecting harder. They are the household's to tell us,
     and a budget that left them out was leaving out the largest line
     many families carry. */
  return frame(
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: -4 }}>
        Nobody publishes these, so we cannot work them out for you — and leaving them out would
        understate your month. Fill in what applies and skip the rest.
      </p>

      <FieldGrid>
        <Field label="Water a month" hint="No municipal tariff is collected anywhere in Zimbabwe.">
          <TextInput
            type="number" name="waterMonthly" min={0} step="any"
            defaultValue={profile.waterMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
          />
        </Field>
        <Field label="School fees a month" hint="Across all your children, spread over the year.">
          <TextInput
            type="number" name="schoolMonthly" min={0} step="any"
            defaultValue={profile.schoolMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
          />
        </Field>
        <Field label="Medical aid or healthcare" hint="A monthly subscription, or what you usually spend.">
          <TextInput
            type="number" name="healthMonthly" min={0} step="any"
            defaultValue={profile.healthMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
          />
        </Field>
        <Field label="Home internet a month" hint="Package prices are not collected, so this one is yours.">
          <TextInput
            type="number" name="internetMonthly" min={0} step="any"
            defaultValue={profile.internetMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
          />
        </Field>
      </FieldGrid>

      <FieldGrid>
        <Field label="Anything else" hint="Name it however you like.">
          <TextInput
            name="extraLabel" maxLength={40}
            defaultValue={profile.extraLabel ?? ''} placeholder="Domestic worker, church, savings"
          />
        </Field>
        <Field label="And what it costs">
          <TextInput
            type="number" name="extraMonthly" min={0} step="any"
            defaultValue={profile.extraMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
          />
        </Field>
      </FieldGrid>

      <Field label="What you earn a month" hint="Optional. It shows you what is left over.">
        <TextInput
          type="number" name="incomeMonthly" min={0} step="any"
          defaultValue={profile.incomeMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
        />
      </Field>
    </div>,
    { submitLabel: 'See my plan', skip: hrefFor('result') },
  )
}

/** "120 MB" reads; "0.1171875 GB" does not. */
function formatData(gb: number): string {
  if (gb >= 1) return `${Number(gb.toFixed(2))} GB`
  return `${Math.round(gb * 1024)} MB`
}

/**
 * What it costs so far, and the standing offer to stop here.
 *
 * Deliberately a band and not a figure: at two answers in, the number is
 * mostly preset, and a precise total would be a confident claim about
 * somebody the reader has not yet described. The count says how much of
 * it is theirs.
 */
function RunningTotal({
  budget,
  answered,
  of,
  resultHref,
}: {
  budget: Budget
  answered: number
  of: number
  resultHref: string
}) {
  const money = (v: number) => `US$${Math.round(v).toLocaleString()}`
  const bare = (v: number) => Math.round(v).toLocaleString()
  const remaining = of - answered

  return (
    <div className="liz-running">
      <div className="liz-running__body">
        <span className="liz-running__label">So far, about</span>
        <span className="liz-running__value num">{formatRange(budget.total, money, bare)} a month</span>
        <span className="liz-running__note">
          {remaining > 0
            ? `${answered} of ${of} answered — the rest is our starting assumption`
            : 'Every question answered'}
        </span>
      </div>
      <a href={resultHref} className="liz-running__go">
        See it now
        <Icon name="arrow_forward" size={15} />
      </a>
    </div>
  )
}

function Progress({ pct }: { pct: number }) {
  return (
    <div className="liz-progress" style={{ marginTop: 2, marginBottom: 26 }}>
      <span className="liz-progress__bar" style={{ ['--pct' as string]: `${pct}%` }} />
    </div>
  )
}

/** Which question a category's "Change this" should land on. */
const ADJUST_STEP: Record<string, string> = {
  housing: 'home',
  internet: 'other',
  water: 'other',
  school: 'other',
  health: 'other',
  extra: 'other',
  food: 'food',
  essentials: 'food',
  transport: 'travel',
  electricity: 'power',
  mobile: 'phone',
  other: 'food',
}
