/**
 * ZIMSTAT's figures, read for a person rather than an economist.
 *
 * ZIMSTAT publishes three consumer price indices, month-on-month and
 * year-on-year inflation for each, provincial rates in two currencies
 * and two poverty lines. All of it is correct and very little of it is
 * readable: "the weighted year-on-year inflation rate was 3.2 percent"
 * does not tell anyone what their shopping costs.
 *
 * So this module does two things and only two things. It reads the
 * series back out of the database exactly as published, and it does
 * plain arithmetic on them — a hundred dollars a year ago is a hundred
 * and three today; one person's poverty line times five is a household
 * of five's; a ZiG figure at the Reserve Bank's rate on the day is a
 * dollar figure. Every derived number says which published number it
 * came from, and nothing is estimated, smoothed or filled in.
 */
import { unstable_cache } from 'next/cache'
import { and, eq } from 'drizzle-orm'
import { db, schema } from './db'

export type CpiSeries = 'cpi_zwg' | 'cpi_usd' | 'cpi_weighted'

export const CPI_LABEL: Record<CpiSeries, string> = {
  cpi_zwg: 'Prices in ZiG',
  cpi_usd: 'Prices in US dollars',
  cpi_weighted: 'Both, weighted',
}

export type CpiPoint = {
  period: string
  index?: number
  mom?: number
  yoy?: number
  foodMom?: number
}

export type PovertyPoint = { period: string; fpl: number; tcpl: number }

export type ProvinceRow = { id: string; name: string; zwgYoy: number | null; usdYoy: number | null; zwgMom: number | null; usdMom: number | null }

const PROVINCES: Record<string, string> = {
  bulawayo: 'Bulawayo',
  harare: 'Harare',
  manicaland: 'Manicaland',
  'mash-central': 'Mashonaland Central',
  'mash-east': 'Mashonaland East',
  'mash-west': 'Mashonaland West',
  masvingo: 'Masvingo',
  'mat-north': 'Matabeleland North',
  'mat-south': 'Matabeleland South',
  midlands: 'Midlands',
}

const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-08" → "August 2026". */
export const monthName = (p: string) => `${MONTH[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`
/** "2026-08" → "Aug 26". */
export const monthShort = (p: string) => `${MON[Number(p.slice(5, 7)) - 1]} ${p.slice(2, 4)}`

export type Statistics = {
  cpi: Record<CpiSeries, CpiPoint[]>
  poverty: PovertyPoint[]
  provinces: { period: string; rows: ProvinceRow[] } | null
  /** The Reserve Bank's middle rate on the last day held in each month. */
  rateByMonth: Record<string, { rate: number; date: string }>
}

async function load(): Promise<Statistics> {
  const rows = await db
    .select({
      series: schema.officialStatistics.series,
      geo: schema.officialStatistics.geographyId,
      period: schema.officialStatistics.period,
      measure: schema.officialStatistics.measure,
      value: schema.officialStatistics.value,
    })
    .from(schema.officialStatistics)
    .where(eq(schema.officialStatistics.sourceId, 'zimstat'))
    .all()

  const cpi: Statistics['cpi'] = { cpi_zwg: [], cpi_usd: [], cpi_weighted: [] }
  const byKey = new Map<string, CpiPoint>()
  const poverty = new Map<string, Partial<PovertyPoint>>()
  const prov = new Map<string, Map<string, ProvinceRow>>()

  for (const r of rows) {
    if (r.geo === 'zw' && (r.series === 'cpi_zwg' || r.series === 'cpi_usd' || r.series === 'cpi_weighted')) {
      const key = `${r.series}|${r.period}`
      const pt = byKey.get(key) ?? { period: r.period }
      if (r.measure === 'index') pt.index = r.value
      else if (r.measure === 'mom_pct') pt.mom = r.value
      else if (r.measure === 'yoy_pct') pt.yoy = r.value
      else if (r.measure === 'food_mom_pct') pt.foodMom = r.value
      if (!byKey.has(key)) {
        byKey.set(key, pt)
        cpi[r.series].push(pt)
      }
    } else if (r.geo === 'zw' && (r.series === 'poverty_fpl' || r.series === 'poverty_tcpl')) {
      const p = poverty.get(r.period) ?? { period: r.period }
      if (r.series === 'poverty_fpl') p.fpl = r.value
      else p.tcpl = r.value
      poverty.set(r.period, p)
    } else if (r.series === 'cpi_zwg_provincial' || r.series === 'cpi_usd_provincial') {
      const month = prov.get(r.period) ?? new Map<string, ProvinceRow>()
      const id = r.geo ?? ''
      const row = month.get(id) ?? { id, name: PROVINCES[id] ?? id, zwgYoy: null, usdYoy: null, zwgMom: null, usdMom: null }
      const zwg = r.series === 'cpi_zwg_provincial'
      if (r.measure === 'yoy_pct') row[zwg ? 'zwgYoy' : 'usdYoy'] = r.value
      if (r.measure === 'mom_pct') row[zwg ? 'zwgMom' : 'usdMom'] = r.value
      month.set(id, row)
      prov.set(r.period, month)
    }
  }

  for (const s of Object.keys(cpi) as CpiSeries[]) cpi[s].sort((a, b) => (a.period < b.period ? -1 : 1))

  const latestProv = [...prov.keys()].sort().pop()

  /* The official rate at each month's end, for turning a ZiG poverty
     line into dollars. Only months we hold a rate for; a month without
     one gets no dollar figure rather than a borrowed one. */
  const rates = await db
    .select({ rate: schema.exchangeRates.rate, at: schema.exchangeRates.observedAt, source: schema.exchangeRates.sourceId })
    .from(schema.exchangeRates)
    .where(and(
      eq(schema.exchangeRates.base, 'USD'),
      eq(schema.exchangeRates.quote, 'ZWG'),
      eq(schema.exchangeRates.basis, 'official'),
    ))
    .all()
  const rateByMonth: Statistics['rateByMonth'] = {}
  for (const r of rates.sort((a, b) => (a.at < b.at ? -1 : 1))) {
    const m = r.at.slice(0, 7)
    const d = r.at.slice(0, 10)
    const have = rateByMonth[m]
    if (!have || d > have.date || (d === have.date && r.source === 'inasi')) rateByMonth[m] = { rate: r.rate, date: d }
  }

  return {
    cpi,
    poverty: [...poverty.values()]
      .filter((p): p is PovertyPoint => p.fpl != null && p.tcpl != null)
      .sort((a, b) => (a.period < b.period ? -1 : 1)),
    provinces: latestProv
      ? { period: latestProv, rows: [...prov.get(latestProv)!.values()] }
      : null,
    rateByMonth,
  }
}

export const statistics = unstable_cache(load, ['v1', 'stats'], { revalidate: 3600, tags: ['home'] })

/* ------------------------------------------------------------------ */
/* Plain arithmetic on published figures                               */
/* ------------------------------------------------------------------ */

/** The latest point in a series that carries the given measure. */
export function latestWith<K extends keyof CpiPoint>(series: CpiPoint[], k: K): CpiPoint | null {
  for (let i = series.length - 1; i >= 0; i--) if (series[i][k] != null) return series[i]
  return null
}

/** The highest value a series reached for a measure, and when. */
export function peakOf<K extends 'yoy' | 'mom'>(series: CpiPoint[], k: K): CpiPoint | null {
  let best: CpiPoint | null = null
  for (const p of series) if (p[k] != null && (!best || (p[k] as number) > (best[k] as number))) best = p
  return best
}

/**
 * What a sum of money a year ago costs now, at the published annual
 * rate. 100 at 3.1% is 103.10 — nothing more than that.
 */
export const aYearOn = (amount: number, yoyPct: number) => amount * (1 + yoyPct / 100)

/** Months of a period string, back from a given one. */
export function monthsBack(period: string, n: number): string {
  let y = Number(period.slice(0, 4))
  let m = Number(period.slice(5, 7)) - n
  while (m < 1) { m += 12; y-- }
  return `${y}-${String(m).padStart(2, '0')}`
}

/* ------------------------------------------------------------------ */
/* The front page's figures                                            */
/* ------------------------------------------------------------------ */

/** A series as a small path in a 120×36 box, for a slide's trend line. */
function sparkPath(values: number[]): string | undefined {
  if (values.length < 3) return undefined
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const span = hi - lo || 1
  const step = 116 / (values.length - 1)
  return values
    .map((v, i) => `${i ? 'L' : 'M'}${(2 + i * step).toFixed(1)},${(33 - ((v - lo) / span) * 30).toFixed(1)}`)
    .join('')
}

export type HomeSlide = {
  id: string
  eyebrow: string
  figure: string
  title: string
  sub: string
  spark?: string
}

/**
 * Five sentences, each built on one published figure.
 *
 * A slide is left out when the figure behind it is not held, rather
 * than shown with a stand-in: the carousel is shorter on a thin month,
 * never wrong.
 */
export async function homeStatSlides(): Promise<HomeSlide[]> {
  const s = await statistics()
  const out: HomeSlide[] = []
  const usd = (v: number) => `US$${v.toFixed(2)}`
  const zig = (v: number) => `ZiG ${v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const u = latestWith(s.cpi.cpi_usd, 'yoy')
  if (u) {
    out.push({
      id: 'usd',
      eyebrow: `ZIMSTAT · ${monthName(u.period)}`,
      figure: `${u.yoy!.toFixed(1)}%`,
      title: 'Prices in US dollars, up on a year before',
      sub: `US$100 of shopping in ${monthName(monthsBack(u.period, 12))} costs ${usd(aYearOn(100, u.yoy!))} now.`,
      spark: sparkPath(s.cpi.cpi_usd.filter((p) => p.yoy != null).slice(-18).map((p) => p.yoy!)),
    })
  }

  const z = latestWith(s.cpi.cpi_zwg, 'yoy')
  const zp = peakOf(s.cpi.cpi_zwg, 'yoy')
  if (z) {
    out.push({
      id: 'zwg',
      eyebrow: `ZIMSTAT · ${monthName(z.period)}`,
      figure: `${z.yoy!.toFixed(1)}%`,
      title: 'Prices in ZiG, up on a year before',
      sub: zp && zp.period !== z.period
        ? `Down from ${zp.yoy!.toFixed(1)}% in the year to ${monthName(zp.period)}.`
        : `ZiG 1,000 of shopping a year ago costs ZiG ${Math.round(aYearOn(1000, z.yoy!)).toLocaleString('en-GB')} now.`,
      spark: sparkPath(s.cpi.cpi_zwg.filter((p) => p.yoy != null).slice(-18).map((p) => p.yoy!)),
    })
  }

  const pov = s.poverty[s.poverty.length - 1]
  if (pov) {
    const r = s.rateByMonth[pov.period]
    out.push({
      id: 'tcpl',
      eyebrow: `ZIMSTAT · ${monthName(pov.period)}`,
      figure: zig(pov.tcpl),
      title: 'What one person needs a month not to be counted poor',
      sub: `${r ? `About ${usd(pov.tcpl / r.rate)}. ` : ''}Food alone: ${zig(pov.fpl)}.`,
      spark: sparkPath(s.poverty.slice(-18).map((p) => p.tcpl)),
    })
    out.push({
      id: 'five',
      eyebrow: `ZIMSTAT · ${monthName(pov.period)}`,
      figure: zig(pov.tcpl * 5),
      title: 'The same line for a household of five',
      sub: r ? `About ${usd((pov.tcpl * 5) / r.rate)} a month, at the Reserve Bank’s rate.` : 'Five times the line for one person.',
    })
  }

  if (s.provinces) {
    const rows = s.provinces.rows.filter((p) => p.zwgYoy != null)
    if (rows.length >= 2) {
      const top = rows.reduce((a, b) => ((b.zwgYoy as number) > (a.zwgYoy as number) ? b : a))
      const low = rows.reduce((a, b) => ((b.zwgYoy as number) < (a.zwgYoy as number) ? b : a))
      out.push({
        id: 'province',
        eyebrow: `ZIMSTAT · ${monthName(s.provinces.period)}`,
        figure: `${top.zwgYoy!.toFixed(1)}%`,
        title: `Prices rose fastest in ${top.name}`,
        sub: `Over the year, in ZiG. Slowest: ${low.name}, ${low.zwgYoy!.toFixed(1)}%.`,
      })
    }
  }

  return out
}
