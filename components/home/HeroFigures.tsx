import Link from '@/components/ui/Link'
import { Icon } from '@/components/ui'
import { latestWith, monthShort, type Statistics } from '@/lib/stats'
import { changePct } from './Trend'

/**
 * The day's key figures, in the banner: the exchange rate, the pump and
 * inflation, where the photograph used to be empty sky.
 *
 * Three pairs, one column each: ZiG and rand to the dollar, diesel and
 * petrol by the litre, and ZIMSTAT's inflation in US dollars and in ZiG.
 * A change is signed and coloured as in the market table, green up and
 * red down, and only drawn where there is an earlier reading.
 */
export type HeroFigure = {
  id: string
  label: string
  value: string
  /** Percent change on the previous reading, where there is one. */
  change?: number | null
  /** Said instead of a change: the period a statistic is for. */
  sub?: string
}

type Today = {
  quotes: { code: string; label: string; value: number; previous: { value: number } | null }[]
  fuel: { id: string; name: string; price: number; previous: { value: number } | null }[]
}

export function heroFigures(today: Today | null, stats: Statistics | null): HeroFigure[] {
  const out: HeroFigure[] = []
  const quote = (code: string, label: string) => {
    const q = today?.quotes.find((x) => x.code === code)
    if (q) out.push({ id: code, label, value: q.value.toFixed(2), change: changePct(q.value, q.previous) })
  }
  const fuel = (id: string, label: string) => {
    const f = today?.fuel.find((x) => x.id === id)
    if (f) out.push({ id, label, value: `US$${f.price.toFixed(2)}`, change: changePct(f.price, f.previous) })
  }
  const inflation = (series: 'cpi_usd' | 'cpi_zwg', label: string) => {
    const p = stats ? latestWith(stats.cpi[series], 'yoy') : null
    if (p?.yoy != null) out.push({ id: series, label, value: `${p.yoy.toFixed(1)}%`, sub: `Year to ${monthShort(p.period)}` })
  }

  quote('ZWG', 'ZiG per US$')
  quote('ZAR', 'Rand per US$')
  fuel('diesel', 'Diesel, litre')
  fuel('petrol', 'Petrol, litre')
  inflation('cpi_usd', 'Inflation, US$')
  inflation('cpi_zwg', 'Inflation, ZiG')
  return out
}

function ChangeLine({ pct }: { pct: number | null | undefined }) {
  if (pct == null) return <span className="liz-hfig__sub">—</span>
  if (Math.abs(pct) < 0.05) return <span className="liz-hfig__sub num">0.0%</span>
  const up = pct > 0
  return (
    <span className="liz-hfig__change num" data-dir={up ? 'up' : 'down'}>
      {up ? '+' : '−'}
      {Math.abs(pct).toFixed(1)}%
    </span>
  )
}

export function HeroFigures({ figures }: { figures: HeroFigure[] }) {
  if (!figures.length) return null
  return (
    <section className="liz-hfigs" aria-label="Key figures today">
      <dl className="liz-hfigs__grid">
        {figures.map((f) => (
          <div key={f.id} className="liz-hfig">
            <dt className="liz-hfig__label">{f.label}</dt>
            <dd className="liz-hfig__value num">{f.value}</dd>
            <dd className="liz-hfig__foot">
              {f.sub ? <span className="liz-hfig__sub">{f.sub}</span> : <ChangeLine pct={f.change} />}
            </dd>
          </div>
        ))}
      </dl>
      <Link href="/data" className="liz-hfigs__more">
        Markets and statistics
        <Icon name="arrow_forward" size={15} />
      </Link>
    </section>
  )
}
