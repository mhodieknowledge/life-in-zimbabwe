import Link from 'next/link'
import type { Metadata } from 'next'
import { z } from 'zod'
import { parseProfile, profileToQuery } from '@/lib/calc/profile'
import { simulate, attribution, type ScenarioDelta } from '@/lib/calc/scenario'
import { RATE_BASES, BASIS_LABELS, type RateBasis } from '@/lib/currency'
import { fmtMoney } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, GapNotice, Badge } from '@/components/data/ui'
import { BarChart } from '@/components/charts/primitives'
import { POVERTY_LABELS } from '@/lib/calc/affordability'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Simulate a change',
  description:
    'Change one thing — rent, fuel, income, household size, the exchange rate you use — and see exactly which costs move and by how much.',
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

export default async function SimulatePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const profile = parseProfile(sp)

  const flat: Record<string, string> = {}
  for (const [k, v] of Object.entries(sp)) if (v != null) flat[k] = Array.isArray(v) ? v[0] : v
  if (flat.dropVehicle === 'on') flat.dropVehicle = 'true'
  const parsed = deltaSchema.safeParse(flat)
  const delta: ScenarioDelta = parsed.success ? parsed.data : {}

  const hasDelta = Object.values(delta).some((v) => v != null && v !== 0 && v !== false)
  const result = simulate(profile, delta, profile.incomeCurrency)
  const drivers = attribution(result.lineDeltas)

  const movers = result.lineDeltas.filter((d) => Math.abs(d.change) > 0.005)

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[62ch]">
        <p className="unit-label mb-3">Simulate</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">What if something changes?</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          Change one assumption and the whole budget is recalculated from first principles — not
          scaled from the previous total. You see which lines move, by how much, and what it does
          to whether the month works.
        </p>
      </header>

      <div className="mt-12 grid gap-12 lg:grid-cols-[22rem_1fr] lg:gap-16">
        <form method="get" className="lg:sticky lg:top-20 lg:self-start">
          {/* Carry the baseline profile through the form. */}
          {Object.entries(profile).map(([k, v]) =>
            v == null ? null : <input key={k} type="hidden" name={k} value={String(v)} />,
          )}

          <p className="unit-label mb-3">Change one thing, or several</p>

          <Field label="Rent changes by" hint="In your income currency, per month.">
            <input type="number" name="rentChange" step="any" defaultValue={delta.rentChange ?? ''} placeholder="e.g. 50" />
          </Field>

          <Field label="Fuel price changes by" hint="Percent. Applies to your transport line.">
            <input type="number" name="fuelPriceChangePct" step="any" defaultValue={delta.fuelPriceChangePct ?? ''} placeholder="e.g. 20" />
          </Field>

          <Field label="Electricity use changes by" hint="Units (kWh) per month.">
            <input type="number" name="electricityKwhChange" step="any" defaultValue={delta.electricityKwhChange ?? ''} placeholder="e.g. 100" />
          </Field>

          <Field label="Income changes by" hint="Percent.">
            <input type="number" name="incomeChangePct" step="any" defaultValue={delta.incomeChangePct ?? ''} placeholder="e.g. -10" />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Adults ±">
              <input type="number" name="adultsChange" step="1" defaultValue={delta.adultsChange ?? ''} placeholder="0" />
            </Field>
            <Field label="Children ±">
              <input type="number" name="childrenChange" step="1" defaultValue={delta.childrenChange ?? ''} placeholder="0" />
            </Field>
          </div>

          <Field label="Driving changes by" hint="km per month.">
            <input type="number" name="vehicleKmChange" step="any" defaultValue={delta.vehicleKmChange ?? ''} placeholder="e.g. -300" />
          </Field>

          {profile.hasVehicle && (
            <Field label="Give up the car?">
              <label className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" name="dropVehicle" defaultChecked={!!delta.dropVehicle} />
                <span>Yes, stop driving</span>
              </label>
            </Field>
          )}

          <Field label="Use a different exchange rate" hint="The single change that affects everything at once.">
            <select name="rateBasis" defaultValue={delta.rateBasis ?? profile.rateBasis}>
              {RATE_BASES.filter((b) => b !== 'retailer').map((b) => (
                <option key={b} value={b}>{BASIS_LABELS[b]}</option>
              ))}
            </select>
          </Field>

          <button type="submit" className="mt-4 w-full px-5 py-3 text-[15px] font-semibold"
                  style={{ background: 'var(--ink)', color: 'var(--ground)', border: 'none', cursor: 'pointer' }}>
            Run it
          </button>
          <p className="mt-3 text-[12px]">
            <Link href={`/build?${profileToQuery(profile)}`}>← Change the household itself</Link>
          </p>
        </form>

        <div>
          {!hasDelta ? (
            <>
              <SectionHead title="Nothing changed yet" />
              <GapNotice tone="info">
                Enter a change on the left. If you have not built a household yet, the simulation
                uses a default one — <Link href="/build">build yours first</Link> for a result that
                means something.
              </GapNotice>
            </>
          ) : (
            <>
              <SectionHead title="What changes" />

              <div className="rule-t rule-b py-6">
                <div className="flex flex-wrap items-end gap-x-10 gap-y-5">
                  <div>
                    <p className="unit-label mb-1">Before</p>
                    <p className="figure text-[clamp(1.5rem,4vw,2.1rem)] leading-none">
                      {fmtMoney(result.baseline.total, result.currency, { decimals: 2 })}
                    </p>
                  </div>
                  <div aria-hidden="true" className="pb-2 text-[1.3rem]" style={{ color: 'var(--ink-mute)' }}>→</div>
                  <div>
                    <p className="unit-label mb-1">After</p>
                    <p className="figure text-[clamp(1.5rem,4vw,2.1rem)] leading-none">
                      {fmtMoney(result.scenario.total, result.currency, { decimals: 2 })}
                    </p>
                  </div>
                  <div className="pb-1">
                    <p className="num text-[1.25rem] font-semibold"
                       style={{ color: result.totalChange > 0 ? 'var(--accent)' : result.totalChange < 0 ? 'var(--good)' : 'var(--ink-mute)' }}>
                      {result.totalChange > 0 ? '+' : ''}{fmtMoney(result.totalChange, result.currency, { decimals: 2 })}
                      {result.totalChangePct != null && (
                        <span className="ml-2 text-[14px]">
                          ({result.totalChangePct > 0 ? '+' : ''}{result.totalChangePct.toFixed(1)}%)
                        </span>
                      )}
                    </p>
                    <p className="text-[12px]" style={{ color: 'var(--ink-mute)' }}>a month</p>
                  </div>
                </div>

                {result.baseline.affordability.netIncome > 0 && (
                  <p className="mt-5 text-[15px]">
                    Money left over each month goes from{' '}
                    <strong>{fmtMoney(result.baseline.affordability.surplus, result.currency, { decimals: 2 })}</strong>{' '}
                    to{' '}
                    <strong style={{ color: result.scenario.affordability.surplus < 0 ? 'var(--accent)' : undefined }}>
                      {fmtMoney(result.scenario.total > 0 ? result.baseline.affordability.netIncome - result.scenario.total : 0, result.currency, { decimals: 2 })}
                    </strong>
                    .{' '}
                    {result.baseline.affordability.povertyClass !== result.scenario.affordability.povertyClass && (
                      <>
                        This moves the household from{' '}
                        <em>{POVERTY_LABELS[result.baseline.affordability.povertyClass].toLowerCase()}</em> to{' '}
                        <em>{POVERTY_LABELS[result.scenario.affordability.povertyClass].toLowerCase()}</em>.
                      </>
                    )}
                  </p>
                )}
              </div>

              {movers.length > 0 && (
                <section className="mt-10">
                  <SectionHead title="Which lines moved" lede="Every figure recomputed from its own inputs." />
                  <Ledger>
                    {movers.map((d) => (
                      <LedgerRow
                        key={d.categoryId}
                        label={d.categoryName}
                        sub={`${fmtMoney(d.before, result.currency, { decimals: 2 })} → ${fmtMoney(d.after, result.currency, { decimals: 2 })}`}
                        value={
                          <span style={{ color: d.change > 0 ? 'var(--accent)' : 'var(--good)' }}>
                            {d.change > 0 ? '+' : ''}{fmtMoney(d.change, result.currency, { decimals: 2 })}
                            {d.changePct != null && (
                              <span className="unit-label ml-1.5">
                                {d.changePct > 0 ? '+' : ''}{d.changePct.toFixed(0)}%
                              </span>
                            )}
                          </span>
                        }
                      />
                    ))}
                  </Ledger>
                </section>
              )}

              {drivers.length > 1 && (
                <section className="mt-10">
                  <SectionHead title="What is driving it" lede="Each category's share of the total change." />
                  <BarChart
                    title="Contribution to total change"
                    data={drivers.map((d) => ({
                      label: d.categoryName,
                      value: d.change,
                      tone: d.change > 0 ? ('accent' as const) : ('good' as const),
                    }))}
                    valueFormat={(v) => fmtMoney(v, result.currency, { decimals: 2 })}
                    height={Math.max(120, drivers.length * 46)}
                  />
                </section>
              )}

              {result.manualAdjustments.length > 0 && (
                <GapNotice>
                  <strong>Applied directly, not derived from data.</strong>{' '}
                  {result.manualAdjustments.map((m) => `${m.label}: ${fmtMoney(m.amount, result.currency, { decimals: 2 })}`).join('; ')}.
                  {' '}We hold no rent observations to recompute from, so a rent change is applied as
                  you entered it rather than modelled. It is shown separately for that reason.
                </GapNotice>
              )}

              <p className="mt-8 text-[13px]">
                <Link href={`/build?${profileToQuery(profile)}`}>See the full breakdown →</Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-[13px] font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px]" style={{ color: 'var(--ink-mute)' }}>{hint}</span>}
    </label>
  )
}
