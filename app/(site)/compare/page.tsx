import Link from 'next/link'
import type { Metadata } from 'next'
import { parseProfile, profileToQuery, ARCHETYPES, archetypeProfile } from '@/lib/calc/profile'
import { computeHouseholdAffordability } from '@/lib/calc/household'
import { locations, provincialInflation } from '@/lib/db/queries'
import { RATE_BASES, BASIS_LABELS, type RateBasis } from '@/lib/currency'
import { fmtMoney } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, GapNotice, Badge } from '@/components/data/ui'
import { POVERTY_LABELS } from '@/lib/calc/affordability'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Compare',
  description:
    'Compare cities, household situations, income levels and exchange-rate bases side by side, as an aligned ledger of differences.',
}

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const base = parseProfile(sp)

  const mode = (Array.isArray(sp.mode) ? sp.mode[0] : sp.mode) ?? 'basis'
  const cities = locations('city').filter((l) => l.isMajor)

  // Each comparison produces a set of labelled profiles run through the
  // same engine, so differences can only come from the inputs.
  let columns: { label: string; sub?: string; profile: ReturnType<typeof parseProfile> }[] = []

  if (mode === 'city') {
    const picked = [
      (Array.isArray(sp.cityA) ? sp.cityA[0] : sp.cityA) ?? 'harare-city',
      (Array.isArray(sp.cityB) ? sp.cityB[0] : sp.cityB) ?? 'bulawayo-city',
    ]
    columns = picked.map((id) => ({
      label: cities.find((c) => c.id === id)?.name ?? id,
      profile: { ...base, locationId: id },
    }))
  } else if (mode === 'household') {
    columns = ARCHETYPES.map((a) => ({
      label: a.label,
      sub: a.description,
      profile: archetypeProfile(a.id, { incomeMonthly: base.incomeMonthly, incomeCurrency: base.incomeCurrency, rateBasis: base.rateBasis, locationId: base.locationId }),
    }))
  } else {
    // Default: the same household across every exchange-rate basis. This is
    // the comparison that matters most in Zimbabwe and it is why this page
    // opens on it.
    columns = RATE_BASES.filter((b) => b !== 'retailer').map((b) => ({
      label: BASIS_LABELS[b],
      profile: { ...base, rateBasis: b as RateBasis },
    }))
  }

  const results = columns.map((c) => ({
    ...c,
    ...computeHouseholdAffordability(c.profile, base.incomeCurrency),
  }))

  const categoryIds = [...new Set(results.flatMap((r) => r.cost.lines.map((l) => l.categoryId)))]
  const provZwg = provincialInflation('ZWG')

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[62ch]">
        <p className="unit-label mb-3">Compare</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">Set two situations against each other</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          Not two dashboards side by side — one aligned ledger, so the differences are the thing you
          read rather than something you have to work out.
        </p>
      </header>

      <nav className="mt-8 flex flex-wrap gap-2" aria-label="Comparison type">
        {[
          ['basis', 'By exchange rate'],
          ['city', 'By city'],
          ['household', 'By household type'],
        ].map(([m, label]) => (
          <Link
            key={m}
            href={`/compare?${profileToQuery(base)}&mode=${m}`}
            className="no-underline"
          >
            <span
              className="inline-block px-3 py-1.5 text-[14px]"
              style={{
                border: '1px solid var(--rule-strong)',
                background: mode === m ? 'var(--ink)' : 'transparent',
                color: mode === m ? 'var(--ground)' : 'var(--ink-soft)',
              }}
            >
              {label}
            </span>
          </Link>
        ))}
      </nav>

      {mode === 'city' && (
        <form method="get" className="mt-6 flex flex-wrap items-end gap-3">
          <input type="hidden" name="mode" value="city" />
          {Object.entries(base).map(([k, v]) => v == null ? null : <input key={k} type="hidden" name={k} value={String(v)} />)}
          <label className="text-[13px]">
            <span className="mb-1 block font-medium">First city</span>
            <select name="cityA" defaultValue={columns[0]?.profile.locationId} style={{ width: 'auto' }}>
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="text-[13px]">
            <span className="mb-1 block font-medium">Second city</span>
            <select name="cityB" defaultValue={columns[1]?.profile.locationId} style={{ width: 'auto' }}>
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <button type="submit" className="px-4 py-2 text-[14px] font-semibold"
                  style={{ background: 'var(--ink)', color: 'var(--ground)', border: 'none', cursor: 'pointer', minHeight: 44 }}>
            Compare
          </button>
        </form>
      )}

      {mode === 'basis' && (
        <GapNotice tone="info">
          <strong>Why this comparison comes first.</strong> Changing the exchange rate basis does
          not change a single price — it changes what those prices mean to you. This is the same
          household, the same month, the same shops.
        </GapNotice>
      )}

      <section className="mt-10 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-[14px]">
          <caption className="sr-only">Comparison of monthly household costs</caption>
          <thead>
            <tr className="rule-b">
              <th scope="col" className="py-3 pr-4 text-left align-bottom" style={{ width: '14rem' }}>
                <span className="unit-label">Cost line</span>
              </th>
              {results.map((r) => (
                <th key={r.label} scope="col" className="py-3 pr-4 text-right align-bottom">
                  <span className="block font-semibold">{r.label}</span>
                  {r.sub && <span className="mt-0.5 block text-[11px] font-normal" style={{ color: 'var(--ink-mute)' }}>{r.sub}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {categoryIds.map((cid) => {
              const cells = results.map((r) => r.cost.lines.find((l) => l.categoryId === cid))
              const name = cells.find(Boolean)?.categoryName ?? cid
              const values = cells.map((c) => c?.amount ?? 0)
              const allSame = values.every((v) => Math.abs(v - values[0]) < 0.005)
              return (
                <tr key={cid} className="rule-b">
                  <th scope="row" className="py-2.5 pr-4 text-left font-normal">
                    {name}
                    {allSame && values[0] > 0 && (
                      <span className="unit-label ml-2" style={{ opacity: 0.6 }}>unchanged</span>
                    )}
                  </th>
                  {cells.map((c, i) => (
                    <td key={i} className="num py-2.5 pr-4 text-right"
                        style={{ color: c && c.amount > 0 ? 'var(--ink)' : 'var(--ink-mute)' }}>
                      {c && c.amount > 0 ? fmtMoney(c.amount, c.currency, { decimals: 2 }) : '—'}
                    </td>
                  ))}
                </tr>
              )
            })}
            <tr className="rule-b">
              <th scope="row" className="py-3 pr-4 text-left font-semibold">Total</th>
              {results.map((r) => (
                <td key={r.label} className="figure num py-3 pr-4 text-right text-[1.05rem]">
                  {fmtMoney(r.cost.total, r.cost.currency, { decimals: 2 })}
                </td>
              ))}
            </tr>
            {base.incomeMonthly > 0 && (
              <>
                <tr className="rule-b">
                  <th scope="row" className="py-2.5 pr-4 text-left font-normal">Left over each month</th>
                  {results.map((r) => (
                    <td key={r.label} className="num py-2.5 pr-4 text-right"
                        style={{ color: r.affordability.surplus < 0 ? 'var(--accent)' : 'var(--good)' }}>
                      {fmtMoney(r.affordability.surplus, r.cost.currency, { decimals: 2 })}
                    </td>
                  ))}
                </tr>
                <tr className="rule-b">
                  <th scope="row" className="py-2.5 pr-4 text-left font-normal">Against the poverty line</th>
                  {results.map((r) => (
                    <td key={r.label} className="py-2.5 pr-4 text-right text-[12px]">
                      {r.affordability.povertyRatio != null
                        ? `${r.affordability.povertyRatio.toFixed(1)}× · ${POVERTY_LABELS[r.affordability.povertyClass]}`
                        : '—'}
                    </td>
                  ))}
                </tr>
              </>
            )}
          </tbody>
        </table>
      </section>

      {mode === 'city' && provZwg.length > 0 && (
        <section className="mt-10">
          <SectionHead
            title="Official inflation in these places"
            lede="Our observed prices are thin outside Harare. Official provincial inflation is the more reliable comparison for now, and it is published for every province."
          />
          <Ledger>
            {results.map((r) => {
              const city = cities.find((c) => c.id === r.profile.locationId)
              const prov = provZwg.find((p) => p.locationId === city?.province)
              return (
                <LedgerRow
                  key={r.label}
                  label={r.label}
                  sub={prov ? `${prov.name} province` : 'Province not matched'}
                  meta={<Badge tone="official">Official</Badge>}
                  value={prov ? <span>{prov.yoy.toFixed(1)}%<span className="unit-label ml-1">y/y ZiG</span></span> : '—'}
                />
              )
            })}
          </Ledger>
        </section>
      )}

      {mode === 'city' && (
        <GapNotice>
          <strong>An honest limit on city comparison.</strong> Almost all our current price
          observations come from Harare — Mbare Musika in particular. Prices genuinely differ
          between cities, but we cannot yet show that from our own data, so a city comparison
          currently differs only where your inputs differ.{' '}
          <Link href="/contribute">Prices from outside Harare</Link> are the single most useful
          thing anyone can contribute.
        </GapNotice>
      )}

      <p className="mt-8 text-[13px]">
        <Link href={`/build?${profileToQuery(base)}`}>← Change the household</Link>
        <Link href={`/simulate?${profileToQuery(base)}`} className="ml-4">Simulate a change →</Link>
      </p>
    </div>
  )
}
