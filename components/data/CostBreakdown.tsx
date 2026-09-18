import Link from 'next/link'
import type { HouseholdCost } from '@/lib/calc/types'
import type { AffordabilityResult } from '@/lib/calc/affordability'
import { POVERTY_LABELS } from '@/lib/calc/affordability'
import { fmtMoney, fmtDate, confidenceLabel } from '@/lib/format'
import { Ledger, LedgerRow, Badge, GapNotice } from './ui'
import { Provenance } from './Provenance'
import { CompositionBar } from '@/components/charts/primitives'
import { BASIS_LABELS, type RateBasis } from '@/lib/currency'

const BASIS_TONE: Record<string, 'official' | 'community' | 'estimate' | 'mute' | 'good'> = {
  official: 'official',
  tariff: 'official',
  observation: 'good',
  community: 'community',
  estimate: 'estimate',
}

const BASIS_WORD: Record<string, string> = {
  official: 'Official statistic',
  tariff: 'Published tariff',
  observation: 'Observed prices',
  community: 'Community reported',
  estimate: 'Estimate',
}

export function CostBreakdown({
  cost,
  affordability,
}: {
  cost: HouseholdCost
  affordability?: AffordabilityResult
}) {
  const priced = cost.lines.filter((l) => l.amount > 0)
  const gaps = cost.lines.filter((l) => l.amount === 0 && l.warnings.length > 0)

  return (
    <div>
      <div className="rule-t rule-b py-6">
        <p className="unit-label mb-2">Estimated monthly cost</p>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
          <span className="figure text-[clamp(2.2rem,7vw,3.5rem)] leading-none">
            {fmtMoney(cost.total, cost.currency, { decimals: 2 })}
          </span>
          <span className="unit-label">
            {BASIS_LABELS[cost.basis as RateBasis] ?? cost.basis} rate
          </span>
        </div>
        <p className="mt-3 text-[14px]" style={{ color: 'var(--ink-soft)' }}>
          {fmtMoney(cost.totalEssential, cost.currency, { decimals: 2 })} essential
          {cost.totalDiscretionary > 0 && (
            <> · {fmtMoney(cost.totalDiscretionary, cost.currency, { decimals: 2 })} discretionary</>
          )}
          {cost.asOf && <> · prices as of {fmtDate(cost.asOf)}</>}
        </p>

        {gaps.length > 0 && (
          <p className="mt-3 text-[14px] font-semibold" style={{ color: 'var(--warn)' }}>
            This total is incomplete — {gaps.length} cost area{gaps.length === 1 ? '' : 's'} could
            not be calculated. Your real cost is higher.
          </p>
        )}
      </div>

      {priced.length > 0 && (
        <div className="py-5">
          <CompositionBar
            parts={priced.map((l) => ({ label: l.categoryName, value: l.amount }))}
            total={cost.total}
            currency={cost.currency}
          />
        </div>
      )}

      <Ledger>
        {cost.lines.map((l) => (
          <LedgerRow
            key={l.categoryId}
            label={
              <span className="flex flex-wrap items-center gap-2">
                {l.categoryName}
                {l.amount > 0 && <Badge tone={BASIS_TONE[l.basis] ?? 'mute'}>{BASIS_WORD[l.basis] ?? l.basis}</Badge>}
              </span>
            }
            sub={
              l.amount > 0 && l.steps.length > 0 ? (
                <details>
                  <summary className="cursor-pointer text-[12px]" style={{ color: 'var(--ink-mute)' }}>
                    Show how this was calculated
                  </summary>
                  <table className="mt-2 w-full text-[12px]">
                    <tbody>
                      {l.steps.map((s, i) => (
                        <tr key={i}>
                          <td className="py-0.5 pr-3" style={{ color: 'var(--ink-soft)' }}>{s.label}</td>
                          <td className="py-0.5 pr-3" style={{ color: 'var(--ink-mute)' }}>{s.detail}</td>
                          <td className="num py-0.5 text-right">{s.value != null ? s.value.toLocaleString() : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {l.assumptions.length > 0 && (
                    <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[12px]" style={{ color: 'var(--ink-mute)' }}>
                      {l.assumptions.map((a, i) => <li key={i}>{a}</li>)}
                    </ul>
                  )}
                </details>
              ) : undefined
            }
            meta={
              l.amount > 0 ? (
                <Provenance sources={l.sources} asOf={l.asOf} confidence={l.confidence} compact />
              ) : (
                <span className="text-[12px]" style={{ color: 'var(--warn)' }}>{l.warnings[0]}</span>
              )
            }
            value={l.amount > 0 ? fmtMoney(l.amount, l.currency, { decimals: 2 }) : <span className="unit-label">not included</span>}
            muted={l.amount === 0}
          />
        ))}
        <LedgerRow
          label="Total"
          value={fmtMoney(cost.total, cost.currency, { decimals: 2 })}
          emphasis
        />
      </Ledger>

      {affordability && affordability.netIncome > 0 && (
        <AffordabilityPanel a={affordability} />
      )}

      {cost.warnings.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-[13px]" style={{ color: 'var(--ink-soft)' }}>
            {cost.warnings.length} note{cost.warnings.length === 1 ? '' : 's'} on this calculation
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
            {[...new Set(cost.warnings)].map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </details>
      )}
    </div>
  )
}

const PRESSURE_COPY: Record<string, { label: string; tone: string }> = {
  comfortable: { label: 'Comfortable', tone: 'var(--good)' },
  manageable: { label: 'Manageable', tone: 'var(--good)' },
  tight: { label: 'Tight', tone: 'var(--warn)' },
  critical: { label: 'Critical', tone: 'var(--accent)' },
  deficit: { label: 'In deficit', tone: 'var(--accent)' },
}

function AffordabilityPanel({ a }: { a: AffordabilityResult }) {
  const p = PRESSURE_COPY[a.pressure]
  const conf = confidenceLabel(0.8)

  return (
    <section className="mt-10">
      <div className="rule-t rule-b py-6">
        <p className="unit-label mb-3">Can this income cover this life?</p>

        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-4">
          <div>
            <p className="figure text-[clamp(1.6rem,4.5vw,2.25rem)] leading-none" style={{ color: p.tone }}>
              {(a.expensePressure * 100).toFixed(0)}%
            </p>
            <p className="unit-label mt-1">of income spent · {p.label}</p>
          </div>
          <div>
            <p className="figure text-[clamp(1.6rem,4.5vw,2.25rem)] leading-none"
               style={{ color: a.surplus < 0 ? 'var(--accent)' : 'var(--ink)' }}>
              {fmtMoney(a.surplus, a.currency, { decimals: 2 })}
            </p>
            <p className="unit-label mt-1">{a.surplus < 0 ? 'shortfall' : 'left over'} each month</p>
          </div>
        </div>

        {a.povertyRatio != null && a.householdTcpl != null && (
          <div className="mt-6">
            <p className="text-[15px]">
              Against the official poverty line, this household is{' '}
              <strong>{POVERTY_LABELS[a.povertyClass].toLowerCase()}</strong>.
            </p>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
              ZIMSTAT&rsquo;s total consumption poverty line for {a.householdSize}{' '}
              {a.householdSize === 1 ? 'person' : 'people'} is{' '}
              {fmtMoney(a.householdTcpl, a.currency, { decimals: 2 })} a month
              {a.povertyLines && ` (published as ${fmtMoney(a.povertyLines.tcpl, a.povertyLines.currency, { decimals: 2 })} per person, ${a.povertyLines.period})`}.
              This income is {a.povertyRatio.toFixed(1)}× that line.
            </p>
          </div>
        )}

        <Provenance
          sources={a.sources}
          asOf={a.povertyLines?.period ?? null}
          confidence={0.95}
          basis={BASIS_LABELS[a.basis as RateBasis]}
        />
      </div>

      {a.assumptions.length > 0 && (
        <ul className="mt-4 list-disc space-y-1 pl-5 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
          {a.assumptions.map((s, i) => <li key={i}>{s}</li>)}
        </ul>
      )}

      {a.warnings.length > 0 && (
        <GapNotice>
          {a.warnings.map((w, i) => <p key={i} className={i ? 'mt-2' : ''}>{w}</p>)}
        </GapNotice>
      )}
    </section>
  )
}
