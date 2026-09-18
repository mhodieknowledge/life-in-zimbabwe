import Link from 'next/link'
import type { Metadata } from 'next'
import { computeElectricity, loadElectricityTariff } from '@/lib/calc/electricity'
import { tryConvert } from '@/lib/currency'
import { fmtMoney, fmtDate } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, GapNotice } from '@/components/data/ui'
import { Provenance } from '@/components/data/Provenance'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Electricity bill calculator',
  description: 'Work out a ZESA prepaid bill from the stepped ZETDC tariff, band by band, including the rural electrification levy.',
}

export default async function ElectricityCalc({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const raw = Array.isArray(sp.kwh) ? sp.kwh[0] : sp.kwh
  const kwh = Math.max(0, Math.min(5000, Number(raw ?? 200) || 0))

  const tariff = loadElectricityTariff()
  const result = computeElectricity(kwh)
  const inZig = tryConvert(result.value, 'USD', 'ZWG', 'official', new Date().toISOString().slice(0, 10))

  return (
    <div className="wrap py-10 md:py-14">
      <nav aria-label="Breadcrumb" className="mb-4 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
        <Link href="/calculators" className="no-underline hover:underline">Calculators</Link>
        <span aria-hidden="true"> / </span><span>Electricity</span>
      </nav>

      <header className="max-w-[60ch]">
        <h1 className="text-[clamp(1.8rem,5vw,2.6rem)]">What will this electricity cost?</h1>
        <p className="mt-4 text-[16px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          ZETDC charges more per unit the more you buy in a month. That is why your bill rises
          faster than your usage, and why an &ldquo;average price per unit&rdquo; is misleading.
        </p>
      </header>

      {!tariff ? (
        <GapNotice>No electricity tariff is currently held, so this cannot be calculated. We do not estimate a tariff.</GapNotice>
      ) : (
        <div className="mt-10 grid gap-10 md:grid-cols-[18rem_1fr]">
          <form method="get">
            <label className="block">
              <span className="mb-1 block text-[13px] font-medium">Units (kWh) bought this month</span>
              <input type="number" name="kwh" min={0} max={5000} defaultValue={kwh} />
              <span className="mt-1 block text-[12px]" style={{ color: 'var(--ink-mute)' }}>
                A single adult typically uses 100–200 a month; a family home 300–500.
              </span>
            </label>
            <button type="submit" className="mt-4 w-full px-5 py-3 text-[15px] font-semibold"
                    style={{ background: 'var(--ink)', color: 'var(--ground)', border: 'none', cursor: 'pointer' }}>
              Calculate
            </button>
          </form>

          <div>
            <div className="rule-t rule-b py-6">
              <p className="unit-label mb-2">Cost for {kwh} units</p>
              <p className="figure text-[clamp(2rem,6vw,3rem)] leading-none">
                {fmtMoney(result.value, result.currency, { decimals: 2 })}
              </p>
              {inZig && (
                <p className="mt-2 text-[15px]" style={{ color: 'var(--ink-soft)' }}>
                  about {fmtMoney(inZig.value, 'ZWG', { decimals: 2 })} at the official rate
                </p>
              )}
              {kwh > 0 && (
                <p className="mt-1 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
                  {fmtMoney(result.value / kwh, result.currency, { decimals: 4 })} effective per unit —
                  higher than the first band because of the steps.
                </p>
              )}
              <div className="mt-3">
                <Provenance sources={result.sources} asOf={result.asOf} confidence={result.confidence} />
              </div>
            </div>

            <SectionHead title="Band by band" />
            <Ledger>
              {result.steps.map((s, i) => (
                <LedgerRow
                  key={i}
                  label={s.label}
                  sub={s.detail}
                  value={s.value != null ? fmtMoney(s.value, 'USD', { decimals: s.label === 'Total' ? 2 : 2 }) : ''}
                  emphasis={s.label === 'Total'}
                />
              ))}
            </Ledger>

            {result.assumptions.length > 0 && (
              <ul className="mt-5 list-disc space-y-1 pl-5 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
                {result.assumptions.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            )}

            <p className="mt-5 text-[12px]" style={{ color: 'var(--ink-mute)' }}>
              Tariff in force from {fmtDate(tariff.validFrom)}.{' '}
              <Link href="/cost-of-living/electricity">See the full tariff →</Link>
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
