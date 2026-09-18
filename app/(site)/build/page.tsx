import Link from 'next/link'
import type { Metadata } from 'next'
import { computeHouseholdAffordability } from '@/lib/calc/household'
import { parseProfile, ARCHETYPES, profileToQuery, archetypeProfile } from '@/lib/calc/profile'
import { locations } from '@/lib/db/queries'
import { RATE_BASES, BASIS_LABELS, BASIS_DESCRIPTIONS, type RateBasis } from '@/lib/currency'
import { HOUSING_TYPES } from '@/lib/calc/household'
import { VEHICLE_CATEGORIES } from '@/lib/calc/vehicle'
import { CostBreakdown } from '@/components/data/CostBreakdown'
import { SectionHead, GapNotice } from '@/components/data/ui'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Build your cost-of-living picture',
  description:
    'Enter your household, income and circumstances to see what life costs — with every line traceable to its source and an affordability verdict against official poverty lines.',
}

export default async function BuildPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const hasInput = Object.keys(sp).length > 0
  const profile = parseProfile(sp)
  const { cost, affordability } = computeHouseholdAffordability(profile, profile.incomeCurrency)

  const cities = locations('city').filter((l) => l.isMajor)

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[62ch]">
        <p className="unit-label mb-3">Build</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">Your cost-of-living picture</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          Describe your household and we will build a monthly cost from real observed prices and
          published tariffs. Every line shows where its number came from — and says so plainly when
          we do not have the data.
        </p>
      </header>

      {!hasInput && (
        <section className="mt-10">
          <p className="unit-label mb-3">Or start from a common situation</p>
          <div className="grid gap-4 md:grid-cols-4">
            {ARCHETYPES.map((a) => (
              <Link
                key={a.id}
                href={`/build?${profileToQuery(archetypeProfile(a.id))}`}
                className="rule-t block pt-3 no-underline hover:opacity-80"
              >
                <span className="block font-semibold">{a.label}</span>
                <span className="mt-1 block text-[13px]" style={{ color: 'var(--ink-mute)' }}>{a.description}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="mt-12 grid gap-12 lg:grid-cols-[22rem_1fr] lg:gap-16">
        {/* Form: plain GET so it works without JavaScript and the result is
            a shareable URL. */}
        <form method="get" className="lg:sticky lg:top-20 lg:self-start">
          <fieldset className="m-0 border-0 p-0">
            <legend className="unit-label mb-3">Where and who</legend>

            <Field label="City">
              <select name="locationId" defaultValue={profile.locationId} className="w-full">
                {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Adults">
                <input type="number" name="adults" min={1} max={12} defaultValue={profile.adults} className="w-full" />
              </Field>
              <Field label="Children">
                <input type="number" name="children" min={0} max={12} defaultValue={profile.children} className="w-full" />
              </Field>
            </div>
          </fieldset>

          <fieldset className="m-0 mt-6 border-0 p-0">
            <legend className="unit-label mb-3">Housing</legend>
            <Field label="Home type">
              <select name="housingType" defaultValue={profile.housingType} className="w-full">
                {Object.entries(HOUSING_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </Field>
            <Field label="Tenure">
              <select name="tenure" defaultValue={profile.tenure} className="w-full">
                <option value="rent">Renting</option>
                <option value="own">Own the home</option>
                <option value="family">Living with family (no rent)</option>
              </select>
            </Field>
          </fieldset>

          <fieldset className="m-0 mt-6 border-0 p-0">
            <legend className="unit-label mb-3">Income</legend>
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <Field label="Monthly take-home">
                <input type="number" name="incomeMonthly" min={0} step="any" defaultValue={profile.incomeMonthly || ''} placeholder="0" className="w-full" />
              </Field>
              <Field label="Currency">
                <select name="incomeCurrency" defaultValue={profile.incomeCurrency}>
                  <option value="USD">USD</option>
                  <option value="ZWG">ZiG</option>
                </select>
              </Field>
            </div>

            <Field
              label="Exchange rate to use"
              hint={BASIS_DESCRIPTIONS[profile.rateBasis as RateBasis]}
            >
              <select name="rateBasis" defaultValue={profile.rateBasis} className="w-full">
                {RATE_BASES.filter((b) => b !== 'retailer').map((b) => (
                  <option key={b} value={b}>{BASIS_LABELS[b]}</option>
                ))}
              </select>
            </Field>
          </fieldset>

          <fieldset className="m-0 mt-6 border-0 p-0">
            <legend className="unit-label mb-3">Utilities and transport</legend>
            <Field label="Electricity, units (kWh) a month" hint="A single adult typically uses 100–200; a family home 300–500.">
              <input type="number" name="electricityKwh" min={0} max={5000} defaultValue={profile.electricityKwh} className="w-full" />
            </Field>

            <Field label="Do you run a car?">
              <label className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" name="hasVehicle" defaultChecked={profile.hasVehicle} />
                <span>Yes</span>
              </label>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Vehicle type">
                <select name="vehicleType" defaultValue={profile.vehicleType ?? 'saver'} className="w-full">
                  {Object.entries(VEHICLE_CATEGORIES).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="km a month">
                <input type="number" name="vehicleKmPerMonth" min={0} max={20000} defaultValue={profile.vehicleKmPerMonth ?? 800} className="w-full" />
              </Field>
            </div>

            <Field label="Mobile & data spend a month" hint="In your income currency.">
              <input type="number" name="mobileSpendMonthly" min={0} step="any" defaultValue={profile.mobileSpendMonthly ?? ''} placeholder="0" className="w-full" />
            </Field>
          </fieldset>

          <fieldset className="m-0 mt-6 border-0 p-0">
            <legend className="unit-label mb-3">Lifestyle</legend>
            <Field label="Spending level" hint="Scales the food basket. Lean is 80% of typical quantities, comfortable 135%.">
              <select name="lifestyle" defaultValue={profile.lifestyle} className="w-full">
                <option value="lean">Lean</option>
                <option value="modest">Modest</option>
                <option value="comfortable">Comfortable</option>
              </select>
            </Field>
          </fieldset>

          <button
            type="submit"
            className="mt-6 w-full px-5 py-3 text-[15px] font-semibold"
            style={{ background: 'var(--ink)', color: 'var(--ground)', border: 'none', cursor: 'pointer' }}
          >
            {hasInput ? 'Update' : 'Calculate'}
          </button>

          <p className="mt-3 text-[12px]" style={{ color: 'var(--ink-mute)' }}>
            Nothing is stored. Your answers stay in the page address, so you can bookmark or share
            the result.
          </p>
        </form>

        <div>
          {hasInput ? (
            <>
              <SectionHead
                title="What this life costs"
                lede={`${profile.adults} adult${profile.adults === 1 ? '' : 's'}${profile.children ? ` and ${profile.children} child${profile.children === 1 ? '' : 'ren'}` : ''} in ${cities.find((c) => c.id === profile.locationId)?.name ?? 'Zimbabwe'}.`}
              />
              <CostBreakdown cost={cost} affordability={affordability} />

              <div className="mt-10 flex flex-wrap gap-4 text-[14px]">
                <Link href={`/simulate?${profileToQuery(profile)}`}>Simulate a change to this →</Link>
                <Link href={`/compare?${profileToQuery(profile)}`}>Compare it with another city →</Link>
                <Link href="/contribute">Help fill the gaps →</Link>
              </div>
            </>
          ) : (
            <div>
              <SectionHead title="Your result will appear here" />
              <GapNotice tone="info">
                <strong>Before you start, one thing worth knowing.</strong> Our data is strong for
                electricity, fuel, fresh produce and statutory fees, and weak for supermarket
                staples and rent. Rather than filling those gaps with invented figures, the result
                will leave them out and tell you it has. A total that looks low is usually a total
                with a hole in it, and we would rather show you the hole.
              </GapNotice>
            </div>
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
