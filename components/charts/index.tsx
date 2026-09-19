/**
 * Chart system.
 *
 * Categorical palette validated with the dataviz validator against both the
 * light surface (#ffffff) and the dark surface (#121212): all six checks
 * pass in both modes, so one palette serves both rather than an automatic
 * flip. Hues are assigned in fixed order and never cycled.
 *
 * Charts render on the server. Hover is CSS-driven so there is no JavaScript
 * cost for a tooltip, which matters on the slow connections this product is
 * built for.
 */
import type { ReactNode } from 'react'
import { scaleLinear, scalePoint, scaleBand } from 'd3-scale'
import { line as d3line, area as d3area, arc as d3arc, pie as d3pie, curveMonotoneX } from 'd3-shape'

/** Fixed categorical order. A 7th series folds into "Other", never a new hue. */
export const CATEGORICAL = ['#1769ff', '#0f9488', '#b87d00', '#7c3aed', '#db2777', '#65a30d'] as const

export function categoricalColor(i: number): string {
  return CATEGORICAL[i] ?? 'var(--text-3)'
}

/* ------------------------------------------------------------------ */
/* Sparkline — a trend hint inside a metric tile                       */
/* ------------------------------------------------------------------ */

export function Sparkline({
  values,
  width = 96,
  height = 28,
  color = 'var(--primary)',
  label,
}: {
  values: number[]
  width?: number
  height?: number
  color?: string
  label?: string
}) {
  if (values.length < 2) return null

  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const step = width / (values.length - 1)

  const pts = values.map((v, i) => [i * step, height - 2 - ((v - min) / span) * (height - 4)] as [number, number])
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const areaD = `${d} L${width},${height} L0,${height} Z`
  const last = pts[pts.length - 1]

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label ?? `Trend across ${values.length} points`}
      style={{ display: 'block', overflow: 'visible' }}
    >
      <path d={areaD} fill={color} opacity={0.1} />
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={3} fill={color} stroke="var(--bg)" strokeWidth={2} />
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* Trend chart — time series with currency-era breaks                  */
/* ------------------------------------------------------------------ */

export type TrendPoint = {
  label: string
  value: number
  era?: string
  n?: number
}

export function TrendChart({
  data,
  height = 260,
  width = 800,
  format = (v: number) => v.toFixed(2),
  title,
  color = 'var(--primary)',
}: {
  data: TrendPoint[]
  height?: number
  width?: number
  format?: (v: number) => string
  title: string
  color?: string
}) {
  if (data.length < 2) return null

  const m = { top: 18, right: 14, bottom: 30, left: 50 }
  const iw = width - m.left - m.right
  const ih = height - m.top - m.bottom

  const x = scalePoint<string>().domain(data.map((d) => d.label)).range([0, iw]).padding(0.5)
  const max = Math.max(...data.map((d) => d.value))
  const min = Math.min(...data.map((d) => d.value))
  // Magnitude axis starts at zero unless the series is a tight band, where a
  // zero baseline would flatten every real movement into a straight line.
  const tight = min > 0 && (max - min) / max < 0.35
  const y = scaleLinear().domain([tight ? min * 0.94 : 0, max * 1.06]).range([ih, 0]).nice()

  // Runs of the same era. A currency change is a discontinuity, not a slope.
  const runs: TrendPoint[][] = []
  for (const d of data) {
    const last = runs[runs.length - 1]
    if (!last || (last[0].era ?? '') !== (d.era ?? '')) runs.push([d])
    else last.push(d)
  }

  const mkLine = d3line<TrendPoint>().x((d) => x(d.label)!).y((d) => y(d.value)).curve(curveMonotoneX)
  const mkArea = d3area<TrendPoint>().x((d) => x(d.label)!).y0(ih).y1((d) => y(d.value)).curve(curveMonotoneX)
  const ticks = y.ticks(4)
  const labelEvery = Math.max(1, Math.ceil(data.length / 6))

  return (
    <figure style={{ margin: 0 }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
        style={{ width: '100%', height: 'auto', overflow: 'visible' }}
      >
        <defs>
          <linearGradient id="trendfill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.18} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>

        <g transform={`translate(${m.left},${m.top})`}>
          {ticks.map((t) => (
            <g key={t} transform={`translate(0,${y(t)})`}>
              <line x1={0} x2={iw} stroke="var(--border)" strokeWidth={1} />
              <text x={-10} dy="0.32em" textAnchor="end" className="chart-tick num">
                {format(t)}
              </text>
            </g>
          ))}

          {runs.map((run, ri) => (
            <g key={ri}>
              {run.length > 1 && <path d={mkArea(run) ?? ''} fill="url(#trendfill)" />}
              {run.length > 1 && (
                <path
                  d={mkLine(run) ?? ''}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {run.map((d) => (
                <circle
                  key={d.label}
                  cx={x(d.label)}
                  cy={y(d.value)}
                  r={run.length === 1 ? 4 : 2.5}
                  fill={color}
                  stroke="var(--bg)"
                  strokeWidth={run.length === 1 ? 2 : 0}
                />
              ))}
            </g>
          ))}

          {/* Era boundary: a labelled gap, never an interpolated line */}
          {runs.slice(1).map((run, i) => {
            const prev = runs[i]
            const xa = x(prev[prev.length - 1].label)!
            const xb = x(run[0].label)!
            const mid = (xa + xb) / 2
            return (
              <g key={`brk-${i}`}>
                <line x1={mid} x2={mid} y1={-6} y2={ih} stroke="var(--border-strong)" strokeWidth={1} strokeDasharray="4 4" />
                <text x={mid + 5} y={-6} className="chart-axis" style={{ fontWeight: 600 }}>
                  {run[0].era}
                </text>
              </g>
            )
          })}

          {/* Hover targets: full-height columns, CSS-driven tooltip */}
          {data.map((d) => (
            <g key={`hit-${d.label}`} className="liz-hit">
              <rect x={(x(d.label) ?? 0) - iw / data.length / 2} y={0} width={iw / data.length} height={ih} fill="transparent" />
              <line
                x1={x(d.label)} x2={x(d.label)} y1={0} y2={ih}
                stroke="var(--text-3)" strokeWidth={1} className="liz-hit__rule"
              />
              <circle cx={x(d.label)} cy={y(d.value)} r={5} fill={color} stroke="var(--bg)" strokeWidth={2} className="liz-hit__dot" />
              <title>{`${d.label}: ${format(d.value)}${d.n ? ` (${d.n} obs)` : ''}`}</title>
            </g>
          ))}

          <line x1={0} x2={iw} y1={ih} y2={ih} stroke="var(--border-strong)" strokeWidth={1} />
          {data.map((d, i) =>
            i % labelEvery === 0 ? (
              <text key={d.label} x={x(d.label)} y={ih + 20} textAnchor="middle" className="chart-axis">
                {d.label}
              </text>
            ) : null,
          )}
        </g>
      </svg>

      {/* Table view — identity and values available without sight or colour */}
      <figcaption className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead><tr><th>Period</th><th>Value</th></tr></thead>
          <tbody>
            {data.map((d) => <tr key={d.label}><td>{d.label}</td><td>{format(d.value)}</td></tr>)}
          </tbody>
        </table>
      </figcaption>
    </figure>
  )
}

/* ------------------------------------------------------------------ */
/* Step chart — stepped tariff bands                                   */
/* ------------------------------------------------------------------ */

/**
 * The electricity tariff drawn as steps.
 *
 * A stepped tariff is genuinely a step function: each band costs more per
 * unit than the last. Drawing it as steps shows why a bill rises faster than
 * usage, which a table of numbers does not.
 */
export function StepChart({
  bands,
  height = 220,
  width = 720,
  format = (v: number) => `$${v.toFixed(2)}`,
  title,
}: {
  bands: { from: number; to: number | null; price: number; label: string }[]
  height?: number
  width?: number
  format?: (v: number) => string
  title: string
}) {
  if (!bands.length) return null

  const m = { top: 24, right: 14, bottom: 34, left: 52 }
  const iw = width - m.left - m.right
  const ih = height - m.top - m.bottom

  const x = scaleBand<string>().domain(bands.map((b) => b.label)).range([0, iw]).padding(0.16)
  const max = Math.max(...bands.map((b) => b.price))
  const y = scaleLinear().domain([0, max * 1.15]).range([ih, 0]).nice()
  const ticks = y.ticks(4)

  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} style={{ width: '100%', height: 'auto', overflow: 'visible' }}>
        <g transform={`translate(${m.left},${m.top})`}>
          {ticks.map((t) => (
            <g key={t} transform={`translate(0,${y(t)})`}>
              <line x1={0} x2={iw} stroke="var(--border)" strokeWidth={1} />
              <text x={-10} dy="0.32em" textAnchor="end" className="chart-tick num">{format(t)}</text>
            </g>
          ))}

          {bands.map((b, i) => {
            const bx = x(b.label) ?? 0
            const bw = x.bandwidth()
            const by = y(b.price)
            const bh = ih - by
            // Each band a step darker: magnitude is one hue, light to dark.
            const t = bands.length > 1 ? i / (bands.length - 1) : 0
            return (
              <g key={b.label} className="liz-hit">
                <rect
                  x={bx} y={by} width={bw} height={Math.max(bh, 2)}
                  rx={4}
                  fill={`color-mix(in srgb, var(--primary) ${34 + t * 66}%, var(--surface-2))`}
                />
                <text
                  x={bx + bw / 2} y={by - 8}
                  textAnchor="middle" className="chart-axis num"
                  style={{ fontWeight: 650, fill: 'var(--text)' }}
                >
                  {format(b.price)}
                </text>
                <title>{`${b.label}: ${format(b.price)} per unit`}</title>
              </g>
            )
          })}

          <line x1={0} x2={iw} y1={ih} y2={ih} stroke="var(--border-strong)" strokeWidth={1} />
          {bands.map((b) => (
            <text key={b.label} x={(x(b.label) ?? 0) + x.bandwidth() / 2} y={ih + 22} textAnchor="middle" className="chart-axis">
              {b.from}{b.to == null ? '+' : `–${b.to}`}
            </text>
          ))}
        </g>
      </svg>
      <figcaption className="sr-only">
        <table>
          <caption>{title}</caption>
          <tbody>{bands.map((b) => <tr key={b.label}><td>{b.label}</td><td>{format(b.price)}</td></tr>)}</tbody>
        </table>
      </figcaption>
    </figure>
  )
}

/* ------------------------------------------------------------------ */
/* Bar list — magnitude comparison, rendered in HTML                   */
/* ------------------------------------------------------------------ */

/**
 * Horizontal magnitude comparison.
 *
 * HTML rather than SVG: a horizontal bar chart is a ledger with bars, and
 * HTML keeps the labels at a real font size on narrow screens instead of
 * scaling them down with a viewBox.
 */
export function BarList({
  items,
  format = (v: number) => v.toFixed(1),
  title,
  highlight,
  colorBy = 'single',
}: {
  items: { label: string; value: number; href?: string }[]
  format?: (v: number) => string
  title: string
  highlight?: string
  colorBy?: 'single' | 'categorical'
}) {
  if (!items.length) return null
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1e-9)

  return (
    <figure style={{ margin: 0 }} role="group" aria-label={title}>
      <table style={{ width: '100%' }}>
        <caption className="sr-only">{title}</caption>
        <tbody>
          {items.map((it, i) => {
            const pct = (Math.abs(it.value) / max) * 100
            const on = highlight === it.label
            const color = colorBy === 'categorical' ? categoricalColor(i) : 'var(--primary)'
            return (
              <tr key={it.label}>
                <th
                  scope="row"
                  className="t-sm"
                  style={{
                    width: '36%',
                    maxWidth: 160,
                    textAlign: 'left',
                    fontWeight: on ? 700 : 500,
                    color: on ? 'var(--text)' : 'var(--text-2)',
                    padding: '7px 12px 7px 0',
                    verticalAlign: 'middle',
                  }}
                >
                  <span className="clamp-1" title={it.label}>{it.label}</span>
                </th>
                <td style={{ padding: '7px 0', verticalAlign: 'middle' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div
                      style={{
                        flex: 1,
                        height: 10,
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--surface-2)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          borderRadius: 'var(--radius-full)',
                          background: color,
                          opacity: on ? 1 : 0.9,
                        }}
                      />
                    </div>
                    <span
                      className="t-sm num"
                      style={{ minWidth: 56, textAlign: 'right', fontWeight: on ? 700 : 600, flexShrink: 0 }}
                    >
                      {format(it.value)}
                    </span>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </figure>
  )
}

/* ------------------------------------------------------------------ */
/* Donut — composition of a single total                               */
/* ------------------------------------------------------------------ */

export function Donut({
  segments,
  size = 200,
  thickness = 26,
  centreValue,
  centreLabel,
  title,
}: {
  segments: { label: string; value: number }[]
  size?: number
  thickness?: number
  centreValue?: string
  centreLabel?: string
  title: string
}) {
  const shown = segments.filter((s) => s.value > 0)
  const total = shown.reduce((a, s) => a + s.value, 0)
  if (!shown.length || total <= 0) return null

  const r = size / 2
  const pieGen = d3pie<{ label: string; value: number }>().value((d) => d.value).sort(null).padAngle(0.014)
  const arcs = pieGen(shown)
  const arcGen = d3arc<(typeof arcs)[number]>().innerRadius(r - thickness).outerRadius(r).cornerRadius(3)

  return (
    <figure style={{ margin: 0 }} role="group" aria-label={title}>
      <div style={{ position: 'relative', width: size, height: size, margin: '0 auto' }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={title}>
          <g transform={`translate(${r},${r})`}>
            {arcs.map((a, i) => (
              <path
                key={a.data.label}
                d={arcGen(a) ?? ''}
                fill={categoricalColor(i)}
                /* 2px surface ring keeps adjacent segments separable */
                stroke="var(--bg)"
                strokeWidth={2}
              >
                <title>{`${a.data.label}: ${((a.data.value / total) * 100).toFixed(1)}%`}</title>
              </path>
            ))}
          </g>
        </svg>
        {(centreValue || centreLabel) && (
          <div
            style={{
              position: 'absolute', inset: 0,
              display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              pointerEvents: 'none', textAlign: 'center',
            }}
          >
            {centreValue && <span className="t-metric num">{centreValue}</span>}
            {centreLabel && <span className="t-label" style={{ marginTop: 2 }}>{centreLabel}</span>}
          </div>
        )}
      </div>
      <figcaption className="sr-only">
        <table>
          <caption>{title}</caption>
          <tbody>
            {shown.map((s) => (
              <tr key={s.label}><td>{s.label}</td><td>{((s.value / total) * 100).toFixed(1)}%</td></tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  )
}

/** Legend paired with the donut — identity is never colour alone. */
export function Legend({
  items,
  total,
  format,
}: {
  items: { label: string; value: number }[]
  total: number
  format: (v: number) => string
}) {
  const shown = items.filter((i) => i.value > 0)
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
      {shown.map((s, i) => (
        <li
          key={s.label}
          style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0' }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 10, height: 10, borderRadius: 3,
              background: categoricalColor(i), flexShrink: 0,
            }}
          />
          <span className="t-sm" style={{ flex: 1, minWidth: 0 }}>
            <span className="clamp-1">{s.label}</span>
          </span>
          <span className="t-sm num" style={{ fontWeight: 600 }}>{format(s.value)}</span>
          <span className="t-xs num" style={{ color: 'var(--text-3)', minWidth: 38, textAlign: 'right' }}>
            {total > 0 ? `${((s.value / total) * 100).toFixed(0)}%` : '—'}
          </span>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------ */
/* Chart card wrapper                                                  */
/* ------------------------------------------------------------------ */

export function ChartCard({
  title,
  action,
  children,
  meta,
}: {
  title?: string
  action?: ReactNode
  children: ReactNode
  meta?: ReactNode
}) {
  return (
    <div
      style={{
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-md)',
        padding: 20,
        background: 'var(--bg)',
      }}
    >
      {(title || action) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
          {title && <h3 className="t-h3">{title}</h3>}
          {action}
        </div>
      )}
      {children}
      {meta && <div style={{ marginTop: 14 }}>{meta}</div>}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Delta bars — change, signed                                         */
/* ------------------------------------------------------------------ */

/**
 * Diverging bars around a zero line.
 *
 * Change has polarity, so this is the diverging case: two hues either side of
 * a neutral axis, never one ramp. Cost rising is the warm pole because in this
 * product a bigger number is worse news.
 */
export function DeltaBars({
  items,
  format,
  title,
}: {
  items: { label: string; value: number }[]
  format: (v: number) => string
  title: string
}) {
  const shown = items.filter((i) => Math.abs(i.value) > 0.005)
  if (!shown.length) return null
  const max = Math.max(...shown.map((i) => Math.abs(i.value)))

  return (
    <figure style={{ margin: 0 }} role="group" aria-label={title}>
      <table style={{ width: '100%' }}>
        <caption className="sr-only">{title}</caption>
        <tbody>
          {shown.map((it) => {
            const pct = (Math.abs(it.value) / max) * 50
            const up = it.value > 0
            return (
              <tr key={it.label}>
                <th
                  scope="row"
                  className="t-sm"
                  style={{ width: '32%', maxWidth: 150, textAlign: 'left', fontWeight: 500, color: 'var(--text-2)', padding: '8px 12px 8px 0' }}
                >
                  <span className="clamp-1" title={it.label}>{it.label}</span>
                </th>
                <td style={{ padding: '8px 0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ position: 'relative', flex: 1, height: 12 }}>
                      {/* the zero line, always visible */}
                      <span
                        aria-hidden="true"
                        style={{ position: 'absolute', left: '50%', top: -2, bottom: -2, width: 1, background: 'var(--border-strong)' }}
                      />
                      <span
                        style={{
                          position: 'absolute',
                          top: 0,
                          height: 12,
                          left: up ? '50%' : `${50 - pct}%`,
                          width: `${pct}%`,
                          background: up ? 'var(--up)' : 'var(--down)',
                          borderRadius: up ? '0 4px 4px 0' : '4px 0 0 4px',
                        }}
                      />
                    </div>
                    <span
                      className="t-sm num"
                      style={{ minWidth: 68, textAlign: 'right', fontWeight: 650, flexShrink: 0, color: up ? 'var(--up)' : 'var(--down)' }}
                    >
                      {up ? '+' : ''}{format(it.value)}
                    </span>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </figure>
  )
}
