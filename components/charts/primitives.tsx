/**
 * Bespoke SVG chart primitives.
 *
 * Built directly on d3-scale/d3-shape rather than a charting library,
 * because the things this product must express — currency-era breaks,
 * uncertainty bands, thin-data marks — are exactly what off-the-shelf
 * charts cannot say, and because a default library look is banned by the
 * design brief.
 *
 * Every chart is server-renderable and carries a text alternative.
 */
import { scaleLinear, scaleBand, scalePoint } from 'd3-scale'
import { line as d3line, area as d3area, curveMonotoneX } from 'd3-shape'

export type SeriesPoint = {
  label: string
  value: number
  /** Points in different eras are never joined by a line. */
  era?: string
  n?: number
  /** Drawn as a band when present. */
  low?: number
  high?: number
  estimated?: boolean
}

export function LineChart({
  data,
  height = 220,
  width = 720,
  currency = '',
  valueFormat = (v: number) => v.toFixed(2),
  title,
  description,
}: {
  data: SeriesPoint[]
  height?: number
  width?: number
  currency?: string
  valueFormat?: (v: number) => string
  title: string
  description?: string
}) {
  if (!data.length) return <EmptyChart title={title} />

  const m = { top: 16, right: 16, bottom: 30, left: 52 }
  const iw = width - m.left - m.right
  const ih = height - m.top - m.bottom

  const x = scalePoint<string>().domain(data.map((d) => d.label)).range([0, iw]).padding(0.5)
  const values = data.flatMap((d) => [d.value, d.low ?? d.value, d.high ?? d.value])
  const maxV = Math.max(...values)
  const y = scaleLinear().domain([0, maxV * 1.1 || 1]).range([ih, 0]).nice()

  // Split into runs of the same era so a currency change renders as a
  // labelled gap rather than a line implying continuity.
  const runs: SeriesPoint[][] = []
  for (const d of data) {
    const last = runs[runs.length - 1]
    if (!last || (last[0].era ?? '') !== (d.era ?? '')) runs.push([d])
    else last.push(d)
  }

  const mkLine = d3line<SeriesPoint>().x((d) => x(d.label)!).y((d) => y(d.value)).curve(curveMonotoneX)
  const mkArea = d3area<SeriesPoint>()
    .x((d) => x(d.label)!)
    .y0((d) => y(d.low ?? d.value))
    .y1((d) => y(d.high ?? d.value))
    .curve(curveMonotoneX)

  const ticks = y.ticks(4)
  const labelEvery = Math.max(1, Math.ceil(data.length / 7))

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
        // width:100% with height:auto lets the viewBox aspect ratio govern,
        // so the chart fills its column instead of being letterboxed.
        style={{ width: '100%', height: 'auto', overflow: 'visible' }}
      >
        <title>{title}</title>
        {description && <desc>{description}</desc>}
        <g transform={`translate(${m.left},${m.top})`}>
          {ticks.map((t) => (
            <g key={t} transform={`translate(0,${y(t)})`}>
              <line x1={0} x2={iw} stroke="var(--rule)" strokeWidth={1} />
              <text x={-8} dy="0.32em" textAnchor="end" fill="var(--ink-mute)" className="num chart-tick">
                {valueFormat(t)}
              </text>
            </g>
          ))}

          {runs.map((run, ri) => (
            <g key={ri}>
              {run.some((d) => d.low != null) && (
                <path d={mkArea(run) ?? ''} fill="var(--accent)" opacity={0.14} />
              )}
              {run.length > 1 && (
                <path d={mkLine(run) ?? ''} fill="none" stroke="var(--accent)" strokeWidth={2}
                      strokeLinecap="round" strokeLinejoin="round" />
              )}
              {run.map((d) => (
                <circle key={d.label} cx={x(d.label)} cy={y(d.value)} r={run.length === 1 ? 4 : 2.5}
                        fill={d.estimated ? 'var(--ground)' : 'var(--accent)'}
                        stroke="var(--accent)" strokeWidth={d.estimated ? 1.5 : 0}
                        strokeDasharray={d.estimated ? '2 1.5' : undefined}>
                  <title>{`${d.label}: ${currency} ${valueFormat(d.value)}${d.n ? ` (n=${d.n})` : ''}`}</title>
                </circle>
              ))}
            </g>
          ))}

          {/* Era boundaries: an explicit labelled break, never interpolation. */}
          {runs.slice(1).map((run, i) => {
            const prev = runs[i]
            const xa = x(prev[prev.length - 1].label)!
            const xb = x(run[0].label)!
            const mid = (xa + xb) / 2
            return (
              <g key={`brk-${i}`}>
                <line x1={mid} x2={mid} y1={0} y2={ih} stroke="var(--rule-strong)" strokeWidth={1} strokeDasharray="3 3" />
                <text x={mid + 4} y={10} fill="var(--ink-mute)" className="unit-label chart-note">
                  {run[0].era} era
                </text>
              </g>
            )
          })}

          <line x1={0} x2={iw} y1={ih} y2={ih} stroke="var(--rule-strong)" strokeWidth={1} />
          {data.map((d, i) =>
            i % labelEvery === 0 ? (
              <text key={d.label} x={x(d.label)} y={ih + 20} textAnchor="middle" fill="var(--ink-mute)" className="chart-axis">
                {d.label}
              </text>
            ) : null,
          )}
        </g>
      </svg>
      <figcaption className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead><tr><th>Period</th><th>Value ({currency})</th></tr></thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label}><td>{d.label}</td><td>{valueFormat(d.value)}</td></tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  )
}

export function BarChart({
  data,
  currency = '',
  valueFormat = (v: number) => v.toFixed(0),
  title,
  highlight,
}: {
  data: { label: string; value: number; tone?: 'accent' | 'good' | 'official' | 'mute' }[]
  height?: number
  width?: number
  currency?: string
  valueFormat?: (v: number) => string
  title: string
  highlight?: string
}) {
  if (!data.length) return <EmptyChart title={title} />

  // Rendered as HTML rather than SVG. A horizontal bar chart is a ledger
  // with proportional bars, and HTML keeps the labels at a real font size
  // on narrow screens instead of scaling them down with a viewBox.
  const max = Math.max(...data.map((d) => Math.abs(d.value)), 1e-9)
  const hasNegative = data.some((d) => d.value < 0)

  const tone = (t?: string) =>
    t === 'good' ? 'var(--good)' : t === 'official' ? 'var(--official)' : t === 'mute' ? 'var(--rule-strong)' : 'var(--accent)'

  return (
    <figure className="m-0" role="group" aria-label={title}>
      <table className="w-full border-collapse text-[14px]">
        <caption className="sr-only">{title}</caption>
        <tbody>
          {data.map((d) => {
            const pct = (Math.abs(d.value) / max) * 100
            const isHi = highlight === d.label
            return (
              <tr key={d.label}>
                <th
                  scope="row"
                  className="w-[38%] max-w-[11rem] py-1.5 pr-3 text-left align-middle font-normal"
                  style={{ color: isHi ? 'var(--ink)' : 'var(--ink-soft)', fontWeight: isHi ? 700 : 500 }}
                >
                  {d.label}
                </th>
                <td className="py-1.5 align-middle">
                  <div className="flex items-center gap-2">
                    <div
                      className="relative flex-1"
                      style={{ height: 14, background: 'var(--rule)', borderRadius: 1 }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          left: hasNegative && d.value < 0 ? undefined : 0,
                          right: hasNegative && d.value < 0 ? '50%' : undefined,
                          width: `${hasNegative ? pct / 2 : pct}%`,
                          height: '100%',
                          background: tone(d.tone),
                          opacity: isHi ? 1 : 0.85,
                          borderRadius: 1,
                        }}
                      />
                    </div>
                    <span
                      className="num shrink-0 tabular-nums"
                      style={{ minWidth: '4.5rem', textAlign: 'right', fontWeight: isHi ? 700 : 400 }}
                    >
                      {valueFormat(d.value)}
                    </span>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {currency && <figcaption className="sr-only">Values in {currency}</figcaption>}
    </figure>
  )
}

/** Horizontal composition bar — where a budget goes, without a pie chart. */
export function CompositionBar({
  parts,
  total,
  currency,
}: {
  parts: { label: string; value: number; tone?: string }[]
  total: number
  currency: string
}) {
  const shown = parts.filter((p) => p.value > 0)
  if (!shown.length || total <= 0) return null
  const palette = ['var(--accent)', 'var(--official)', 'var(--good)', 'var(--warn)', 'var(--color-msasa-300)', 'var(--color-verdite-300)']

  return (
    <div>
      <div className="flex w-full overflow-hidden rounded-[2px]" style={{ height: 14 }} role="img"
           aria-label={shown.map((p) => `${p.label} ${((p.value / total) * 100).toFixed(0)} percent`).join(', ')}>
        {shown.map((p, i) => (
          <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: palette[i % palette.length] }} title={`${p.label}: ${((p.value / total) * 100).toFixed(1)}%`} />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 p-0 text-[12px]" style={{ listStyle: 'none' }}>
        {shown.map((p, i) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span aria-hidden="true" style={{ width: 8, height: 8, background: palette[i % palette.length], borderRadius: 1, display: 'inline-block' }} />
            <span style={{ color: 'var(--ink-soft)' }}>{p.label}</span>
            <span className="num" style={{ color: 'var(--ink-mute)' }}>{((p.value / total) * 100).toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function EmptyChart({ title }: { title: string }) {
  return (
    <div className="rule-t rule-b py-8 text-center text-[13px]" style={{ color: 'var(--ink-mute)' }}>
      No data available for {title.toLowerCase()}.
    </div>
  )
}
