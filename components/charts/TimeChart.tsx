'use client'

/**
 * Lines over time, with a crosshair that reads every series at once.
 *
 * Drawn at the pixel width of its container, not scaled from a fixed
 * viewBox: a chart laid out at 800 units and shrunk onto a 360-pixel
 * phone renders its axis labels at five pixels, which is the same as
 * not rendering them. The first paint uses a sensible default so the
 * server-rendered page has a chart in it; the real width arrives on
 * mount.
 *
 * Hover, touch and the arrow keys all do the same thing: snap to the
 * nearest date that has any reading and list every series' value on
 * that date. A series with no reading that day is left out of the list
 * rather than shown with its nearest neighbour's figure — a rate from
 * last Tuesday is not today's rate.
 *
 * Sparse series — a few readings months apart — get a marker at each
 * reading and a dashed line between them, because the solid line of a
 * daily series says "we saw every day of this" and for those we did
 * not. The table view beside every chart carries the same numbers
 * without sight, colour or a pointer.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { scaleLinear } from 'd3-scale'

export type TimePoint = { x: string; y: number }

export type TimeSeries = {
  id: string
  label: string
  color: string
  points: TimePoint[]
}

export type TimeBand = {
  label: string
  color: string
  points: { x: string; lo: number; hi: number }[]
}

export type ValueFormat = { prefix?: string; suffix?: string; decimals?: number; signed?: boolean }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-08" and "2026-08-14" both, as a UTC timestamp. */
function t(x: string): number {
  const [y, m, d] = x.split('-').map(Number)
  return Date.UTC(y, (m || 1) - 1, d || 1)
}

function fmtValue(v: number, f: ValueFormat): string {
  const s = Math.abs(v).toLocaleString('en-GB', {
    minimumFractionDigits: f.decimals ?? 2,
    maximumFractionDigits: f.decimals ?? 2,
  })
  const sign = v < 0 ? '−' : f.signed && v > 0 ? '+' : ''
  return `${sign}${f.prefix ?? ''}${s}${f.suffix ?? ''}`
}

function fmtDate(x: string, long = false): string {
  const [y, m, d] = x.split('-').map(Number)
  if (!d) return long ? `${MON[m - 1]} ${y}` : `${MON[m - 1]} ${String(y).slice(2)}`
  return long ? `${d} ${MON[m - 1]} ${y}` : `${d} ${MON[m - 1]}`
}

export function TimeChart({
  series,
  band,
  format,
  title,
  zero = false,
  gapDays = 12,
  height = 280,
}: {
  series: TimeSeries[]
  band?: TimeBand
  format: ValueFormat
  title: string
  /** Start the value axis at zero — right for rates of change, wrong for a price level. */
  zero?: boolean
  /** Readings further apart than this are joined with a dashed line. */
  gapDays?: number
  height?: number
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(720)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const live = series.filter((s) => s.points.length > 0)
  const narrow = width < 520
  const showEnds = live.length >= 2 && live.length <= 4 && !narrow
  /* Room on the right for the longest end label, measured roughly from
     its length rather than fixed: "Food and everything else" needs
     half as much again as "Cash". */
  const longest = showEnds ? Math.max(...live.map((s) => s.label.length)) : 0
  const m = { top: 14, right: showEnds ? Math.min(190, 16 + longest * 6.6) : 14, bottom: 30, left: narrow ? 44 : 54 }
  const iw = width - m.left - m.right
  const ih = height - m.top - m.bottom

  const all = new Set<string>()
  for (const s of live) for (const p of s.points) all.add(p.x)
  for (const p of band?.points ?? []) all.add(p.x)
  const xs = [...all].sort()

  const values = [
    ...live.flatMap((s) => s.points.map((p) => p.y)),
    ...(band?.points.flatMap((p) => [p.lo, p.hi]) ?? []),
  ]
  if (xs.length < 2 || !values.length) return null

  let lo = Math.min(...values)
  let hi = Math.max(...values)
  if (zero) { lo = Math.min(0, lo); hi = Math.max(0, hi) }
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.08
  const y = scaleLinear().domain([zero && lo >= 0 ? 0 : lo - pad, hi + pad]).range([ih, 0]).nice()
  const x = scaleLinear().domain([t(xs[0]), t(xs[xs.length - 1])]).range([0, iw])

  const X = (s: string) => x(t(s))
  const DAY = 86_400_000

  /** Solid runs and the dashed joins between them. */
  const paths = (pts: TimePoint[]) => {
    const solid: string[] = []
    const dashed: string[] = []
    let run = ''
    pts.forEach((p, i) => {
      const cmd = `${X(p.x).toFixed(1)},${y(p.y).toFixed(1)}`
      if (i === 0) { run = `M${cmd}`; return }
      const prev = pts[i - 1]
      if ((t(p.x) - t(prev.x)) / DAY > gapDays) {
        solid.push(run)
        dashed.push(`M${X(prev.x).toFixed(1)},${y(prev.y).toFixed(1)}L${cmd}`)
        run = `M${cmd}`
      } else run += `L${cmd}`
    })
    solid.push(run)
    return { solid: solid.filter((d) => d.includes('L')).join(''), dashed: dashed.join('') }
  }

  const bandPath = band && band.points.length > 1
    ? `M${band.points.map((p) => `${X(p.x).toFixed(1)},${y(p.hi).toFixed(1)}`).join('L')}` +
      `L${[...band.points].reverse().map((p) => `${X(p.x).toFixed(1)},${y(p.lo).toFixed(1)}`).join('L')}Z`
    : null

  /* X ticks: about one per 110px, on month boundaries when the span is
     long enough for months to be the unit a reader thinks in. */
  const span = (t(xs[xs.length - 1]) - t(xs[0])) / DAY
  const nTicks = Math.max(2, Math.floor(iw / 110))
  const ticks: string[] = []
  if (span > 75) {
    const [y0, m0] = xs[0].split('-').map(Number)
    const months = Math.round(span / 30.4)
    const step = Math.max(1, Math.ceil(months / nTicks))
    for (let k = 0; k <= months + 1; k += step) {
      const yy = y0 + Math.floor((m0 - 1 + k) / 12)
      const mm = ((m0 - 1 + k) % 12) + 1
      const tick = `${yy}-${String(mm).padStart(2, '0')}`
      if (t(tick) >= t(xs[0]) && t(tick) <= t(xs[xs.length - 1])) ticks.push(tick)
    }
  } else {
    const step = Math.max(1, Math.floor(xs.length / nTicks))
    for (let k = 0; k < xs.length; k += step) ticks.push(xs[k])
  }
  const yTicks = y.ticks(narrow ? 4 : 5)
  const yStep = yTicks.length > 1 ? Math.abs(yTicks[1] - yTicks[0]) : 1
  const yDecimals = yStep >= 1 ? 0 : yStep >= 0.1 ? 1 : 2

  /* End labels, nudged apart so two lines ending at the same level do
     not print their names on top of each other. */
  const ends = showEnds
    ? live
        .map((s) => ({ s, p: s.points[s.points.length - 1] }))
        .map(({ s, p }) => ({ s, yy: y(p.y), xx: X(p.x) }))
        .sort((a, b) => a.yy - b.yy)
    : []
  for (let i = 1; i < ends.length; i++) if (ends[i].yy - ends[i - 1].yy < 15) ends[i].yy = ends[i - 1].yy + 15

  const at = active != null ? xs[active] : null

  function nearest(px: number) {
    const target = x.invert(px)
    let best = 0
    let dist = Infinity
    xs.forEach((d, i) => {
      const dd = Math.abs(t(d) - target)
      if (dd < dist) { dist = dd; best = i }
    })
    return best
  }

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setActive(nearest(e.clientX - r.left))
  }
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); setActive((a) => Math.min(xs.length - 1, (a ?? xs.length - 2) + 1)) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setActive((a) => Math.max(0, (a ?? xs.length) - 1)) }
    else if (e.key === 'Escape') setActive(null)
  }

  const readout = at
    ? [
        ...live
          .map((s) => ({ s, p: s.points.find((p) => p.x === at) }))
          .filter((r): r is { s: TimeSeries; p: TimePoint } => r.p != null)
          .map((r) => ({ key: r.s.id, color: r.s.color, label: r.s.label, value: fmtValue(r.p.y, format) })),
        ...(band
          ? band.points.filter((p) => p.x === at).map((p) => ({
              key: 'band', color: band.color, label: band.label,
              value: `${fmtValue(p.lo, format)} – ${fmtValue(p.hi, { ...format, prefix: '' })}`,
            }))
          : []),
      ]
    : []

  const tipLeft = at ? Math.min(Math.max(m.left + X(at) + 12, 0), width - 200) : 0
  const flip = at ? m.left + X(at) > width - 210 : false

  return (
    <div className="liz-tc" ref={wrap}>
      {live.length >= 2 && (
        <ul className="liz-tc__legend" aria-hidden>
          {live.map((s) => (
            <li key={s.id}>
              <span className="liz-tc__key" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
          {band && (
            <li>
              <span className="liz-tc__key liz-tc__key--band" style={{ background: band.color }} />
              {band.label}
            </li>
          )}
        </ul>
      )}

      <div className="liz-tc__plot">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={title}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
          className="liz-tc__svg"
        >
          <g transform={`translate(${m.left},${m.top})`}>
            {yTicks.map((v) => (
              <g key={v} transform={`translate(0,${y(v)})`}>
                <line x1={0} x2={iw} className={v === 0 && zero ? 'liz-tc__zero' : 'liz-tc__grid'} />
                <text x={-8} dy="0.32em" textAnchor="end" className="liz-tc__tick">
                  {fmtValue(v, { ...format, decimals: yDecimals, signed: false })}
                </text>
              </g>
            ))}

            {ticks.map((d) => (
              <text key={d} x={X(d)} y={ih + 20} textAnchor="middle" className="liz-tc__tick">
                {fmtDate(d)}
              </text>
            ))}

            {bandPath && <path d={bandPath} fill={band!.color} opacity={0.14} />}

            {live.map((s) => {
              const { solid, dashed } = paths(s.points)
              const sparse = s.points.length < 40
              return (
                <g key={s.id}>
                  {dashed && <path d={dashed} fill="none" stroke={s.color} strokeWidth={1.5} strokeDasharray="3 4" opacity={0.7} />}
                  {solid && <path d={solid} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
                  {sparse && s.points.map((p) => (
                    <circle key={p.x} cx={X(p.x)} cy={y(p.y)} r={4} fill={s.color} stroke="var(--bg)" strokeWidth={2} />
                  ))}
                </g>
              )
            })}

            {ends.map(({ s, yy }) => (
              <text key={s.id} x={iw + 8} y={yy} dy="0.32em" className="liz-tc__end">
                {s.label}
              </text>
            ))}

            {at && (
              <g pointerEvents="none">
                <line x1={X(at)} x2={X(at)} y1={0} y2={ih} className="liz-tc__cross" />
                {live.map((s) => {
                  const p = s.points.find((q) => q.x === at)
                  return p ? <circle key={s.id} cx={X(at)} cy={y(p.y)} r={5} fill={s.color} stroke="var(--bg)" strokeWidth={2} /> : null
                })}
              </g>
            )}

            <rect
              width={iw}
              height={ih}
              fill="transparent"
              style={{ cursor: 'crosshair', touchAction: 'pan-y' }}
              onPointerMove={onMove}
              onPointerDown={onMove}
              onPointerLeave={() => setActive(null)}
            />
          </g>
        </svg>

        {at && readout.length > 0 && (
          <div
            className="liz-tc__tip"
            role="status"
            style={{ top: m.top + 6, left: flip ? undefined : tipLeft, right: flip ? width - (m.left + X(at)) + 12 : undefined }}
          >
            <p className="liz-tc__tipdate">{fmtDate(at, true)}</p>
            {readout.map((r) => (
              <p key={r.key} className="liz-tc__tiprow">
                <span className="liz-tc__tipkey" style={{ background: r.color }} />
                <span className="liz-tc__tipval num">{r.value}</span>
                <span className="liz-tc__tiplabel">{r.label}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Change per period as columns either side of zero.
 *
 * Month-on-month inflation is a rate of change, so it is a bar from
 * zero rather than a line: a line between two months implies a value
 * for the days between, and there is none. Negative months hang below
 * the axis, which is how a reader sees at a glance that prices fell.
 */
export function ColumnChart({
  points,
  color,
  negativeColor,
  format,
  title,
  height = 220,
}: {
  points: TimePoint[]
  color: string
  negativeColor: string
  format: ValueFormat
  title: string
  height?: number
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(720)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  if (points.length < 2) return null
  const narrow = width < 520
  const m = { top: 20, right: 8, bottom: 30, left: narrow ? 40 : 48 }
  const iw = width - m.left - m.right
  const ih = height - m.top - m.bottom

  const vals = points.map((p) => p.y)
  const y = scaleLinear().domain([Math.min(0, ...vals), Math.max(0, ...vals)]).range([ih, 0]).nice()
  /* Ticks at 0.2-point steps printed to whole numbers read "1% 1% 1%";
     the decimals follow the step instead. */
  const yTicks = y.ticks(4)
  const stepSize = yTicks.length > 1 ? Math.abs(yTicks[1] - yTicks[0]) : 1
  const tickDecimals = stepSize >= 1 ? 0 : stepSize >= 0.1 ? 1 : 2
  const slot = iw / points.length
  const bw = Math.max(4, Math.min(34, slot - 4))
  const every = Math.max(1, Math.ceil(points.length / Math.floor(iw / 56)))

  return (
    <div className="liz-tc" ref={wrap}>
      <div className="liz-tc__plot">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={title}
          tabIndex={0}
          className="liz-tc__svg"
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') setActive((a) => Math.min(points.length - 1, (a ?? -1) + 1))
            if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? points.length) - 1))
          }}
        >
          <g transform={`translate(${m.left},${m.top})`}>
            {yTicks.map((v) => (
              <g key={v} transform={`translate(0,${y(v)})`}>
                <line x1={0} x2={iw} className={v === 0 ? 'liz-tc__zero' : 'liz-tc__grid'} />
                <text x={-8} dy="0.32em" textAnchor="end" className="liz-tc__tick">
                  {fmtValue(v, { ...format, decimals: tickDecimals, signed: false })}
                </text>
              </g>
            ))}

            {points.map((p, i) => {
              const cx = i * slot + slot / 2
              const y0 = y(0)
              const y1 = y(p.y)
              const top = Math.min(y0, y1)
              const h = Math.max(1.5, Math.abs(y1 - y0))
              const on = active === i
              return (
                <g
                  key={p.x}
                  onPointerEnter={() => setActive(i)}
                  onPointerDown={() => setActive(i)}
                  onPointerLeave={() => setActive(null)}
                >
                  {/* The hit target is the whole column, not the bar —
                      a month with 0.1% is a sliver nobody can land on. */}
                  <rect x={i * slot} y={0} width={slot} height={ih} fill="transparent" />
                  <rect
                    x={cx - bw / 2}
                    y={top}
                    width={bw}
                    height={h}
                    rx={Math.min(4, bw / 2)}
                    fill={p.y < 0 ? negativeColor : color}
                    opacity={active == null || on ? 1 : 0.55}
                  />
                  {i % every === 0 && (
                    <text x={cx} y={ih + 20} textAnchor="middle" className="liz-tc__tick">
                      {fmtDate(p.x)}
                    </text>
                  )}
                  {on && (
                    <text x={cx} y={p.y < 0 ? top + h + 14 : top - 6} textAnchor="middle" className="liz-tc__barval num">
                      {fmtValue(p.y, format)}
                    </text>
                  )}
                </g>
              )
            })}
          </g>
        </svg>
      </div>
    </div>
  )
}
