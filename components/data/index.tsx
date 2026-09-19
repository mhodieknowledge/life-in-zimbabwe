/**
 * Data display components.
 *
 * Trust is communicated through compact visual provenance — source, date,
 * observation count, status — never through explanatory paragraphs. Detail
 * lives behind a disclosure or a secondary surface.
 */
import type { ReactNode } from 'react'
import Link from 'next/link'
import { Icon, Chip, Card, type ChipTone } from '@/components/ui'
import type { FreshnessState } from '@/lib/quality'
import type { SourceRef } from '@/lib/calc/types'
import { relativeAge } from '@/lib/format'

/* ------------------------------------------------------------------ */
/* Data quality — compact states, never explained in prose             */
/* ------------------------------------------------------------------ */

export type DataStatus = 'current' | 'ageing' | 'stale' | 'historical' | 'thin' | 'none' | 'estimate' | 'community' | 'official'

const STATUS: Record<DataStatus, { label: string; tone: ChipTone; icon?: string }> = {
  current:    { label: 'Current',     tone: 'positive', icon: 'check_circle' },
  ageing:     { label: 'Ageing',      tone: 'neutral' },
  stale:      { label: 'Stale',       tone: 'caution',  icon: 'schedule' },
  historical: { label: 'Historical',  tone: 'neutral',  icon: 'history' },
  thin:       { label: 'Thin data',   tone: 'caution',  icon: 'warning' },
  none:       { label: 'No data',     tone: 'neutral' },
  estimate:   { label: 'Estimate',    tone: 'caution' },
  community:  { label: 'Community',   tone: 'primary',  icon: 'group' },
  official:   { label: 'Official',    tone: 'primary',  icon: 'verified' },
}

export function StatusChip({ status, size = 'sm' }: { status: DataStatus; size?: 'sm' | 'md' }) {
  const s = STATUS[status]
  return <Chip tone={s.tone} icon={s.icon} size={size}>{s.label}</Chip>
}

export function freshnessToStatus(f: FreshnessState): DataStatus {
  return f === 'live' ? 'current' : f
}

/* ------------------------------------------------------------------ */
/* Trend                                                               */
/* ------------------------------------------------------------------ */

/**
 * A directional change indicator.
 *
 * Only rendered where real historical data supports it — callers pass null
 * rather than a fabricated zero.
 */
export function Trend({ pct, size = 'sm' }: { pct: number | null; size?: 'sm' | 'md' }) {
  if (pct == null || !Number.isFinite(pct)) return null
  const flat = Math.abs(pct) < 0.05
  const up = pct > 0
  return (
    <span
      className="num"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1,
        fontSize: size === 'sm' ? 12.5 : 14,
        fontWeight: 650,
        color: flat ? 'var(--text-3)' : up ? 'var(--up)' : 'var(--down)',
      }}
    >
      <Icon name={flat ? 'remove' : up ? 'arrow_upward' : 'arrow_downward'} size={size === 'sm' ? 14 : 16} />
      {Math.abs(pct).toFixed(1)}%
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* Metadata line — the provenance voice                                */
/* ------------------------------------------------------------------ */

/**
 * Compact metadata: "Today · 3 observations · 1 seller".
 *
 * This replaces the old provenance paragraph. Full source detail is a link,
 * not a block of text.
 */
export function Meta({
  parts,
  className = '',
}: {
  parts: (string | null | undefined | false)[]
  className?: string
}) {
  const shown = parts.filter(Boolean) as string[]
  if (!shown.length) return null
  return (
    <p className={`t-xs num ${className}`} style={{ color: 'var(--text-3)' }}>
      {shown.join(' · ')}
    </p>
  )
}

/** Source attribution, compact. Detail lives at /data/sources. */
export function SourceBadge({ sources, asOf }: { sources: SourceRef[]; asOf?: string | null }) {
  if (!sources.length && !asOf) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <Icon name="database" size={13} style={{ color: 'var(--text-3)' }} />
      <span className="t-xs" style={{ color: 'var(--text-3)' }}>
        {sources.slice(0, 2).map((s) => s.name).join(', ')}
        {sources.length > 2 && ` +${sources.length - 2}`}
        {asOf && ` · ${relativeAge(asOf)}`}
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Metric widget                                                       */
/* ------------------------------------------------------------------ */

export function MetricWidget({
  label,
  value,
  unit,
  sub,
  trend,
  icon,
  href,
  status,
  accent,
  spark,
}: {
  label: string
  value: ReactNode
  unit?: string
  sub?: string
  trend?: number | null
  icon?: string
  href?: string
  status?: DataStatus
  accent?: boolean
  spark?: ReactNode
}) {
  const body = (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span className="t-label" style={{ color: accent ? 'var(--on-primary-container)' : undefined }}>
          {label}
        </span>
        {icon && <Icon name={icon} size={17} style={{ color: accent ? 'var(--primary)' : 'var(--text-3)' }} />}
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
        <span className="t-metric num">{value}</span>
        {unit && <span className="t-xs" style={{ color: 'var(--text-2)' }}>{unit}</span>}
        {trend != null && <Trend pct={trend} />}
      </div>

      {spark && <div style={{ marginTop: 10 }}>{spark}</div>}

      {(sub || status) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          {status && <StatusChip status={status} />}
          {sub && <span className="t-xs" style={{ color: 'var(--text-3)' }}>{sub}</span>}
        </div>
      )}
    </>
  )

  return (
    <Card
      href={href}
      variant={accent ? 'filled' : 'outlined'}
      padding={18}
      style={accent ? { background: 'var(--primary-container)', borderColor: 'transparent' } : undefined}
    >
      {body}
    </Card>
  )
}

/* ------------------------------------------------------------------ */
/* Category tile                                                       */
/* ------------------------------------------------------------------ */

export function CategoryTile({
  name,
  hint,
  count,
  icon,
  href,
  metric,
  disabled,
}: {
  name: string
  hint: string
  count?: number
  icon: string
  href: string
  metric?: string
  disabled?: boolean
}) {
  return (
    <Card
      href={disabled ? undefined : href}
      variant="outlined"
      padding={18}
      style={disabled ? { opacity: 0.55 } : undefined}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 40,
            height: 40,
            borderRadius: 'var(--radius-sm)',
            background: 'var(--primary-container)',
            color: 'var(--on-primary-container)',
            flexShrink: 0,
          }}
        >
          <Icon name={icon} size={21} fill />
        </span>
        {!disabled && <Icon name="arrow_outward" size={17} style={{ color: 'var(--text-3)' }} />}
      </div>

      <p className="t-h3" style={{ marginTop: 14 }}>{name}</p>
      <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 2 }}>{hint}</p>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 12 }}>
        {metric ? (
          <span className="t-metric-sm num">{metric}</span>
        ) : count != null ? (
          <>
            <span className="t-metric-sm num">{count}</span>
            <span className="t-xs" style={{ color: 'var(--text-3)' }}>prices</span>
          </>
        ) : (
          <span className="t-xs" style={{ color: 'var(--text-3)' }}>No data yet</span>
        )}
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------------ */
/* Price row — the most repeated component in the product              */
/* ------------------------------------------------------------------ */

/**
 * One priced item.
 *
 * Price is the dominant element. Long names (government fines carry whole
 * statutes) clamp to two lines rather than creating a wall of text, with the
 * full name available on hover and to assistive technology.
 */
export function PriceRow({
  name,
  unit,
  price,
  range,
  meta,
  status,
  trend,
  href,
}: {
  name: string
  unit?: string | null
  price: string
  range?: string | null
  meta?: string[]
  status?: DataStatus
  trend?: number | null
  href?: string
}) {
  const inner = (
    <div
      className="liz-row"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 16,
        padding: '14px 12px',
        borderRadius: 'var(--radius-sm)',
        marginInline: -12,
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <p className="t-body clamp-2" style={{ fontWeight: 550 }} title={name}>
          {name}
        </p>
        {unit && (
          <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 2 }}>
            per {unit}
          </p>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
          {status && <StatusChip status={status} />}
          {meta && meta.length > 0 && <Meta parts={meta} />}
        </div>
      </div>

      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, justifyContent: 'flex-end' }}>
          <span className="t-metric-sm num">{price}</span>
          {trend != null && <Trend pct={trend} />}
        </div>
        {range && (
          <p className="t-xs num" style={{ color: 'var(--text-3)', marginTop: 3 }}>
            {range}
          </p>
        )}
      </div>
    </div>
  )

  return href ? <Link href={href}>{inner}</Link> : inner
}

export function PriceList({ children }: { children: ReactNode }) {
  return (
    <div className="liz-list" style={{ display: 'flex', flexDirection: 'column' }}>
      {children}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Key-value rows for breakdowns                                       */
/* ------------------------------------------------------------------ */

export function KeyValue({
  label,
  value,
  sub,
  emphasis,
  muted,
  accent,
}: {
  label: ReactNode
  value: ReactNode
  sub?: ReactNode
  emphasis?: boolean
  muted?: boolean
  accent?: string
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        gap: 16,
        padding: emphasis ? '14px 0' : '10px 0',
        borderTop: emphasis ? '1px solid var(--border)' : undefined,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <span
          className={emphasis ? 't-h3' : 't-body'}
          style={{ color: muted ? 'var(--text-3)' : 'var(--text)' }}
        >
          {accent && (
            <span
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: 8,
                height: 8,
                borderRadius: 2,
                background: accent,
                marginRight: 8,
                verticalAlign: 'middle',
              }}
            />
          )}
          {label}
        </span>
        {sub && <div className="t-xs" style={{ color: 'var(--text-3)', marginTop: 2 }}>{sub}</div>}
      </div>
      <span
        className={`num ${emphasis ? 't-metric-sm' : 't-body'}`}
        style={{ color: muted ? 'var(--text-3)' : 'var(--text)', fontWeight: emphasis ? 700 : 550, flexShrink: 0 }}
      >
        {value}
      </span>
    </div>
  )
}
