/**
 * Household cost result — a financial dashboard, not a report.
 *
 * The number leads. Everything that explains how the number was reached —
 * steps, sources, assumptions — sits behind a disclosure, because the brief
 * is explicit that detail is an interaction, not a paragraph.
 *
 * The one thing that is never hidden is an incomplete total: a figure with a
 * hole in it looks like a cheap city, so the gap is a chip beside the number.
 */
import type { HouseholdCost, CostLine } from '@/lib/calc/types'
import type { AffordabilityResult } from '@/lib/calc/affordability'
import { POVERTY_LABELS } from '@/lib/calc/affordability'
import { fmtMoney, relativeAge, confidenceLabel } from '@/lib/format'
import { BASIS_LABELS, type RateBasis } from '@/lib/currency'
import { Button, Card, Chip, Disclosure, Icon, SectionHeader, type ChipTone } from '@/components/ui'
import { StatusChip, KeyValue, type DataStatus } from '@/components/data'
import { Donut, Legend } from '@/components/charts'

const BASIS_STATUS: Record<string, DataStatus> = {
  official: 'official',
  tariff: 'official',
  observation: 'current',
  community: 'community',
  estimate: 'estimate',
}

const PRESSURE_TONE: Record<string, ChipTone> = {
  comfortable: 'positive',
  manageable: 'positive',
  tight: 'caution',
  critical: 'critical',
  deficit: 'critical',
}

const PRESSURE_LABEL: Record<string, string> = {
  comfortable: 'Comfortable',
  manageable: 'Manageable',
  tight: 'Tight',
  critical: 'Critical',
  deficit: 'Deficit',
}

export function CostResult({
  cost,
  affordability,
  title = 'Monthly cost',
  adjustHref,
}: {
  cost: HouseholdCost
  affordability?: AffordabilityResult
  title?: string
  /**
   * Where to send someone who disagrees with a line. Supplied by the
   * builder; omitted elsewhere, where there is no interview to go back to.
   */
  adjustHref?: (categoryId: string) => string
}) {
  const priced = cost.lines.filter((l) => l.amount > 0).sort((a, b) => b.amount - a.amount)
  const gaps = cost.lines.filter((l) => l.amount === 0 && l.warnings.length > 0)
  const money = (v: number) => fmtMoney(v, cost.currency, { decimals: 0 })
  const conf = confidenceLabel(cost.confidence)

  const income = affordability?.netIncome ?? 0
  const hasIncome = income > 0

  return (
    <div>
      {/* Headline ---------------------------------------------------- */}
      <Card variant="filled" padding={22}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ minWidth: 0 }}>
            <p className="t-label">{title}</p>
            <p className="t-metric-xl num" style={{ marginTop: 6 }}>
              {fmtMoney(cost.total, cost.currency, { decimals: 2 })}
            </p>
          </div>

          {hasIncome && (
            <div style={{ textAlign: 'right' }}>
              <p className="t-label">Left over</p>
              <p
                className="t-metric num"
                style={{ marginTop: 6, color: affordability!.surplus < 0 ? 'var(--critical)' : 'var(--positive)' }}
              >
                {fmtMoney(affordability!.surplus, cost.currency, { decimals: 0 })}
              </p>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 16 }}>
          <Chip icon="currency_exchange">{BASIS_LABELS[cost.basis as RateBasis] ?? cost.basis} rate</Chip>
          {cost.asOf && <Chip icon="schedule">{relativeAge(cost.asOf)}</Chip>}
          <Chip icon="check_circle">{conf.label}</Chip>
          {gaps.length > 0 && (
            <Chip tone="caution" icon="warning">
              {gaps.length} area{gaps.length === 1 ? '' : 's'} unpriced
            </Chip>
          )}
        </div>

        {hasIncome && (
          <div style={{ marginTop: 20 }}>
            <IncomeGauge affordability={affordability!} currency={cost.currency} />
          </div>
        )}
      </Card>

      {/* Composition -------------------------------------------------- */}
      {priced.length > 0 && (
        <Card variant="outlined" padding={20} style={{ marginTop: 20 }}>
          <p className="t-label" style={{ marginBottom: 16 }}>Where it goes</p>
          <div className="liz-result">
            <Legend
              items={priced.map((l) => ({ label: l.categoryName, value: l.amount }))}
              total={cost.total}
              format={money}
            />
            <Donut
              segments={priced.map((l) => ({ label: l.categoryName, value: l.amount }))}
              size={180}
              centreValue={money(cost.totalEssential)}
              centreLabel="essential"
              title="Monthly cost by category"
            />
          </div>
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <KeyValue label="Essential" value={money(cost.totalEssential)} />
            <KeyValue label="Discretionary" value={money(cost.totalDiscretionary)} />
          </div>
        </Card>
      )}

      {/* Line items --------------------------------------------------- */}
      <section style={{ marginTop: 40 }}>
        <SectionHeader title="Line by line" />
        <div className="liz-list">
          {cost.lines.map((l) => (
            <LineItem key={l.categoryId} line={l} currency={cost.currency} adjustHref={adjustHref?.(l.categoryId)} />
          ))}
        </div>
      </section>

      {/* Affordability ------------------------------------------------ */}
      {affordability && hasIncome && (
        <section style={{ marginTop: 40 }}>
          <SectionHeader title="Against the official lines" />
          <Card variant="outlined" padding={20}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
              <Chip tone={PRESSURE_TONE[affordability.pressure] ?? 'neutral'} icon="balance">
                {PRESSURE_LABEL[affordability.pressure] ?? affordability.pressure}
              </Chip>
              <StatusChip status="official" size="md" />
            </div>
            <KeyValue label="Monthly income" value={fmtMoney(affordability.netIncome, cost.currency, { decimals: 0 })} />
            <KeyValue label="Spent on essentials" value={`${(affordability.essentialPressure * 100).toFixed(0)}%`} />
            {affordability.householdTcpl != null && (
              <KeyValue
                label="Poverty line, this household"
                value={fmtMoney(affordability.householdTcpl, cost.currency, { decimals: 0 })}
                sub="ZIMSTAT TCPL"
              />
            )}
            {affordability.povertyRatio != null && (
              <KeyValue
                label="Income vs poverty line"
                value={`${affordability.povertyRatio.toFixed(2)}×`}
                sub={POVERTY_LABELS[affordability.povertyClass]}
                emphasis
              />
            )}

            {affordability.steps.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <Disclosure label="View calculation" icon="calculate">
                  <StepList steps={affordability.steps} />
                </Disclosure>
              </div>
            )}
          </Card>
        </section>
      )}

      {/* Gaps --------------------------------------------------------- */}
      {gaps.length > 0 && (
        <section style={{ marginTop: 40 }}>
          <SectionHeader title="Not in this total" subtitle="We hold no usable price, so nothing was invented." />
          <div className="liz-list">
            {gaps.map((g) => (
              <div key={g.categoryId} className="liz-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 0' }}>
                <span className="t-body" style={{ fontWeight: 600, minWidth: 0 }}>{g.categoryName}</span>
                <StatusChip status="none" />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Method ------------------------------------------------------- */}
      {(cost.assumptions.length > 0 || cost.warnings.length > 0) && (
        <section style={{ marginTop: 32 }}>
          <Disclosure label="Assumptions & caveats" icon="info" tone="quiet">
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {cost.warnings.map((w) => (
                <li key={w} className="t-sm" style={{ color: 'var(--caution-text, var(--text-2))' }}>{w}</li>
              ))}
              {cost.assumptions.map((a) => (
                <li key={a} className="t-sm" style={{ color: 'var(--text-2)' }}>{a}</li>
              ))}
            </ul>
          </Disclosure>
        </section>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */

function LineItem({ line, currency, adjustHref }: { line: CostLine; currency: string; adjustHref?: string }) {
  const unpriced = line.amount === 0
  return (
    <div style={{ padding: '14px 0' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <p className="t-body" style={{ fontWeight: 600 }}>{line.categoryName}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
            <StatusChip status={unpriced ? 'none' : BASIS_STATUS[line.basis] ?? 'estimate'} />
            {line.isEssential && <Chip size="sm">Essential</Chip>}
          </div>
        </div>
        <p className="t-metric-sm num" style={{ flexShrink: 0, color: unpriced ? 'var(--text-3)' : undefined }}>
          {unpriced ? '—' : fmtMoney(line.amount, currency, { decimals: 2 })}
        </p>
      </div>

      {adjustHref && (
        <div style={{ marginTop: 8 }}>
          <Button href={adjustHref} variant="text" size="sm" trailingIcon="arrow_forward">
            {unpriced ? 'Add it' : 'Adjust'}
          </Button>
        </div>
      )}

      {line.steps.length > 0 && (
        <Disclosure label="View calculation" icon="calculate" tone="quiet">
          <StepList steps={line.steps} />
          {line.sources.length > 0 && (
            <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 10 }}>
              <Icon name="database" size={12} style={{ verticalAlign: -1, marginRight: 4 }} />
              {line.sources.map((s) => s.name).join(', ')}
            </p>
          )}
        </Disclosure>
      )}
    </div>
  )
}

function StepList({ steps }: { steps: { label: string; detail: string; value?: number; unit?: string }[] }) {
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {steps.map((s, i) => (
        <li key={`${s.label}-${i}`} style={{ display: 'flex', gap: 10 }}>
          <span
            className="t-xs num"
            style={{
              flexShrink: 0, width: 20, height: 20, borderRadius: 'var(--radius-full)',
              background: 'var(--surface-2)', color: 'var(--text-3)',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            {i + 1}
          </span>
          <span style={{ minWidth: 0 }}>
            <span className="t-sm" style={{ fontWeight: 600, display: 'block' }}>{s.label}</span>
            <span className="t-xs num" style={{ color: 'var(--text-2)' }}>{s.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Income split into essential, discretionary and what is left. */
function IncomeGauge({ affordability, currency }: { affordability: AffordabilityResult; currency: string }) {
  const income = affordability.netIncome
  if (income <= 0) return null

  const ess = Math.min(affordability.essentialCost / income, 1)
  const disc = Math.min(Math.max((affordability.totalCost - affordability.essentialCost) / income, 0), 1 - ess)

  return (
    <div>
      <div className="liz-gauge" role="img" aria-label={`Essentials take ${(ess * 100).toFixed(0)}% of income`}>
        <span className="liz-gauge__fill" style={{ width: `${ess * 100}%`, background: 'var(--primary)' }} />
        <span
          className="liz-gauge__fill"
          style={{ left: `${ess * 100}%`, width: `${disc * 100}%`, background: 'var(--accent)' }}
        />
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 10 }}>
        <GaugeKey color="var(--primary)" label="Essentials" value={fmtMoney(affordability.essentialCost, currency, { decimals: 0 })} />
        {affordability.discretionaryCost > 0 && (
          <GaugeKey color="var(--accent)" label="Other" value={fmtMoney(affordability.discretionaryCost, currency, { decimals: 0 })} />
        )}
        <GaugeKey color="var(--surface-2)" label="Left" value={fmtMoney(Math.max(affordability.surplus, 0), currency, { decimals: 0 })} />
      </div>
    </div>
  )
}

function GaugeKey({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 3, background: color, flexShrink: 0 }} />
      <span className="t-xs" style={{ color: 'var(--text-2)' }}>{label}</span>
      <span className="t-xs num" style={{ fontWeight: 650 }}>{value}</span>
    </span>
  )
}
