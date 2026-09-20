/**
 * The budget, as a person reads it.
 *
 * A band first, a typical figure under it, then where the money goes and
 * what that means. Confidence and assumptions are present but folded away,
 * because someone deciding whether they can afford Bulawayo needs the
 * answer before they need the methodology.
 *
 * The one thing never folded away is an incomplete total. A budget missing
 * its largest category looks like a cheap city rather than a thin dataset,
 * so that says so above the number, not below it.
 */
import type { Budget, BudgetCategory } from '@/lib/calc/budget'
import { formatRange, CONFIDENCE_LABEL, type Confidence } from '@/lib/calc/range'
import type { Lever } from '@/lib/calc/levers'
import { fmtMoney } from '@/lib/format'
import { Card, Chip, Disclosure, Icon, SectionHeader, Button, type ChipTone } from '@/components/ui'

const CONFIDENCE_TONE: Record<Confidence, ChipTone> = {
  high: 'positive',
  moderate: 'neutral',
  low: 'caution',
  none: 'critical',
}

const PRESSURE_LABEL: Record<string, string> = {
  comfortable: 'Comfortable',
  manageable: 'Manageable',
  tight: 'Tight',
  deficit: 'Short',
}

const PRESSURE_TONE: Record<string, ChipTone> = {
  comfortable: 'positive',
  manageable: 'positive',
  tight: 'caution',
  deficit: 'critical',
}

export function BudgetResult({
  budget,
  adjustHref,
  levers = [],
  driving,
}: {
  budget: Budget
  adjustHref?: (categoryId: string) => string
  /** What would change this number, priced. */
  levers?: Lever[]
  /** Which category owns the month. */
  driving?: { label: string; share: number } | null
}) {
  const money = (v: number) => fmtMoney(v, budget.currency, { decimals: 0 })
  const bare = (v: number) => Math.round(v).toLocaleString('en-US')
  const present = budget.categories.filter((c) => !c.missing)
  const majorMissing = budget.completeness.missing.filter((m) => m.major)

  return (
    <div>
      {/* An incomplete total is a correction, not a footnote. */}
      {majorMissing.length > 0 && (
        <Card
          variant="outlined"
          padding={16}
          style={{ borderColor: 'var(--caution)', background: 'var(--caution-bg)' }}
        >
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <Icon name="warning" size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <p className="t-sm" style={{ fontWeight: 600 }}>
              This is not a full budget — {majorMissing.map((m) => m.label.toLowerCase()).join(' and ')}{' '}
              {majorMissing.length === 1 ? 'is' : 'are'} missing, so your real cost is higher.
            </p>
          </div>
        </Card>
      )}

      {/* Headline ---------------------------------------------------- */}
      <Card variant="filled" padding={22} style={{ marginTop: majorMissing.length ? 14 : 0 }}>
        <p className="t-label">Estimated monthly cost</p>
        <p className="t-metric-xl num" style={{ marginTop: 6, lineHeight: 1.05 }}>
          {formatRange(budget.total, money, bare)}
        </p>
        <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 8 }}>
          Typically about <span className="num" style={{ fontWeight: 700 }}>{money(budget.total.typical)}</span>
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>
          <Chip tone={CONFIDENCE_TONE[budget.confidence]} icon="shield">
            {CONFIDENCE_LABEL[budget.confidence]}
          </Chip>
        </div>
      </Card>

      {/* Affordability ------------------------------------------------ */}
      {budget.affordability && (
        <Card variant="outlined" padding={20} style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <p className="t-label">Left over each month</p>
              <p className="t-metric num" style={{ marginTop: 4 }}>
                {formatRange(budget.affordability.remaining, money, bare)}
              </p>
            </div>
            <Chip tone={PRESSURE_TONE[budget.affordability.pressure]} icon="balance">
              {PRESSURE_LABEL[budget.affordability.pressure]}
            </Chip>
          </div>
          <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 10 }}>
            On {money(budget.affordability.income)} a month
          </p>
        </Card>
      )}

      {/* Breakdown ---------------------------------------------------- */}
      <section style={{ marginTop: 32 }}>
        <SectionHeader title="Where it goes" />
        <div className="liz-list">
          {present.map((c) => (
            <CategoryRow key={c.id} category={c} currency={budget.currency} adjustHref={adjustHref?.(c.id)} />
          ))}
        </div>
      </section>

      {/* Not included ------------------------------------------------- */}
      {budget.completeness.missing.length > 0 && (
        <section style={{ marginTop: 28 }}>
          <SectionHeader title="Not included" />
          <div className="liz-list">
            {budget.completeness.missing.map((m) => (
              <div key={m.id} style={{ padding: '12px 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <p className="t-body" style={{ fontWeight: 600, color: 'var(--text-2)' }}>{m.label}</p>
                  {adjustHref && (
                    <Button href={adjustHref(m.id)} variant="text" size="sm" trailingIcon="arrow_forward">
                      Add
                    </Button>
                  )}
                </div>
                <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 2 }}>{m.why}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* What's driving this ------------------------------------------ */}
      {driving && (
        <section style={{ marginTop: 32 }}>
          <SectionHeader title="What's driving your cost" />
          <Card variant="outlined" padding={18}>
            <p className="t-body">
              <strong>{driving.label}</strong> is your biggest variable — about{' '}
              <strong>{Math.round(driving.share * 100)}%</strong> of the month.
            </p>
            {levers.length > 0 && (
              <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 8 }}>
                The changes below are priced against your own answers, not against an average.
              </p>
            )}
          </Card>
        </section>
      )}

      {/* Levers -------------------------------------------------------- */}
      {levers.length > 0 && (
        <section style={{ marginTop: 24 }}>
          <SectionHeader title="Want to bring this down?" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {levers.map((l) => (
              <a key={l.id} href={l.href} className="liz-lever">
                <span className="liz-lever__body">
                  <span className="liz-lever__label">{l.label}</span>
                  <span className="liz-lever__after num">
                    Your month becomes {formatRange(l.range, money, bare)}
                  </span>
                </span>
                <span className={`liz-lever__delta num${l.saving < 0 ? ' liz-lever__delta--up' : ''}`}>
                  {l.saving > 0 ? '−' : '+'}{money(Math.abs(l.saving))}
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* What this means ---------------------------------------------- */}
      {budget.insights.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <SectionHeader title="What this means" />
          <Card variant="outlined" padding={18}>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {budget.insights.map((i) => (
                <li key={i} className="t-sm" style={{ color: 'var(--text-2)' }}>{i}</li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  )
}

function CategoryRow({
  category,
  currency,
  adjustHref,
}: {
  category: BudgetCategory
  currency: string
  adjustHref?: string
}) {
  const money = (v: number) => fmtMoney(v, currency, { decimals: 0 })
  const bare = (v: number) => Math.round(v).toLocaleString('en-US')
  const hasDetail = category.assumptions.length > 0 || category.warnings.length > 0 || category.detail.length > 0

  return (
    <div style={{ padding: '14px 0' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <p className="t-body" style={{ fontWeight: 600 }}>{category.label}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
            <Chip size="sm" tone={CONFIDENCE_TONE[category.confidence]}>
              {CONFIDENCE_LABEL[category.confidence]}
            </Chip>
          </div>
        </div>
        <p className="t-metric-sm num" style={{ flexShrink: 0, textAlign: 'right' }}>
          {formatRange(category.range, money, bare)}
        </p>
      </div>

      {adjustHref && (
        <div style={{ marginTop: 8 }}>
          <Button href={adjustHref} variant="text" size="sm" trailingIcon="arrow_forward">Adjust</Button>
        </div>
      )}

      {hasDetail && (
        <Disclosure label="How this was worked out" icon="calculate" tone="quiet">
          {category.detail.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 10 }}>
              {category.detail.map((d) => (
                <div key={d.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span className="t-xs" style={{ color: 'var(--text-3)' }}>{d.label}</span>
                  <span className="t-xs num">{d.value}</span>
                </div>
              ))}
            </div>
          )}
          <ul style={{ margin: 0, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 5 }}>
            {category.assumptions.map((a) => (
              <li key={a} className="t-xs" style={{ color: 'var(--text-2)' }}>{a}</li>
            ))}
            {category.warnings.map((w) => (
              <li key={w} className="t-xs" style={{ color: 'var(--caution-text, var(--text-2))' }}>{w}</li>
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  )
}
