import type { Metadata } from 'next'
import { computeBudget, LIFESTYLES, type BudgetProfile, type Lifestyle } from '@/lib/calc/budget'
import { suburbsOf, suggestHome } from '@/lib/calc/housing'
import { PROPERTY_TYPES } from '@/data/housing'
import { locations } from '@/lib/db/queries'
import { PageHeader, SectionHeader, Card, Chip, Icon } from '@/components/ui'
import { Field, FieldGrid, TextInput, Select, ChoiceCards, StepActions, CarryForward } from '@/components/form'
import { BudgetResult } from '@/components/data/BudgetResult'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Plan your budget',
  description: 'Tell us where you are going and who is coming. We work out what that life is likely to cost.',
}

/**
 * Three questions, then an answer.
 *
 * Where, who, and roughly how you want to live. Everything else — the
 * appliances, the fares, the bundles, the shopping list — is a default the
 * engine derives and the result page lets you change. Nobody is asked for
 * a price they came here to find out.
 */

type SP = Record<string, string | string[] | undefined>

function one(sp: SP, k: string): string | undefined {
  const v = sp[k]
  return Array.isArray(v) ? v[0] : v
}

function num(sp: SP, k: string, fallback: number): number {
  const n = Number(one(sp, k))
  return Number.isFinite(n) ? n : fallback
}

/** The whole profile lives in the URL, so a plan is shareable. */
function readProfile(sp: SP): BudgetProfile {
  const lifestyle = (one(sp, 'lifestyle') ?? 'balanced') as Lifestyle
  /* An explicit count wins over the shortcut, so the custom step can
     correct a card that was tapped earlier. */
  const shortcut = parseHousehold(one(sp, 'household'))
  return {
    cityId: one(sp, 'cityId') ?? 'bulawayo-city',
    suburbId: one(sp, 'suburbId') || null,
    adults: one(sp, 'adults') ? Math.max(1, Math.min(12, num(sp, 'adults', 1))) : shortcut?.adults ?? 1,
    children: one(sp, 'children') ? Math.max(0, Math.min(12, num(sp, 'children', 0))) : shortcut?.children ?? 0,
    lifestyle: LIFESTYLES.some((l) => l.id === lifestyle) ? lifestyle : 'balanced',
    housingMonthly: one(sp, 'housingMonthly') ? num(sp, 'housingMonthly', 0) : undefined,
    internetMonthly: one(sp, 'internetMonthly') ? num(sp, 'internetMonthly', 0) : undefined,
    incomeMonthly: one(sp, 'incomeMonthly') ? num(sp, 'incomeMonthly', 0) : undefined,
    bedrooms: one(sp, 'bedrooms') ? num(sp, 'bedrooms', 2) : undefined,
    propertyType: (one(sp, 'propertyType') as BudgetProfile['propertyType']) || undefined,
  }
}

/**
 * Household shortcuts.
 *
 * The value carries the household itself — "2:2" — because a card cannot
 * fill in a number field on the same page without JavaScript, and the
 * whole flow works without it. Anything these do not cover goes through
 * the custom step, which asks outright.
 */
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

export default async function PlanPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const step = one(sp, 'step') ?? '1'
  const profile = readProfile(sp)

  const cities = (await locations('city')).filter((l) => l.isMajor)
  const cityName = cities.find((c) => c.id === profile.cityId)?.name ?? 'Zimbabwe'
  const suburbs = await suburbsOf(profile.cityId)

  const carried: Record<string, string> = {}
  for (const [k, v] of Object.entries(sp)) {
    if (k === 'step' || v == null) continue
    carried[k] = Array.isArray(v) ? v[0] : v
  }
  const hrefFor = (s: string) => `/plan?${new URLSearchParams({ ...carried, step: s }).toString()}`

  /* ---------------------------------------------------------------- */
  /* The answer                                                        */
  /* ---------------------------------------------------------------- */
  if (step === 'result') {
    const budget = await computeBudget(profile)
    const suburbName = suburbs.find((s) => s.id === profile.suburbId)?.name
    const household =
      profile.children > 0
        ? `${profile.adults} adult${profile.adults === 1 ? '' : 's'} · ${profile.children} child${profile.children === 1 ? '' : 'ren'}`
        : `${profile.adults} adult${profile.adults === 1 ? '' : 's'}`
    const lifestyleLabel = LIFESTYLES.find((l) => l.id === profile.lifestyle)?.label ?? ''

    return (
      <div className="page" style={{ paddingBottom: 48 }}>
        <PageHeader
          eyebrow="Your plan"
          title={suburbName ? `${suburbName}, ${cityName}` : cityName}
          chips={
            <>
              <Chip icon="group">{household}</Chip>
              <Chip icon="tune">{lifestyleLabel}</Chip>
            </>
          }
        />

        <div style={{ marginTop: 22 }}>
          <BudgetResult budget={budget} adjustHref={(id) => hrefFor(ADJUST_STEP[id] ?? 'adjust')} />
        </div>

        <section style={{ marginTop: 40 }}>
          <SectionHeader title="Try a change" />
          <div className="liz-grid-tiles">
            <Card href={hrefFor('adjust')} variant="outlined" padding={18}>
              <Icon name="tune" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Adjust assumptions</p>
              <p className="t-xs" style={{ color: 'var(--text-3)' }}>Rent, income, internet</p>
            </Card>
            <Card href={`/plan?${new URLSearchParams({ ...carried, step: '1' }).toString()}`} variant="outlined" padding={18}>
              <Icon name="location_on" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Somewhere else</p>
              <p className="t-xs" style={{ color: 'var(--text-3)' }}>Another city or suburb</p>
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
  /* Adjust — everything the three steps did not ask                   */
  /* ---------------------------------------------------------------- */
  if (step === 'adjust') {
    const home = profile.propertyType && profile.bedrooms
      ? { propertyType: profile.propertyType, bedrooms: profile.bedrooms }
      : suggestHome(profile.adults, profile.children)

    return (
      <div className="page page-narrow" style={{ paddingBottom: 24 }}>
        <PageHeader breadcrumb={[{ label: 'Plan', href: hrefFor('result') }]} title="Adjust the assumptions" />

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
              <Field label="Home">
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

            <Field label="Rent you actually pay" hint="Leave blank to use our range for this area.">
              <TextInput
                type="number" name="housingMonthly" min={0} step="any"
                defaultValue={profile.housingMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
              />
            </Field>

            <Field label="Home internet a month" hint="Package prices aren’t collected yet, so this is yours to enter.">
              <TextInput
                type="number" name="internetMonthly" min={0} step="any"
                defaultValue={profile.internetMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
              />
            </Field>

            <Field label="Your monthly income" hint="Optional — shows what the budget leaves over.">
              <TextInput
                type="number" name="incomeMonthly" min={0} step="any"
                defaultValue={profile.incomeMonthly ?? ''} placeholder="0" prefix="US$" inputMode="decimal"
              />
            </Field>
          </div>

          <StepActions backHref={hrefFor('result')} submitLabel="Update my budget" />
        </form>
      </div>
    )
  }

  /* ---------------------------------------------------------------- */
  /* Step 1 — where and who                                            */
  /* ---------------------------------------------------------------- */
  if (step === '1' || step === 'custom') {
    const householdValue =
      step === 'custom'
        ? 'custom'
        : HOUSEHOLDS.find((h) => {
            const p = parseHousehold(h.value)
            return p && p.adults === profile.adults && p.children === profile.children
          })?.value ?? '1:0'

    return (
      <div className="page page-narrow" style={{ paddingBottom: 24 }}>
        <PageHeader eyebrow="Step 1 of 2" title="Where are you planning to live?" />
        <Progress pct={50} />

        <form method="get" className="anim-rise">
          <CarryForward
            values={Object.fromEntries(
              Object.entries(carried).filter(
                ([k]) => !['cityId', 'suburbId', 'adults', 'children', 'household'].includes(k),
              ),
            )}
          />
          <input type="hidden" name="step" value="2" />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
            <FieldGrid>
              <Field label="City">
                <Select
                  name="cityId"
                  defaultValue={profile.cityId}
                  options={cities.map((c) => ({ value: c.id, label: c.name }))}
                />
              </Field>
              <Field label="Suburb" hint={suburbs.length ? 'Optional — sharpens the rent estimate.' : undefined}>
                <Select
                  name="suburbId"
                  defaultValue={profile.suburbId ?? ''}
                  options={[
                    { value: '', label: suburbs.length ? 'Anywhere in the city' : 'No suburbs held yet' },
                    ...suburbs.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />
              </Field>
            </FieldGrid>

            {step === 'custom' ? (
              <FieldGrid>
                <Field label="Adults">
                  <TextInput type="number" name="adults" min={1} max={12} defaultValue={profile.adults} inputMode="numeric" />
                </Field>
                <Field label="Children">
                  <TextInput type="number" name="children" min={0} max={12} defaultValue={profile.children} inputMode="numeric" />
                </Field>
              </FieldGrid>
            ) : (
              <Field label="Who are you planning for?" group>
                <ChoiceCards
                  name="household"
                  value={householdValue}
                  columns={2}
                  options={HOUSEHOLDS.map((h) => ({ value: h.value, label: h.label }))}
                />
                <a href={hrefFor('custom')} className="liz-inline-link">
                  Set the exact numbers
                  <Icon name="arrow_forward" size={15} />
                </a>
              </Field>
            )}
          </div>

          <StepActions backHref="/" submitLabel="Continue" />
        </form>
      </div>
    )
  }

  /* ---------------------------------------------------------------- */
  /* Step 2 — how you want to live                                     */
  /* ---------------------------------------------------------------- */
  return (
    <div className="page page-narrow" style={{ paddingBottom: 24 }}>
      <PageHeader eyebrow="Step 2 of 2" title="How do you want to live?" />
      <Progress pct={100} />

      <form method="get" className="anim-rise">
        <CarryForward
          values={Object.fromEntries(Object.entries(carried).filter(([k]) => k !== 'lifestyle'))}
        />
        <input type="hidden" name="step" value="result" />

        <Field label="Pick the closest" group>
          <ChoiceCards
            name="lifestyle"
            value={profile.lifestyle}
            columns={1}
            options={LIFESTYLES.map((l) => ({ value: l.id, label: l.label, sub: l.hint }))}
          />
        </Field>

        <StepActions backHref={hrefFor('1')} submitLabel="Show my budget" />
      </form>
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

/** Which question a category's "Adjust" should land on. */
const ADJUST_STEP: Record<string, string> = {
  housing: 'adjust',
  internet: 'adjust',
  water: 'adjust',
  food: '2',
  transport: '2',
  electricity: '2',
  mobile: '2',
  other: '2',
}
