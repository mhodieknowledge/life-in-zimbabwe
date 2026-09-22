import type { Metadata } from 'next'
import { computeVehicleFuel, VEHICLE_CATEGORIES, type VehicleType } from '@/lib/calc/vehicle'
import { fmtMoney, relativeAge } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, EmptyState, Disclosure } from '@/components/ui'
import { KeyValue, StatusChip } from '@/components/data'
import { Field, FieldGrid, TextInput, ChoiceCards } from '@/components/form'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Fuel and trip cost calculator',
  description: 'What a distance costs in fuel at current ZERA pump prices, for your vehicle and consumption.',
}

export default async function FuelCalc({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const one = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))

  const km = Math.max(0, Math.min(50_000, Number(one('km') ?? 800) || 0))
  const type = (['saver', 'hybrid', 'suv'].includes(one('type') ?? '') ? one('type') : 'saver') as VehicleType
  const kmpl = one('kmpl') ? Math.max(1, Math.min(60, Number(one('kmpl')))) : undefined

  const result = await computeVehicleFuel(km, type, { kmPerLitre: kmpl, currency: 'USD' })
  const priced = result.confidence > 0

  // Same distance, other vehicles — resolved here so the JSX stays declarative.
  const alternatives = (
    await Promise.all(
      Object.entries(VEHICLE_CATEGORIES).map(async ([k, v]) => ({
        key: k,
        vehicle: v,
        cost: await computeVehicleFuel(km, k as VehicleType, { currency: 'USD' }),
      })),
    )
  ).filter((a) => a.cost.confidence > 0)

  const form = (
    <Card variant="outlined" padding={20}>
      <form method="get">
        <FieldGrid>
          <Field label="Distance" hint="Per month, or one trip — same arithmetic.">
            <TextInput type="number" name="km" min={0} max={50000} defaultValue={km} suffix="km" inputMode="numeric" />
          </Field>
          <Field label="Your own consumption" hint="Optional, and more accurate than our default.">
            <TextInput
              type="number"
              name="kmpl"
              min={1}
              max={60}
              step="any"
              defaultValue={kmpl ?? ''}
              placeholder={String(VEHICLE_CATEGORIES[type].kmPerLitre)}
              suffix="km/L"
            />
          </Field>
          <Field label="Vehicle" span group>
            <ChoiceCards
              name="type"
              value={type}
              columns={3}
              options={Object.entries(VEHICLE_CATEGORIES).map(([k, v]) => ({
                value: k,
                label: v.label,
                sub: `${v.kmPerLitre} km/L · ${v.fuel}`,
              }))}
            />
          </Field>
        </FieldGrid>
        <div style={{ marginTop: 20 }}>
          <Button type="submit" variant="filled" trailingIcon="arrow_forward">Calculate</Button>
        </div>
      </form>
    </Card>
  )

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        breadcrumb={[{ label: 'Calculators', href: '/calculators' }, { label: 'Fuel', href: '/calculators/fuel' }]}
        title="Fuel & trip cost"
        chips={
          <>
            <StatusChip status="official" size="md" />
            <Chip icon="local_gas_station">{VEHICLE_CATEGORIES[type].fuel}</Chip>
            <Chip icon="directions_car">{kmpl ?? VEHICLE_CATEGORIES[type].kmPerLitre} km/L</Chip>
            {result.asOf && <Chip icon="schedule">{relativeAge(result.asOf)}</Chip>}
          </>
        }
      />

      <div style={{ marginTop: 24 }}>{form}</div>

      {!priced ? (
        <div style={{ marginTop: 24 }}>
          <EmptyState
            icon="local_gas_station"
            title={result.warnings[0] ?? 'No current pump price is held'}
            action="See fuel prices"
            actionHref="/cost-of-living/transport"
          />
        </div>
      ) : (
        <>
          <div className="liz-split-even" style={{ marginTop: 24 }}>
            <Card variant="filled" padding={22}>
              <p className="t-label">Fuel cost</p>
              <p className="t-metric-xl num" style={{ marginTop: 6 }}>
                {fmtMoney(result.value, result.currency, { decimals: 2 })}
              </p>
              <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                {km > 0 && (
                  <KeyValue label="Per kilometre" value={fmtMoney(result.value / km, result.currency, { decimals: 4 })} />
                )}
                <KeyValue label="Distance" value={`${km.toLocaleString()} km`} />
                <KeyValue label="Consumption" value={`${kmpl ?? VEHICLE_CATEGORIES[type].kmPerLitre} km/L`} />
              </div>
            </Card>

            <Card variant="outlined" padding={20}>
              <p className="t-label" style={{ marginBottom: 14 }}>How that is worked out</p>
              {result.steps.map((s, i) => (
                <KeyValue
                  key={i}
                  label={s.label}
                  sub={s.detail}
                  value={
                    s.value == null
                      ? ''
                      : s.unit === result.currency
                        ? fmtMoney(s.value, result.currency, { decimals: 2 })
                        : `${s.value.toLocaleString()}${s.unit ? ` ${s.unit}` : ''}`
                  }
                  emphasis={s.label === 'Fuel cost'}
                />
              ))}
            </Card>
          </div>

          {result.assumptions.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <Disclosure label="Assumptions" icon="info" tone="quiet">
                <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {result.assumptions.map((a, i) => (
                    <li key={i} className="t-sm" style={{ color: 'var(--text-2)' }}>{a}</li>
                  ))}
                </ul>
              </Disclosure>
            </div>
          )}

          <section style={{ marginTop: 36 }}>
            <SectionHeader title="The same distance, other vehicles" />
            <div className="liz-grid-metrics">
              {alternatives.map(({ key: k, vehicle: v, cost: alt }) => {
                return (
                  <Card
                    key={k}
                    href={`/calculators/fuel?km=${km}&type=${k}`}
                    variant={k === type ? 'filled' : 'outlined'}
                    padding={18}
                  >
                    <p className="t-label">{v.label}</p>
                    <p className="t-metric num" style={{ marginTop: 8 }}>
                      {fmtMoney(alt.value, alt.currency, { decimals: 2 })}
                    </p>
                    <p className="t-xs num" style={{ color: 'var(--text-3)', marginTop: 4 }}>
                      {v.kmPerLitre} km/L · {v.fuel}
                    </p>
                  </Card>
                )
              })}
            </div>
          </section>
        </>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 32 }}>
        <Button href="/cost-of-living/transport" variant="tonal" icon="local_gas_station">Fuel prices</Button>
        {/* The figure itself, not just the fact that a car is involved.
            The planner models a commute from a distance band and had no
            field for "this is what I spend"; now it has one, so this
            result lands in a budget as the transport line rather than
            being recomputed from a band that does not match. */}
        {priced && result.value > 0 && (
          <Button
            href={`/plan?transportMonthly=${result.value.toFixed(2)}&transportMode=car&vehicleType=${type}&step=result`}
            variant="filled"
            trailingIcon="arrow_forward"
          >
            Use this as my transport budget
          </Button>
        )}
      </div>
    </div>
  )
}
