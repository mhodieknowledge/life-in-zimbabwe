import type { Metadata } from 'next'
import { z } from 'zod'
import { parseProfile, profileToQuery } from '@/lib/calc/profile'
import { simulate, attribution, type ScenarioDelta } from '@/lib/calc/scenario'
import { RATE_BASES, BASIS_LABELS, type RateBasis } from '@/lib/currency'
import { fmtMoney } from '@/lib/format'
import { POVERTY_LABELS } from '@/lib/calc/affordability'
import { PageHeader, SectionHeader, Card, Chip, Button, Icon, Disclosure, EmptyState } from '@/components/ui'
import { KeyValue, StatusChip, Trend } from '@/components/data'
import { DeltaBars } from '@/components/charts'
import { Field, FieldGrid, TextInput, Select, SegmentedField } from '@/components/form'

/**
 * Electricity changes in the language of a household.
 *
 * The figures are monthly kilowatt-hours from the same appliance model the
 * calculator uses, so "we put in a geyser" costs what a geyser costs
 * rather than whatever number the reader guessed at.
 */
const ELECTRICITY_CHANGES: { label: string; kwh: number }[] = [
  { label: 'No change', kwh: 0 },
  { label: 'We put in a geyser', kwh: 180 },
  { label: 'We heat water on the stove instead', kwh: -150 },
  { label: 'We got an air conditioner', kwh: 180 },
  { label: 'We cook on gas now, not electricity', kwh: -90 },
  { label: 'We added a deep freezer', kwh: 55 },
  { label: 'A bit more than now', kwh: 40 },
  { label: 'A bit less than now', kwh: -40 },
]

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Simulate a change',
  description: 'Change one thing and see exactly which costs move, and by how much.',
}

const deltaSchema = z.object({
  rentChange: z.coerce.number().min(-5000).max(5000).optional(),
  fuelPriceChangePct: z.coerce.number().min(-90).max(500).optional(),
  electricityKwhChange: z.coerce.number().min(-2000).max(2000).optional(),
  incomeChangePct: z.coerce.number().min(-100).max(500).optional(),
  adultsChange: z.coerce.number().min(-5).max(5).optional(),
  childrenChange: z.coerce.number().min(-5).max(5).optional(),
  vehicleKmChange: z.coerce.number().min(-10000).max(10000).optional(),
  dropVehicle: z.coerce.boolean().optional(),
  rateBasis: z.enum(RATE_BASES).optional(),
})

/** One-tap scenarios. Each is a real delta, not a canned number. */
const PRESETS: { id: string; label: string; icon: string; q: Record<string, string> }[] = [
  { id: 'fuel-up', label: 'Fuel +20%', icon: 'local_gas_station', q: { fuelPriceChangePct: '20' } },
  { id: 'pay-cut', label: 'Income −10%', icon: 'trending_up', q: { incomeChangePct: '-10' } },
  { id: 'baby', label: 'One more child', icon: 'group', q: { childrenChange: '1' } },
  { id: 'no-car', label: 'Give up the car', icon: 'directions_bus', q: { dropVehicle: 'on' } },
  { id: 'cash', label: 'Pay at the cash rate', icon: 'currency_exchange', q: { rateBasis: 'cash' } },
]

type SP = Record<string, string | string[] | undefined>

export default async function SimulatePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const profile = parseProfile(sp)

  const flat: Record<string, string> = {}
  for (const [k, v] of Object.entries(sp)) if (v != null) flat[k] = Array.isArray(v) ? v[0] : v
  if (flat.dropVehicle === 'on') flat.dropVehicle = 'true'
  const parsed = deltaSchema.safeParse(flat)
  const delta: ScenarioDelta = parsed.success ? parsed.data : {}

  const baseQuery = profileToQuery(profile)
  const hasDelta =
    Object.entries(delta).some(([k, v]) =>
      k === 'rateBasis' ? v !== profile.rateBasis : v != null && v !== 0 && v !== false,
    )

  const result = await simulate(profile, delta, profile.incomeCurrency)
  const drivers = await attribution(result.lineDeltas)
  const movers = result.lineDeltas.filter((d) => Math.abs(d.change) > 0.005)
  const money = (v: number) => fmtMoney(v, result.currency, { decimals: 2 })

  const surplusAfter = result.baseline.affordability.netIncome - result.scenario.total
  const classChanged =
    result.baseline.affordability.povertyClass !== result.scenario.affordability.povertyClass

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        eyebrow="Simulate"
        title="What if something changes?"
        chips={
          <>
            <Chip icon="group">{profile.adults + profile.children} people</Chip>
            <Chip icon="bolt">{profile.electricityKwh} kWh</Chip>
            <Chip icon="currency_exchange">{BASIS_LABELS[profile.rateBasis as RateBasis]}</Chip>
          </>
        }
        action={<Button href={`/build?${baseQuery}&step=1`} variant="outlined" icon="tune">Change household</Button>}
      />

      {/* One-tap scenarios ------------------------------------------- */}
      <section style={{ marginTop: 24 }}>
        <SectionHeader title="Try one" />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {PRESETS.map((p) => (
            <Button
              key={p.id}
              href={`/simulate?${baseQuery}&${new URLSearchParams(p.q).toString()}`}
              variant="tonal"
              size="sm"
              icon={p.icon}
            >
              {p.label}
            </Button>
          ))}
        </div>
      </section>

      {/* Result ------------------------------------------------------ */}
      <section style={{ marginTop: 36 }}>
        {!hasDelta ? (
          <EmptyState
            icon="science"
            title="Pick a scenario, or set your own below"
            action="Build your household first"
            actionHref="/build"
          />
        ) : (
          <>
            <Card variant="filled" padding={22}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 28 }}>
                <div>
                  <p className="t-label">Before</p>
                  <p className="t-metric num" style={{ marginTop: 6, color: 'var(--text-2)' }}>
                    {money(result.baseline.total)}
                  </p>
                </div>
                <Icon name="arrow_right_alt" size={26} style={{ color: 'var(--text-3)', marginBottom: 8 }} />
                <div>
                  <p className="t-label">After</p>
                  <p className="t-metric-lg num" style={{ marginTop: 6 }}>{money(result.scenario.total)}</p>
                </div>
                <div style={{ marginBottom: 6 }}>
                  <p
                    className="t-metric-sm num"
                    style={{ color: result.totalChange > 0 ? 'var(--up)' : result.totalChange < 0 ? 'var(--down)' : 'var(--text-3)' }}
                  >
                    {result.totalChange > 0 ? '+' : ''}{money(result.totalChange)}
                  </p>
                  {result.totalChangePct != null && (
                    <div style={{ marginTop: 2 }}><Trend pct={result.totalChangePct} /></div>
                  )}
                </div>
              </div>

              {result.baseline.affordability.netIncome > 0 && (
                <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                  <KeyValue
                    label="Left over each month"
                    value={money(surplusAfter)}
                    sub={`was ${money(result.baseline.affordability.surplus)}`}
                    emphasis
                  />
                  {classChanged && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                      <Chip icon="arrow_back">{POVERTY_LABELS[result.baseline.affordability.povertyClass]}</Chip>
                      <Chip
                        tone={surplusAfter < result.baseline.affordability.surplus ? 'critical' : 'positive'}
                        icon="arrow_forward"
                      >
                        {POVERTY_LABELS[result.scenario.affordability.povertyClass]}
                      </Chip>
                    </div>
                  )}
                </div>
              )}
            </Card>

            {drivers.length > 0 && (
              <Card variant="outlined" padding={20} style={{ marginTop: 20 }}>
                <p className="t-label" style={{ marginBottom: 14 }}>What is driving it</p>
                <DeltaBars
                  items={drivers.map((d) => ({ label: d.categoryName, value: d.change }))}
                  format={money}
                  title="Category contribution to the total change"
                />
              </Card>
            )}

            {movers.length > 0 && (
              <section style={{ marginTop: 36 }}>
                <SectionHeader title="Lines that moved" subtitle="Each recomputed from its own inputs, not scaled." />
                <div className="liz-list">
                  {movers.map((d) => (
                    <div
                      key={d.categoryId}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '14px 0' }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <p className="t-body" style={{ fontWeight: 600 }}>{d.categoryName}</p>
                        <p className="t-xs num" style={{ color: 'var(--text-3)', marginTop: 2 }}>
                          {money(d.before)} → {money(d.after)}
                        </p>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <p
                          className="t-metric-sm num"
                          style={{ color: d.change > 0 ? 'var(--up)' : 'var(--down)' }}
                        >
                          {d.change > 0 ? '+' : ''}{money(d.change)}
                        </p>
                        {d.changePct != null && <Trend pct={d.changePct} />}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {result.manualAdjustments.length > 0 && (
              <Card variant="outlined" padding={18} style={{ marginTop: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <StatusChip status="estimate" size="md" />
                  <span className="t-label">Applied as entered</span>
                </div>
                {result.manualAdjustments.map((m) => (
                  <KeyValue key={m.label} label={m.label} value={money(m.amount)} />
                ))}
                <Disclosure label="Why these are separate" icon="info" tone="quiet">
                  <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                    We have no rent prices to work from, so a rent change is applied at
                    the figure you entered rather than modelled from data.
                  </p>
                </Disclosure>
              </Card>
            )}
          </>
        )}
      </section>

      {/* Custom scenario --------------------------------------------- */}
      <section style={{ marginTop: 44 }}>
        <SectionHeader title="Set your own" />
        <Card variant="outlined" padding={20}>
          <form method="get">
            {Object.entries(profile).map(([k, v]) =>
              v == null || v === '' ? null : <input key={k} type="hidden" name={k} value={String(v)} />,
            )}

            <FieldGrid>
              <Field label="Rent changes by" hint="Per month, in your income currency.">
                <TextInput type="number" name="rentChange" step="any" defaultValue={delta.rentChange ?? ''} placeholder="0" />
              </Field>
              <Field label="Fuel price changes by">
                <TextInput type="number" name="fuelPriceChangePct" step="any" defaultValue={delta.fuelPriceChangePct ?? ''} placeholder="0" suffix="%" />
              </Field>
              {/* Nobody thinks in kilowatt-hours. They think "we put in a
                  geyser" or "we stopped using the stove". */}
              <Field label="Electricity use changes" span>
                <Select
                  name="electricityKwhChange"
                  defaultValue={String(delta.electricityKwhChange ?? 0)}
                  options={ELECTRICITY_CHANGES.map((c) => ({ value: String(c.kwh), label: c.label }))}
                />
              </Field>
              <Field label="Income changes by">
                <TextInput type="number" name="incomeChangePct" step="any" defaultValue={delta.incomeChangePct ?? ''} placeholder="0" suffix="%" />
              </Field>
              <Field label="Adults ±">
                <TextInput type="number" name="adultsChange" step={1} defaultValue={delta.adultsChange ?? ''} placeholder="0" />
              </Field>
              <Field label="Children ±">
                <TextInput type="number" name="childrenChange" step={1} defaultValue={delta.childrenChange ?? ''} placeholder="0" />
              </Field>
              <Field label="Driving changes by">
                <TextInput type="number" name="vehicleKmChange" step="any" defaultValue={delta.vehicleKmChange ?? ''} placeholder="0" suffix="km" />
              </Field>
              <Field label="Exchange rate">
                <Select
                  name="rateBasis"
                  defaultValue={delta.rateBasis ?? profile.rateBasis}
                  options={RATE_BASES.filter((b) => b !== 'retailer').map((b) => ({ value: b, label: BASIS_LABELS[b] }))}
                />
              </Field>

              {profile.hasVehicle && (
                <Field label="Give up the car?" span group>
                  <SegmentedField
                    name="dropVehicle"
                    value={delta.dropVehicle ? 'on' : ''}
                    options={[{ value: '', label: 'Keep it' }, { value: 'on', label: 'Give it up' }]}
                  />
                </Field>
              )}
            </FieldGrid>

            <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
              <Button type="submit" variant="filled" trailingIcon="arrow_forward">Run it</Button>
              <Button href={`/simulate?${baseQuery}`} variant="text">Reset</Button>
            </div>
          </form>
        </Card>
      </section>
    </div>
  )
}
