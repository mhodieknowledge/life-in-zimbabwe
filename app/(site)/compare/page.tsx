import type { Metadata } from 'next'
import { parseProfile, profileToQuery, ARCHETYPES, archetypeProfile } from '@/lib/calc/profile'
import { computeHouseholdAffordability, HOUSING_TYPES } from '@/lib/calc/household'
import { locations, provincialInflation } from '@/lib/db/queries'
import { RATE_BASES, BASIS_LABELS, type RateBasis } from '@/lib/currency'
import { fmtMoney } from '@/lib/format'
import { POVERTY_LABELS } from '@/lib/calc/affordability'
import { PageHeader, SectionHeader, Segmented, Card, Chip, Button, Disclosure } from '@/components/ui'
import { KeyValue, StatusChip } from '@/components/data'
import { Field, FieldGrid, Select } from '@/components/form'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Compare',
  description: 'Set two situations against each other — by exchange rate, by city, or by household type.',
}

type SP = Record<string, string | string[] | undefined>
const one = (sp: SP, k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))

const MODES = [
  { value: 'basis', label: 'Exchange rate', icon: 'currency_exchange' },
  { value: 'city', label: 'City', icon: 'location_on' },
  { value: 'household', label: 'Household', icon: 'group' },
]

export default async function ComparePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const base = parseProfile(sp)
  const mode = one(sp, 'mode') ?? 'basis'
  const cities = (await locations('city')).filter((l) => l.isMajor)

  /* Every column runs through the same engine, so a difference can only come
     from the input that column changes. */
  let columns: { label: string; sub?: string; profile: ReturnType<typeof parseProfile> }[] = []

  if (mode === 'city') {
    const picked = [one(sp, 'cityA') ?? 'harare-city', one(sp, 'cityB') ?? 'bulawayo-city']
    columns = picked.map((id) => ({
      label: cities.find((c) => c.id === id)?.name ?? id,
      profile: { ...base, locationId: id },
    }))
  } else if (mode === 'household') {
    columns = ARCHETYPES.map((a) => ({
      label: a.label,
      profile: archetypeProfile(a.id, {
        incomeMonthly: base.incomeMonthly,
        incomeCurrency: base.incomeCurrency,
        rateBasis: base.rateBasis,
        locationId: base.locationId,
      }),
    }))
  } else {
    columns = RATE_BASES.filter((b) => b !== 'retailer').map((b) => ({
      label: BASIS_LABELS[b],
      profile: { ...base, rateBasis: b as RateBasis },
    }))
  }

  const results = await Promise.all(
    columns.map(async (c) => ({ ...c, ...(await computeHouseholdAffordability(c.profile, base.incomeCurrency)) })),
  )
  const categoryIds = [...new Set(results.flatMap((r) => r.cost.lines.map((l) => l.categoryId)))]
  const provZwg = await provincialInflation('ZWG')

  const totals = results.map((r) => r.cost.total)
  const cheapest = Math.min(...totals)
  const dearest = Math.max(...totals)
  const spread = dearest - cheapest

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader
        eyebrow="Compare"
        title="Side by side"
        metric={spread > 0.005 ? fmtMoney(spread, base.incomeCurrency, { decimals: 0 }) : undefined}
        metricUnit={spread > 0.005 ? 'between cheapest and dearest' : undefined}
        chips={
          <>
            <Chip icon="location_on">{cities.find((c) => c.id === base.locationId)?.name ?? 'Zimbabwe'}</Chip>
            <Chip icon="home_work">{HOUSING_TYPES[base.housingType].label}</Chip>
            <Chip icon="group">{base.adults + base.children === 1 ? '1 person' : `${base.adults + base.children} people`}</Chip>
          </>
        }
        action={<Button href={`/build?${profileToQuery(base)}&step=1`} variant="outlined" icon="tune">Change household</Button>}
      />

      <div style={{ marginTop: 20 }}>
        <Segmented
          value={mode}
          options={MODES.map((m) => ({ ...m, href: `/compare?${profileToQuery(base)}&mode=${m.value}` }))}
        />
      </div>

      {mode === 'city' && (
        <form method="get" style={{ marginTop: 20, maxWidth: 520 }}>
          <input type="hidden" name="mode" value="city" />
          {Object.entries(base).map(([k, v]) =>
            v == null || v === '' ? null : <input key={k} type="hidden" name={k} value={String(v)} />,
          )}
          <FieldGrid>
            <Field label="First city">
              <Select name="cityA" defaultValue={columns[0]?.profile.locationId} options={cities.map((c) => ({ value: c.id, label: c.name }))} />
            </Field>
            <Field label="Second city">
              <Select name="cityB" defaultValue={columns[1]?.profile.locationId} options={cities.map((c) => ({ value: c.id, label: c.name }))} />
            </Field>
          </FieldGrid>
          <div style={{ marginTop: 16 }}>
            <Button type="submit" variant="filled" trailingIcon="arrow_forward">Compare</Button>
          </div>
        </form>
      )}

      <section style={{ marginTop: 28 }}>
        <div className="liz-tablewrap">
          <table className="liz-table">
            <caption className="sr-only">Monthly household cost, compared</caption>
            <thead>
              <tr>
                <th scope="col">Cost line</th>
                {results.map((r) => (
                  <th key={r.label} scope="col">{r.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {categoryIds.map((cid) => {
                const cells = results.map((r) => r.cost.lines.find((l) => l.categoryId === cid))
                const name = cells.find(Boolean)?.categoryName ?? cid
                return (
                  <tr key={cid}>
                    <th scope="row" style={{ fontWeight: 500 }}>{name}</th>
                    {cells.map((c, i) => (
                      <td key={i} className={`num ${c && c.amount > 0 ? '' : 'liz-table__muted'}`}>
                        {c && c.amount > 0 ? fmtMoney(c.amount, c.currency, { decimals: 2 }) : '—'}
                      </td>
                    ))}
                  </tr>
                )
              })}

              <tr className="liz-table__total">
                <th scope="row">Total</th>
                {results.map((r) => (
                  <td key={r.label} className="num">{fmtMoney(r.cost.total, r.cost.currency, { decimals: 2 })}</td>
                ))}
              </tr>

              {base.incomeMonthly > 0 && (
                <>
                  <tr>
                    <th scope="row" style={{ fontWeight: 500 }}>Left over</th>
                    {results.map((r) => (
                      <td
                        key={r.label}
                        className="num"
                        style={{ color: r.affordability.surplus < 0 ? 'var(--critical)' : 'var(--positive)', fontWeight: 600 }}
                      >
                        {fmtMoney(r.affordability.surplus, r.cost.currency, { decimals: 2 })}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" style={{ fontWeight: 500 }}>Against the poverty line</th>
                    {results.map((r) => (
                      <td key={r.label} className="num">
                        {r.affordability.povertyRatio != null ? `${r.affordability.povertyRatio.toFixed(1)}×` : '—'}
                      </td>
                    ))}
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        {base.incomeMonthly > 0 && results.some((r) => r.affordability.povertyRatio != null) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
            {results.map((r) =>
              r.affordability.povertyRatio == null ? null : (
                <Chip key={r.label} icon="balance">
                  {r.label}: {POVERTY_LABELS[r.affordability.povertyClass]}
                </Chip>
              ),
            )}
          </div>
        )}
      </section>

      {mode === 'basis' && (
        <div style={{ marginTop: 16 }}>
          {spread <= 0.005 ? (
            <>
              <Chip icon="balance">Identical in every column</Chip>
              <Disclosure label="Why the rate makes no difference here" icon="info" tone="quiet">
                <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                  Every price in this basket is already quoted in US dollars, and so is the income
                  you gave, so no conversion happens. Set your income in ZiG and the columns part.
                </p>
              </Disclosure>
            </>
          ) : (
            <Disclosure label="Why the rate changes the total" icon="info" tone="quiet">
              <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                Not one price changes between these columns. The same household, the same month,
                the same shops — only the rate used to convert them into your income currency.
              </p>
            </Disclosure>
          )}
        </div>
      )}

      {mode === 'city' && (
        <>
          <section style={{ marginTop: 44 }}>
            <SectionHeader title="Official inflation in these provinces" subtitle="Published for every province, unlike our own price coverage." />
            <Card variant="outlined" padding={18}>
              {results.map((r) => {
                const city = cities.find((c) => c.id === r.profile.locationId)
                const prov = provZwg.find((p) => p.locationId === city?.province)
                return (
                  <KeyValue
                    key={r.label}
                    label={r.label}
                    sub={prov ? `${prov.name} province` : undefined}
                    value={prov ? `${prov.yoy.toFixed(1)}%` : '—'}
                  />
                )
              })}
              <div style={{ marginTop: 12 }}><StatusChip status="official" /></div>
            </Card>
          </section>

          <div style={{ marginTop: 16 }}>
            <Disclosure label="Why two cities can look identical" icon="info" tone="quiet">
              <p className="t-sm" style={{ color: 'var(--text-2)' }}>
                Almost every current price observation we hold comes from Harare. Prices do differ
                between cities; we cannot yet show that from our own data, so a city column differs
                only where your inputs differ.
              </p>
            </Disclosure>
          </div>
        </>
      )}

      <section style={{ marginTop: 40 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <Button href={`/simulate?${profileToQuery(base)}`} variant="tonal" icon="science">Simulate a change</Button>
          <Button href="/contribute" variant="text" trailingIcon="arrow_forward">Add a price from your city</Button>
        </div>
      </section>
    </div>
  )
}
