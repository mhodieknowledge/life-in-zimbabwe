/**
 * Zimbabwe province cartogram.
 *
 * A schematic arrangement rather than a geographic projection: province
 * boundaries were not available from a source we could verify, and a
 * labelled diagram is honest about being a diagram in a way an inaccurate
 * outline would not be. It also stays readable at phone width.
 */
const CELLS: { id: string; short: string; x: number; y: number; w: number; h: number }[] = [
  { id: 'mat-north',    short: 'Mat North',    x: 0, y: 1, w: 2, h: 2 },
  { id: 'mash-west',    short: 'Mash West',    x: 2, y: 0, w: 2, h: 2 },
  { id: 'mash-central', short: 'Mash Central', x: 4, y: 0, w: 2, h: 1 },
  { id: 'harare',       short: 'Harare',       x: 4, y: 1, w: 1, h: 1 },
  { id: 'mash-east',    short: 'Mash East',    x: 5, y: 1, w: 1, h: 2 },
  { id: 'midlands',     short: 'Midlands',     x: 2, y: 2, w: 2, h: 2 },
  { id: 'manicaland',   short: 'Manicaland',   x: 6, y: 1, w: 1, h: 3 },
  { id: 'bulawayo',     short: 'Bulawayo',     x: 1, y: 3, w: 1, h: 1 },
  { id: 'mat-south',    short: 'Mat South',    x: 0, y: 3, w: 1, h: 2 },
  { id: 'masvingo',     short: 'Masvingo',     x: 4, y: 3, w: 2, h: 2 },
]

export function ZimbabweMap({
  values,
  unit = '',
  format = (v: number) => v.toFixed(1),
  title = 'Zimbabwe provinces',
}: {
  values: Record<string, number>
  unit?: string
  format?: (v: number) => string
  title?: string
}) {
  const present = Object.values(values).filter((v) => Number.isFinite(v))
  const min = present.length ? Math.min(...present) : 0
  const max = present.length ? Math.max(...present) : 1
  const span = max - min || 1

  const cell = 78
  const gap = 5
  const width = 7 * cell + gap
  const height = 5 * cell + gap

  return (
    <figure style={{ margin: 0 }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${title}, shaded from ${format(min)}${unit} to ${format(max)}${unit}`}
        style={{ width: '100%', height: 'auto' }}
      >
        {CELLS.map((p) => {
          const v = values[p.id]
          const has = Number.isFinite(v)
          const t = has ? (v - min) / span : 0
          // Sequential: one hue, light to dark.
          const fill = has
            ? `color-mix(in srgb, var(--primary) ${16 + t * 74}%, var(--surface-2))`
            : 'var(--surface-2)'
          const dark = has && t > 0.52
          const cx = p.x * cell + gap + (p.w * cell - gap) / 2
          const cy = p.y * cell + gap + (p.h * cell - gap) / 2

          return (
            <g key={p.id}>
              <rect
                x={p.x * cell + gap} y={p.y * cell + gap}
                width={p.w * cell - gap} height={p.h * cell - gap}
                rx={10}
                fill={fill}
                stroke="var(--bg)" strokeWidth={2}
              >
                <title>{`${p.short}: ${has ? format(v) + unit : 'no data'}`}</title>
              </rect>
              <text
                x={cx} y={cy - 7} textAnchor="middle"
                className="chart-axis"
                style={{ fontWeight: 600, fill: dark ? 'var(--bg)' : 'var(--text-2)' }}
              >
                {p.short}
              </text>
              <text
                x={cx} y={cy + 14} textAnchor="middle"
                className="chart-tick num"
                style={{ fontWeight: 700, fill: dark ? 'var(--bg)' : 'var(--text)' }}
              >
                {has ? `${format(v)}${unit}` : '—'}
              </text>
            </g>
          )
        })}
      </svg>
    </figure>
  )
}
