import type { Metadata } from 'next'
import { computeHouseholdAffordability, HOUSING_TYPES } from '@/lib/calc/household'
import { parseProfile, ARCHETYPES, profileToQuery, archetypeProfile } from '@/lib/calc/profile'
import { locations } from '@/lib/db/queries'
import { RATE_BASES, BASIS_LABELS, BASIS_DESCRIPTIONS, type RateBasis } from '@/lib/currency'
import { VEHICLE_CATEGORIES } from '@/lib/calc/vehicle'
import { PageHeader, SectionHeader, Card, Chip, Button, Icon, Disclosure } from '@/components/ui'
import { Field, FieldGrid, TextInput, Select, SegmentedField, ChoiceCards, StepIndicator, StepActions, CarryForward } from '@/components/form'
import { CostResult } from '@/components/data/CostResult'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Build your cost of living',
  description: 'Answer four short questions and get a monthly cost built from real observed prices and published tariffs.',
}

/**
 * Guided builder.
 *
 * Four steps, each a plain GET form that carries the previous answers as
 * hidden inputs. The URL is the whole state, so a half-finished builder is
 * shareable, the back button works, and nothing needs JavaScript.
 */
/** Which answers each step owns, so a step never submits its key twice. */
const STEP_FIELDS: Record<number, string[]> = {
  1: ['locationId', 'adults', 'children'],
  2: ['housingType', 'tenure'],
  3: ['electricityKwh', 'hasVehicle', 'vehicleType', 'vehicleKmPerMonth'],
  4: ['incomeMonthly', 'incomeCurrency', 'mobileSpendMonthly', 'lifestyle', 'rateBasis'],
}

const STEPS = [
  { id: 1, label: 'Household' },
  { id: 2, label: 'Home' },
  { id: 3, label: 'Power & car' },
  { id: 4, label: 'Money' },
]

type SP = Record<string, string | string[] | undefined>

function one(sp: SP, k: string): string | undefined {
  const v = sp[k]
  return Array.isArray(v) ? v[0] : v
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
    answered[k] = Array.isArray(v) ? v[0] : v
  }
  const hrefFor = (n: number) => `/build?${new URLSearchParams({ ...answered, step: String(n) }).toString()}`

  /* ---------------------------------------------------------------- */
  /* Result                                                            */
  /* ---------------------------------------------------------------- */
  if (step === 'result') {
    const { cost, affordability } = await computeHouseholdAffordability(profile, profile.incomeCurrency)
    const q = profileToQuery(profile)

    return (
      <div className="page" style={{ paddingBottom: 48 }}>
        <PageHeader
          breadcrumb={[{ label: 'Build', href: '/build' }]}
          eyebrow="Your result"
          title={`${profile.adults} adult${profile.adults === 1 ? '' : 's'}${profile.children ? ` · ${profile.children} child${profile.children === 1 ? '' : 'ren'}` : ''} in ${cityName}`}
          chips={
            <>
              <Chip icon="home_work">{HOUSING_TYPES[profile.housingType].label}</Chip>
              <Chip icon="bolt">{profile.electricityKwh} kWh</Chip>
              {profile.hasVehicle && <Chip icon="directions_car">{profile.vehicleKmPerMonth ?? 0} km</Chip>}
              <Chip icon="tune">{profile.lifestyle}</Chip>
            </>
          }
          action={<Button href={hrefFor(1)} variant="outlined" icon="tune">Change answers</Button>}
        />

        <div style={{ marginTop: 24 }}>
          <CostResult cost={cost} affordability={affordability} title={`Monthly cost · ${cityName}`} />
        </div>

        <section style={{ marginTop: 44 }}>
          <SectionHeader title="Take it further" />
          <div className="liz-grid-tiles">
            <Card href={`/simulate?${q}`} variant="outlined" padding={18}>
              <Icon name="science" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Simulate a change</p>
              <p className="t-xs" style={{ color: 'var(--text-3)' }}>Fuel, tariffs, the rate</p>
            </Card>
            <Card href={`/compare?${q}`} variant="outlined" padding={18}>
              <Icon name="compare_arrows" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Compare cities</p>
              <p className="t-xs" style={{ color: 'var(--text-3)' }}>Same household, elsewhere</p>
            </Card>
            <Card href="/contribute" variant="outlined" padding={18}>
              <Icon name="add_circle" size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 600, marginTop: 10 }}>Fill a gap</p>
              <p className="t-xs" style={{ color: 'var(--text-3)' }}>Add a price you paid</p>
            </Card>
          </div>
        </section>
      </div>
    )
  }

  /* ---------------------------------------------------------------- */
  /* Start                                                             */
  /* ---------------------------------------------------------------- */
  if (!step) {
    return (
      <div className="page page-narrow" style={{ paddingBottom: 48 }}>
        <PageHeader eyebrow="Build" title="What does your life cost?" />

        <section style={{ marginTop: 24 }}>
          <SectionHeader title="Start from a household like yours" />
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

        <div style={{ marginTop: 32, display: 'flex', justifyContent: 'center' }}>
          <Button href="/build?step=1" variant="filled" size="lg" trailingIcon="arrow_forward">
            Build my own
          </Button>
        </div>

        <div style={{ marginTop: 32 }}>
          <Disclosure label="What this can and cannot price" icon="info" tone="quiet">
            <p className="t-sm" style={{ color: 'var(--text-2)' }}>
              Electricity, fuel, fresh produce and statutory fees come from published tariffs and
              observed prices. Rent and supermarket staples are thin, and a category we cannot price
              is left out of the total and marked, never estimated into it.
            </p>
          </Disclosure>
        </div>
      </div>
    )
  }

  /* ---------------------------------------------------------------- */
  /* Steps                                                             */
  /* ---------------------------------------------------------------- */
  const n = Number(step)
  const current = Number.isFinite(n) && n >= 1 && n <= 4 ? n : 1

  return (
    <div className="page page-narrow" style={{ paddingBottom: 24 }}>
      {/* The step indicator already states where you are; an eyebrow
          repeating it would be the second label for one fact. */}
      <PageHeader breadcrumb={[{ label: 'Build', href: '/build' }]} title={STEP_TITLE[current]} />

      <div style={{ marginTop: 4, marginBottom: 28 }}>
        <StepIndicator steps={STEPS} current={current} hrefFor={hrefFor} />
      </div>

      <form method="get" className="anim-rise">
        {/* Earlier answers ride along. The keys this step asks about are
            dropped, or the browser would submit each of them twice and the
            stale hidden value would win. */}
        <CarryForward
          values={Object.fromEntries(
            Object.entries(answered).filter(([k]) => !STEP_FIELDS[current].includes(k)),
          )}
        />
        <input type="hidden" name="step" value={current === 4 ? 'result' : String(current + 1)} />

        {current === 1 && (
          <FieldGrid>
            <Field label="City" span>
              <Select
                name="locationId"
                defaultValue={profile.locationId}
                options={cities.map((c) => ({ value: c.id, label: c.name }))}
              />
            </Field>
            <Field label="Adults">
              <TextInput type="number" name="adults" min={1} max={12} defaultValue={profile.adults} inputMode="numeric" />
            </Field>
            <Field label="Children">
              <TextInput type="number" name="children" min={0} max={12} defaultValue={profile.children} inputMode="numeric" />
            </Field>
          </FieldGrid>
        )}

        {current === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <Field label="Home" group>
              <ChoiceCards
                name="housingType"
                value={profile.housingType}
                columns={2}
                options={Object.entries(HOUSING_TYPES).map(([k, v]) => ({
                  value: k,
                  label: v.label,
                  sub: v.bedrooms === 0 ? 'no separate bedroom' : `${v.bedrooms} bedroom${v.bedrooms === 1 ? '' : 's'}`,
                }))}
              />
            </Field>
            <Field label="Tenure" group>
              <SegmentedField
                name="tenure"
                value={profile.tenure}
                options={[
                  { value: 'rent', label: 'Renting' },
                  { value: 'own', label: 'Own it' },
                  { value: 'family', label: 'With family' },
                ]}
              />
            </Field>
          </div>
        )}

        {current === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <Field label="Electricity a month" hint="A single adult typically uses 100–200 kWh; a family home 300–500.">
              <TextInput type="number" name="electricityKwh" min={0} max={5000} defaultValue={profile.electricityKwh} suffix="kWh" inputMode="numeric" />
            </Field>

            <Field label="Do you run a car?" group>
              <SegmentedField
                name="hasVehicle"
                value={profile.hasVehicle ? 'on' : ''}
                options={[{ value: 'on', label: 'Yes' }, { value: '', label: 'No' }]}
              />
            </Field>

            <Field label="If yes, what and how far" group>
              <FieldGrid>
                <Select
                  name="vehicleType"
                  defaultValue={profile.vehicleType ?? 'saver'}
                  options={Object.entries(VEHICLE_CATEGORIES).map(([k, v]) => ({
                    value: k,
                    label: `${v.label} · ${v.kmPerLitre} km/l`,
                  }))}
                />
                <TextInput type="number" name="vehicleKmPerMonth" min={0} max={20000} defaultValue={profile.vehicleKmPerMonth ?? 800} suffix="km" inputMode="numeric" />
              </FieldGrid>
            </Field>
          </div>
        )}

        {current === 4 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <FieldGrid>
              <Field label="Monthly take-home">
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

            <Field label="Mobile & data a month">
              <TextInput type="number" name="mobileSpendMonthly" min={0} step="any" defaultValue={profile.mobileSpendMonthly ?? ''} placeholder="0" inputMode="decimal" />
            </Field>

            <Field label="Spending level" group>
              <SegmentedField
                name="lifestyle"
                value={profile.lifestyle}
                options={[
                  { value: 'lean', label: 'Lean' },
                  { value: 'modest', label: 'Modest' },
                  { value: 'comfortable', label: 'Comfortable' },
                ]}
              />
            </Field>

            <Field label="Exchange rate" hint={BASIS_DESCRIPTIONS[profile.rateBasis as RateBasis]}>
              <Select
                name="rateBasis"
                defaultValue={profile.rateBasis}
                options={RATE_BASES.filter((b) => b !== 'retailer').map((b) => ({ value: b, label: BASIS_LABELS[b] }))}
              />
            </Field>
          </div>
        )}

        <StepActions
          backHref={current === 1 ? '/build' : hrefFor(current - 1)}
          submitLabel={current === 4 ? 'See the cost' : 'Continue'}
          note="Nothing is stored — your answers stay in the address bar."
        />
      </form>
    </div>
  )
}

const STEP_TITLE: Record<number, string> = {
  1: 'Who lives there, and where',
  2: 'The home',
  3: 'Power and the car',
  4: 'Income and spending',
}
