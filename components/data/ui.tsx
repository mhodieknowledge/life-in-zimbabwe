import type { ReactNode } from 'react'

/**
 * Stat row — the alternative to a card.
 *
 * A hairline rule, a small-caps label, a large tabular figure, a delta and
 * a provenance stamp. This is what the design language uses instead of a
 * grid of rounded rectangles.
 */
export function StatRow({
  label,
  figure,
  unit,
  delta,
  deltaTone,
  note,
  children,
}: {
  label: string
  figure: ReactNode
  unit?: string
  delta?: string
  deltaTone?: 'up' | 'down' | 'flat'
  note?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="rule-t py-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="unit-label">{label}</span>
        {delta && (
          <span
            className="num text-[12px] font-semibold"
            style={{
              color: deltaTone === 'up' ? 'var(--accent)' : deltaTone === 'down' ? 'var(--good)' : 'var(--ink-mute)',
            }}
          >
            {delta}
          </span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="figure text-[clamp(1.75rem,4vw,2.5rem)] leading-none">{figure}</span>
        {unit && <span className="unit-label">{unit}</span>}
      </div>
      {note && <div className="mt-2">{note}</div>}
      {children}
    </div>
  )
}

export function SectionHead({
  eyebrow,
  title,
  lede,
  id,
}: {
  eyebrow?: string
  title: string
  lede?: ReactNode
  id?: string
}) {
  return (
    <header className="mb-6" id={id}>
      {eyebrow && <p className="unit-label mb-2">{eyebrow}</p>}
      <h2 className="text-[clamp(1.4rem,3.2vw,2rem)]">{title}</h2>
      {lede && (
        <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          {lede}
        </p>
      )}
    </header>
  )
}

/** Data-gap notice. Gaps are shown, never quietly omitted. */
export function GapNotice({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'info' }) {
  return (
    <div
      className="my-4 border-l-[3px] py-3 pl-4 text-[13px] leading-relaxed"
      style={{
        borderColor: tone === 'warn' ? 'var(--warn)' : 'var(--rule-strong)',
        background: tone === 'warn' ? 'var(--warn-soft)' : 'transparent',
        color: 'var(--ink-soft)',
      }}
    >
      {children}
    </div>
  )
}

export function Badge({ children, tone = 'mute' }: { children: ReactNode; tone?: 'mute' | 'official' | 'community' | 'estimate' | 'good' | 'alert' }) {
  const styles: Record<string, { bg: string; fg: string }> = {
    mute: { bg: 'transparent', fg: 'var(--ink-mute)' },
    official: { bg: 'var(--official-soft)', fg: 'var(--official)' },
    community: { bg: 'var(--good-soft)', fg: 'var(--good)' },
    estimate: { bg: 'var(--warn-soft)', fg: 'var(--warn)' },
    good: { bg: 'var(--good-soft)', fg: 'var(--good)' },
    alert: { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
  }
  const s = styles[tone]
  return (
    <span
      className="unit-label inline-block rounded-[2px] px-1.5 py-0.5"
      style={{ background: s.bg, color: s.fg, border: s.bg === 'transparent' ? '1px solid var(--rule-strong)' : 'none' }}
    >
      {children}
    </span>
  )
}

/** Ledger — aligned rows for tabular data, with hairlines not boxes. */
export function Ledger({ children }: { children: ReactNode }) {
  return <div className="rule-b">{children}</div>
}

export function LedgerRow({
  label,
  sub,
  value,
  meta,
  emphasis,
  muted,
}: {
  label: ReactNode
  sub?: ReactNode
  value: ReactNode
  meta?: ReactNode
  emphasis?: boolean
  muted?: boolean
}) {
  return (
    <div className="rule-t flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
      <div className="min-w-0 flex-1">
        <div className={emphasis ? 'font-semibold' : ''} style={{ color: muted ? 'var(--ink-mute)' : 'var(--ink)' }}>
          {label}
        </div>
        {sub && <div className="mt-0.5 text-[12px]" style={{ color: 'var(--ink-mute)' }}>{sub}</div>}
        {meta && <div className="mt-1">{meta}</div>}
      </div>
      <div
        className={`num shrink-0 text-right ${emphasis ? 'figure text-[1.15rem]' : 'text-[15px]'}`}
        style={{ color: muted ? 'var(--ink-mute)' : 'var(--ink)' }}
      >
        {value}
      </div>
    </div>
  )
}
