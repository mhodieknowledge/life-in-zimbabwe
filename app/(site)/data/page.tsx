import type { Metadata } from 'next'
import {
  statistics, latestWith, peakOf, aYearOn, monthsBack, monthName, monthShort,
  CPI_LABEL, type CpiSeries,
} from '@/lib/stats'
import { PageHeader, Icon } from '@/components/ui'
import { TimeChart, ColumnChart } from '@/components/charts/TimeChart'
import { MarketCard } from '@/components/home/MarketCard'
import { todaySnapshot } from '@/lib/home-data'
import { soft } from '@/lib/errors'
import { buildSafe, DataPending } from '@/lib/build-safe'

/* Collections refresh pages on demand; this timer is only the fallback. */
export const revalidate = 21600

export const metadata: Metadata = {
  title: 'Markets and statistics',
  description: 'Exchange rates, fuel prices, inflation, the poverty lines and the provinces.',
}

/**
 * Markets and statistics, on one page.
 *
 * There were two: "market data" and "official statistics", which both
 * led with ZIMSTAT's inflation and poverty lines, so a reader met the
 * same figures twice under two names. Now the day's market (the
 * official exchange rates and the pump price) comes first, and ZIMSTAT's
 * figures follow. /statistics redirects here.
 *
 * The statistics are read for a person.
 *
 * The agency publishes the right numbers in the form an economist
 * needs: three price indices, month-on-month and year-on-year rates for
 * each, per-person poverty lines in ZiG. This page keeps every one of
 * those figures exactly as published and adds only arithmetic a reader
 * would otherwise do on the back of an envelope — what a hundred
 * dollars of last year's shopping costs now, what the poverty line is
 * for a household rather than a person, what a ZiG line is in dollars
 * at the Reserve Bank's rate on the day.
 *
 * A month ZIMSTAT has not published stays a gap in the chart.
 */

const COLOR: Record<CpiSeries, string> = {
  cpi_usd: '#1769ff',
  cpi_zwg: '#0f9488',
  cpi_weighted: '#b87d00',
}

const pct = (v: number, d = 1) => `${v.toFixed(d)}%`
const zig = (v: number) => `ZiG ${v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const usd = (v: number) => `US$${v.toFixed(2)}`

export default async function DataPage() {
  return buildSafe(renderDataPage, () => <DataPending title="Markets and statistics" />)
}

async function renderDataPage() {
  const [s, today] = await Promise.all([statistics(), soft('data:today', todaySnapshot)])

  const usdNow = latestWith(s.cpi.cpi_usd, 'yoy')
  const zwgNow = latestWith(s.cpi.cpi_zwg, 'yoy')
  const wNow = latestWith(s.cpi.cpi_weighted, 'yoy')
  const zwgPeak = peakOf(s.cpi.cpi_zwg, 'yoy')

  const headline = ([
    ['cpi_usd', usdNow],
    ['cpi_zwg', zwgNow],
    ['cpi_weighted', wNow],
  ] as const).filter(([, p]) => p != null)

  const pov = s.poverty[s.poverty.length - 1] ?? null
  const povYearAgo = pov ? s.poverty.find((p) => p.period === monthsBack(pov.period, 12)) ?? null : null
  const povRate = pov ? s.rateByMonth[pov.period] ?? null : null

  const since = '2024-05'
  const yoySeries = (['cpi_usd', 'cpi_zwg', 'cpi_weighted'] as CpiSeries[]).map((k) => ({
    id: k,
    label: CPI_LABEL[k],
    color: COLOR[k],
    points: s.cpi[k].filter((p) => p.yoy != null && p.period >= since).map((p) => ({ x: p.period, y: p.yoy as number })),
  }))

  const momOf = (k: CpiSeries) => s.cpi[k].filter((p) => p.mom != null).slice(-13).map((p) => ({ x: p.period, y: p.mom as number }))

  const provinces = s.provinces
    ? [...s.provinces.rows].sort((a, b) => (b.usdYoy ?? -99) - (a.usdYoy ?? -99))
    : []
  const provMax = Math.max(1, ...provinces.flatMap((r) => [r.usdYoy ?? 0, r.zwgYoy ?? 0]))

  const yoyTable = [...new Set(yoySeries.flatMap((x) => x.points.map((p) => p.x)))].sort().reverse()

  return (
    <div className="page liz-stats-page liz-canvas">
      <PageHeader title="Markets and statistics" />

      {today && (today.quotes.length > 0 || today.fuel.length > 0) && (
        <div className="liz-data-market">
          <MarketCard quotes={today.quotes} fuel={today.fuel} />
        </div>
      )}

      {/* The three headline rates, each as ZIMSTAT published it. */}
      {headline.length > 0 && <h2 className="liz-st-h2 liz-st-section">Inflation</h2>}
      {headline.length > 0 && (
        <section className="liz-st-head" aria-label="Inflation">
          {headline.map(([k, p]) => (
            <div key={k} className="liz-st-tile">
              <span className="liz-st-tile__label">
                <span className="liz-st-tile__key" style={{ background: COLOR[k] }} aria-hidden />
                {CPI_LABEL[k]}
              </span>
              <span className="liz-st-tile__figure num">{pct(p!.yoy!)}</span>
              <span className="liz-st-tile__sub">in the year to {monthName(p!.period)}</span>
              {p!.mom != null && (
                <span className="liz-st-tile__mom num">
                  {p!.mom > 0 ? '+' : p!.mom < 0 ? '−' : ''}
                  {pct(Math.abs(p!.mom))} on the month before
                </span>
              )}
            </div>
          ))}
        </section>
      )}

      {/* The same figures, as money. */}
      {(usdNow || zwgNow) && (
        <section className="liz-st-means">
          <h2 className="liz-st-h2">What that means</h2>
          <ul className="liz-st-means__list">
            {usdNow && (
              <li>
                <span className="liz-st-means__big num">{usd(100)} → {usd(aYearOn(100, usdNow.yoy!))}</span>
                <span>What US$100 of shopping in {monthName(monthsBack(usdNow.period, 12))} costs in {monthName(usdNow.period)}.</span>
              </li>
            )}
            {zwgNow && (
              <li>
                <span className="liz-st-means__big num">ZiG 1,000 → ZiG {Math.round(aYearOn(1000, zwgNow.yoy!)).toLocaleString('en-GB')}</span>
                <span>The same for shopping priced in ZiG.</span>
              </li>
            )}
            {zwgPeak && zwgNow && zwgPeak.period !== zwgNow.period && (
              <li>
                <span className="liz-st-means__big num">{pct(zwgPeak.yoy!)} → {pct(zwgNow.yoy!)}</span>
                <span>ZiG inflation at its highest, in the year to {monthName(zwgPeak.period)}, and now.</span>
              </li>
            )}
          </ul>
        </section>
      )}

      <section className="liz-st-card">
        <h2 className="liz-st-h2">Inflation over a year</h2>
        <TimeChart
          title="Year-on-year inflation, ZiG, US dollar and weighted"
          series={yoySeries}
          format={{ suffix: '%', decimals: 1 }}
          zero
          gapDays={45}
          height={300}
        />
        <details className="liz-st-figures">
          <summary>
            See the figures
            <Icon name="expand_more" size={18} aria-hidden />
          </summary>
          <div className="liz-fx-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  {yoySeries.map((x) => <th key={x.id} scope="col">{x.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {yoyTable.map((per) => (
                  <tr key={per}>
                    <th scope="row">{monthShort(per)}</th>
                    {yoySeries.map((x) => {
                      const v = x.points.find((p) => p.x === per)?.y
                      return <td key={x.id} className="num">{v == null ? '—' : pct(v)}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="liz-st-pair">
        {(['cpi_usd', 'cpi_zwg'] as CpiSeries[]).map((k) => {
          const pts = momOf(k)
          if (pts.length < 2) return null
          return (
            <div key={k} className="liz-st-card">
              <h2 className="liz-st-h2">{CPI_LABEL[k]}, month by month</h2>
              <ColumnChart
                title={`${CPI_LABEL[k]}: month-on-month inflation`}
                points={pts}
                color={COLOR[k]}
                negativeColor={COLOR[k]}
                format={{ suffix: '%', decimals: 1, signed: true }}
              />
            </div>
          )
        })}
      </section>

      {pov && (
        <section className="liz-st-card">
          <h2 className="liz-st-h2">Poverty lines per person, {monthName(pov.period)}</h2>

          <div className="liz-st-pov">
            <div className="liz-st-pov__tile">
              <span className="liz-st-pov__label">Food only</span>
              <span className="liz-st-pov__figure num">{zig(pov.fpl)}</span>
              {povRate && <span className="liz-st-pov__alt num">about {usd(pov.fpl / povRate.rate)}</span>}
            </div>
            <div className="liz-st-pov__tile">
              <span className="liz-st-pov__label">Food and everything else</span>
              <span className="liz-st-pov__figure num">{zig(pov.tcpl)}</span>
              {povRate && <span className="liz-st-pov__alt num">about {usd(pov.tcpl / povRate.rate)}</span>}
            </div>
            <div className="liz-st-pov__tile">
              <span className="liz-st-pov__label">For five people</span>
              <span className="liz-st-pov__figure num">{zig(pov.tcpl * 5)}</span>
              {povRate && <span className="liz-st-pov__alt num">about {usd((pov.tcpl * 5) / povRate.rate)}</span>}
            </div>
          </div>

          {povYearAgo && (
            <p className="liz-st-note">
              {pct(((pov.tcpl - povYearAgo.tcpl) / povYearAgo.tcpl) * 100)} more than in {monthName(povYearAgo.period)} ({zig(povYearAgo.tcpl)}).
            </p>
          )}

          <TimeChart
            title="Poverty lines per person, in ZiG"
            series={[
              { id: 'tcpl', label: 'Food and everything else', color: '#1769ff', points: s.poverty.map((p) => ({ x: p.period, y: p.tcpl })) },
              { id: 'fpl', label: 'Food only', color: '#0f9488', points: s.poverty.map((p) => ({ x: p.period, y: p.fpl })) },
            ]}
            format={{ prefix: 'ZiG ', decimals: 0 }}
            zero
            gapDays={45}
            height={260}
          />
        </section>
      )}

      {provinces.length > 0 && s.provinces && (
        <section className="liz-st-card">
          <h2 className="liz-st-h2">Inflation by province, year to {monthName(s.provinces.period)}</h2>
          <div className="liz-fx-table">
            <table className="liz-st-prov">
              <thead>
                <tr>
                  <th scope="col">Province</th>
                  <th scope="col">US dollars</th>
                  <th scope="col">ZiG</th>
                </tr>
              </thead>
              <tbody>
                {provinces.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">{r.name}</th>
                    {([['usdYoy', COLOR.cpi_usd], ['zwgYoy', COLOR.cpi_zwg]] as const).map(([k, c]) => {
                      const v = r[k]
                      return (
                        <td key={k} className="num">
                          <span className="liz-st-prov__cell">
                            <span className="liz-st-prov__bar" aria-hidden>
                              {v != null && v > 0 && <span style={{ width: `${(v / provMax) * 100}%`, background: c }} />}
                            </span>
                            {v == null ? '—' : pct(v)}
                          </span>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

    </div>
  )
}
