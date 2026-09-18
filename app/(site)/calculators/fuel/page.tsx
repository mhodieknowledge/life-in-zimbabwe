import Link from 'next/link'
import type { Metadata } from 'next'
import { computeVehicleFuel, VEHICLE_CATEGORIES, type VehicleType } from '@/lib/calc/vehicle'
import { fmtMoney } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, GapNotice } from '@/components/data/ui'
import { Provenance } from '@/components/data/Provenance'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Fuel and trip cost calculator',
  description: 'What a distance costs in fuel at current ZERA pump prices, for your vehicle type and consumption.',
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

  const result = computeVehicleFuel(km, type, { kmPerLitre: kmpl, currency: 'USD' })

  return (
    <div className="wrap py-10 md:py-14">
      <nav aria-label="Breadcrumb" className="mb-4 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
        <Link href="/calculators" className="no-underline hover:underline">Calculators</Link>
        <span aria-hidden="true"> / </span><span>Fuel</span>
      </nav>

      <header className="max-w-[60ch]">
        <h1 className="text-[clamp(1.8rem,5vw,2.6rem)]">What will this driving cost?</h1>
        <p className="mt-4 text-[16px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          Priced at the current ZERA ceiling. Stations may charge less; none may legally charge more.
        </p>
      </header>

      <div className="mt-10 grid gap-10 md:grid-cols-[18rem_1fr]">
        <form method="get">
          <label className="mb-4 block">
            <span className="mb-1 block text-[13px] font-medium">Distance (km)</span>
            <input type="number" name="km" min={0} max={50000} defaultValue={km} />
            <span className="mt-1 block text-[12px]" style={{ color: 'var(--ink-mute)' }}>
              Per month, or for a single trip — the arithmetic is the same.
            </span>
          </label>

          <label className="mb-4 block">
            <span className="mb-1 block text-[13px] font-medium">Vehicle</span>
            <select name="type" defaultValue={type}>
              {Object.entries(VEHICLE_CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>{v.label} — {v.kmPerLitre} km/L</option>
              ))}
            </select>
            <span className="mt-1 block text-[12px]" style={{ color: 'var(--ink-mute)' }}>
              {VEHICLE_CATEGORIES[type].examples}
            </span>
          </label>

          <label className="mb-4 block">
            <span className="mb-1 block text-[13px] font-medium">Your own consumption (km/L)</span>
            <input type="number" name="kmpl" min={1} max={60} step="any" defaultValue={kmpl ?? ''} placeholder={String(VEHICLE_CATEGORIES[type].kmPerLitre)} />
            <span className="mt-1 block text-[12px]" style={{ color: 'var(--ink-mute)' }}>
              Optional. More accurate than our default if you know it.
            </span>
          </label>

          <button type="submit" className="mt-2 w-full px-5 py-3 text-[15px] font-semibold"
                  style={{ background: 'var(--ink)', color: 'var(--ground)', border: 'none', cursor: 'pointer' }}>
            Calculate
          </button>
        </form>

        <div>
          {result.confidence === 0 ? (
            <GapNotice>{result.warnings[0]}</GapNotice>
          ) : (
            <>
              <div className="rule-t rule-b py-6">
                <p className="unit-label mb-2">Fuel for {km.toLocaleString()} km</p>
                <p className="figure text-[clamp(2rem,6vw,3rem)] leading-none">
                  {fmtMoney(result.value, result.currency, { decimals: 2 })}
                </p>
                {km > 0 && (
                  <p className="mt-2 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
                    {fmtMoney(result.value / km, result.currency, { decimals: 4 })} per km
                  </p>
                )}
                <div className="mt-3">
                  <Provenance sources={result.sources} asOf={result.asOf} confidence={result.confidence} />
                </div>
              </div>

              <SectionHead title="How that is worked out" />
              <Ledger>
                {result.steps.map((s, i) => (
                  <LedgerRow key={i} label={s.label} sub={s.detail}
                             value={s.value != null ? `${s.value.toLocaleString()}${s.unit && s.unit !== result.currency ? ` ${s.unit}` : ''}` : ''}
                             emphasis={s.label === 'Fuel cost'} />
                ))}
              </Ledger>

              <ul className="mt-5 list-disc space-y-1 pl-5 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
                {result.assumptions.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
