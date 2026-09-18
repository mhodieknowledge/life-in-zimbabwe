import type { SourceRef } from '@/lib/calc/types'
import { confidenceLabel, fmtDate, relativeAge, FRESHNESS_COPY } from '@/lib/format'
import type { FreshnessState } from '@/lib/quality'

/**
 * The provenance stamp: the most-repeated component in the system.
 *
 * Every number on the platform carries one. It must stay legible at 11px
 * and must never be optional — a figure without its source is not a fact.
 */
export function Provenance({
  sources,
  asOf,
  confidence,
  freshness,
  basis,
  compact = false,
}: {
  sources: SourceRef[]
  asOf?: string | null
  confidence?: number
  freshness?: FreshnessState
  basis?: string
  compact?: boolean
}) {
  const conf = confidence != null ? confidenceLabel(confidence) : null
  const fresh = freshness ? FRESHNESS_COPY[freshness] : null

  return (
    <p
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-tight"
      style={{ color: 'var(--ink-mute)' }}
    >
      {sources.length > 0 && (
        <span>
          {sources.map((s, i) => (
            <span key={s.id}>
              {i > 0 && ', '}
              {s.url ? (
                <a href={s.url} rel="nofollow noopener" target="_blank" className="underline">
                  {s.name}
                </a>
              ) : (
                s.name
              )}
            </span>
          ))}
        </span>
      )}

      {asOf && (
        <>
          <Dot />
          <span title={fmtDate(asOf)}>{compact ? relativeAge(asOf) : `as of ${fmtDate(asOf)}`}</span>
        </>
      )}

      {fresh && fresh.tone !== 'good' && (
        <>
          <Dot />
          <span
            style={{
              color: fresh.tone === 'alert' ? 'var(--accent)' : fresh.tone === 'warn' ? 'var(--warn)' : undefined,
              fontWeight: fresh.tone === 'alert' ? 600 : undefined,
            }}
          >
            {fresh.label}
          </span>
        </>
      )}

      {basis && (
        <>
          <Dot />
          <span>{basis}</span>
        </>
      )}

      {conf && (
        <>
          <Dot />
          <span className="inline-flex items-center gap-1" title={`${conf.label} (${(confidence! * 100).toFixed(0)}%)`}>
            <ConfidenceDots dots={conf.dots} />
            <span className="sr-only">{conf.label}</span>
          </span>
        </>
      )}
    </p>
  )
}

function Dot() {
  return <span aria-hidden="true" style={{ opacity: 0.45 }}>·</span>
}

function ConfidenceDots({ dots }: { dots: 1 | 2 | 3 }) {
  return (
    <span aria-hidden="true" className="inline-flex gap-[2px]">
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className="inline-block rounded-full"
          style={{
            width: 5,
            height: 5,
            background: i <= dots ? 'currentColor' : 'transparent',
            border: '1px solid currentColor',
            opacity: i <= dots ? 0.85 : 0.35,
          }}
        />
      ))}
    </span>
  )
}
