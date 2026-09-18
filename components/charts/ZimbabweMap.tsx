/**
 * Zimbabwe province choropleth.
 *
 * A schematic cartogram rather than a geographic projection: each province
 * is a labelled cell in an arrangement that preserves adjacency and rough
 * relative position. We use this deliberately instead of tracing boundaries
 * we have not verified — an honest diagram beats an inaccurate map, and it
 * stays readable at phone width where a real outline would not.
 */
const PROVINCE_CELLS: { id: string; name: string; short: string; x: number; y: number; w: number; h: number }[] = [
  { id: 'mat-north',    name: 'Matabeleland North', short: 'Mat North',    x: 0,  y: 1, w: 2, h: 2 },
  { id: 'mash-west',    name: 'Mashonaland West',   short: 'Mash West',    x: 2,  y: 0, w: 2, h: 2 },
  { id: 'mash-central', name: 'Mashonaland Central',short: 'Mash Central', x: 4,  y: 0, w: 2, h: 1 },
  { id: 'harare',       name: 'Harare',             short: 'Harare',       x: 4,  y: 1, w: 1, h: 1 },
  { id: 'mash-east',    name: 'Mashonaland East',   short: 'Mash East',    x: 5,  y: 1, w: 1, h: 2 },
  { id: 'midlands',     name: 'Midlands',           short: 'Midlands',     x: 2,  y: 2, w: 2, h: 2 },
  { id: 'manicaland',   name: 'Manicaland',         short: 'Manicaland',   x: 6,  y: 1, w: 1, h: 3 },
  { id: 'bulawayo',     name: 'Bulawayo',           short: 'Bulawayo',     x: 1,  y: 3, w: 1, h: 1 },
  { id: 'mat-south',    name: 'Matabeleland South', short: 'Mat South',    x: 0,  y: 3, w: 1, h: 2 },
  { id: 'masvingo',     name: 'Masvingo',           short: 'Masvingo',     x: 4,  y: 3, w: 2, h: 2 },
]

export function ZimbabweMap({
  values,
  unit = '',
  format = (v: number) => v.toFixed(1),
}: {
  values: Record<string, number>
  unit?: string
  format?: (v: number) => string
}) {
  const present = Object.values(values).filter((v) => Number.isFinite(v))
  const min = present.length ? Math.min(...present) : 0
  const max = present.length ? Math.max(...present) : 1
  const span = max - min || 1

  const cell = 78
  const gap = 4
  const cols = 7
  const rows = 5
  const width = cols * cell + gap
  const height = rows * cell + gap

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img"
           aria-label={`Map of Zimbabwe provinces shaded by value, from ${format(min)}${unit} to ${format(max)}${unit}`}>
        <title>Zimbabwe provinces</title>
        {PROVINCE_CELLS.map((p) => {
          const v = values[p.id]
          const has = Number.isFinite(v)
          // Intensity mapped onto the accent, floor kept high enough that
          // the lowest value is still visibly a filled region.
          const t = has ? (v - min) / span : 0
          const fill = has ? `color-mix(in srgb, var(--accent) ${18 + t * 72}%, var(--ground))` : 'var(--rule)'
          const dark = has && t > 0.55
          return (
            <g key={p.id}>
              <rect
                x={p.x * cell + gap} y={p.y * cell + gap}
                width={p.w * cell - gap} height={p.h * cell - gap}
                fill={fill} stroke="var(--ground)" strokeWidth={2} rx={2}
              >
                <title>{`${p.name}: ${has ? format(v) + unit : 'no data'}`}</title>
              </rect>
              <text
                x={p.x * cell + gap + (p.w * cell - gap) / 2}
                y={p.y * cell + gap + (p.h * cell - gap) / 2 - 7}
                textAnchor="middle" fontWeight={600} className="map-name"
                fill={dark ? 'var(--ground)' : 'var(--ink)'}
              >
                {p.short}
              </text>
              <text
                x={p.x * cell + gap + (p.w * cell - gap) / 2}
                y={p.y * cell + gap + (p.h * cell - gap) / 2 + 14}
                textAnchor="middle" className="num map-value" fontWeight={700}
                fill={dark ? 'var(--ground)' : 'var(--ink)'}
              >
                {has ? `${format(v)}${unit}` : '—'}
              </text>
            </g>
          )
        })}
      </svg>
      <figcaption className="mt-2 text-[11px]" style={{ color: 'var(--ink-mute)' }}>
        Schematic arrangement of Zimbabwe&rsquo;s ten provinces — positioned to preserve adjacency,
        not drawn to scale or to true boundaries.
      </figcaption>
    </figure>
  )
}
