import type { Metadata } from 'next'
import Link from 'next/link'
import { fxHistory, FX_QUOTES, COLUMN_LABEL, informalRange, type FxQuote, type FxColumn, type FxRow } from '@/lib/fx-history'
import { PageHeader, Segmented, Icon } from '@/components/ui'
import { TimeChart, type TimeSeries } from '@/components/charts/TimeChart'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Exchange rates',
  description: 'The ZiG, the rand and the pula against the US dollar, day by day — the Reserve Bank’s rates and the street’s, as tables or as a graph.',
}

/**
 * Exchange rates, and nothing else.
 *
 * This page had grown a salary converter, a spread widget, the poverty
 * line, retailer till rates and a paragraph for every basis. Somebody
 * who opens a page called "Exchange rates" wants to know what the rate
 * is and what it has been doing, so that is what it shows: the latest
 * figure for each rate held, then its history, as a table or a line.
 *
 * Each currency shows only the rates we actually collect for it. The
 * ZiG has the Reserve Bank's middle, buying and selling rates, the most
 * a business may charge, the street's range and the price of cash. The
 * rand and the pula have their official rate only — there is no
 * informal market in either that anyone publishes — so their tables
 * have one figure a day and no empty columns pretending otherwise.
 */

type SP = Record<string, string | string[] | undefined>
const one = (sp: SP, k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))

const RANGES = [
  { id: '1m', label: '1M', days: 31 },
  { id: '3m', label: '3M', days: 92 },
  { id: '6m', label: '6M', days: 183 },
  { id: '1y', label: '1Y', days: 366 },
  { id: 'all', label: 'All', days: null },
] as const

/* Colour follows the rate, not its position: the middle rate is blue on
   every currency and every range. Fixed categorical order, validated
   for colour-blind separation and contrast on both themes. */
const COLOR: Record<FxColumn, string> = {
  mid: '#1769ff',
  interbank: '#0f9488',
  informalHigh: '#b87d00',
  informalLow: '#7c3aed',
  cash: '#db2777',
  bid: '#1769ff',
  ask: '#1769ff',
}

const OFFICIAL: FxColumn[] = ['mid', 'bid', 'ask']
const MARKET: FxColumn[] = ['interbank', 'informalLow', 'informalHigh', 'cash']

const fmt = (v: number | undefined, d = 4) =>
  v == null ? '—' : v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const day = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number)
  return `${dd} ${MON[m - 1]} ${y}`
}
/* A table row's date, short enough that five columns fit a phone. */
const rowDay = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number)
  return `${dd} ${MON[m - 1]} ${String(y).slice(2)}`
}

/** Rows shown before "show all": two working weeks. */
const SHOWN = 14

function since(days: number | null): string | null {
  if (days == null) return null
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

export default async function RatesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const quote = (FX_QUOTES.find((q) => q.code.toLowerCase() === (one(sp, 'c') ?? '').toLowerCase())?.code ?? 'ZWG') as FxQuote
  const range = RANGES.find((r) => r.id === one(sp, 'range')) ?? RANGES[1]
  const view = one(sp, 'view') === 'graph' ? 'graph' : 'table'
  const everyRow = one(sp, 'rows') === 'all'

  const [full, windowed] = await Promise.all([fxHistory(quote, null), fxHistory(quote, since(range.days))])
  const meta = FX_QUOTES.find((q) => q.code === quote)!

  const href = (patch: Record<string, string>) => {
    const q = new URLSearchParams({ c: quote.toLowerCase(), range: range.id, view, ...(everyRow ? { rows: 'all' } : {}), ...patch })
    return `/data/currency?${q.toString()}`
  }

  /* The tiles read from the whole history, not the window: "latest" is
     the latest whatever range the table is showing. */
  const tiles = full.columns.filter((c) => c !== 'informalLow' && c !== 'informalHigh')
  const latestInformal = full.rows.find((r) => r.informalLow != null || r.informalHigh != null)
  const street = latestInformal ? informalRange(latestInformal) : null

  const officialAll = windowed.rows.filter((r) => OFFICIAL.some((c) => r[c] != null))
  /* Ninety daily rows is a scroll, not a table. The latest fortnight is
     what a reader checks; the rest is one tap away, and the graph shows
     the whole period at a glance. */
  const officialRows = everyRow ? officialAll : officialAll.slice(0, SHOWN + 1)
  const marketRows = windowed.rows.filter((r) => MARKET.some((c) => r[c] != null))
  const officialCols = OFFICIAL.filter((c) => windowed.columns.includes(c))
  const marketCols = MARKET.filter((c) => windowed.columns.includes(c))

  const series: TimeSeries[] = [
    { id: 'mid', label: quote === 'ZWG' ? 'RBZ mid' : 'Official', color: COLOR.mid, points: pts(windowed.rows, 'mid') },
    { id: 'interbank', label: 'Business max', color: COLOR.interbank, points: pts(windowed.rows, 'interbank') },
    {
      id: 'informalHigh', label: 'Informal high', color: COLOR.informalHigh,
      points: windowed.rows.flatMap((r) => { const g = informalRange(r); return g ? [{ x: r.date, y: g.high }] : [] }).reverse(),
    },
    {
      id: 'informalLow', label: 'Informal low', color: COLOR.informalLow,
      points: windowed.rows.flatMap((r) => { const g = informalRange(r); return g ? [{ x: r.date, y: g.low }] : [] }).reverse(),
    },
    { id: 'cash', label: 'Cash', color: COLOR.cash, points: pts(windowed.rows, 'cash') },
  ].filter((s) => s.points.length > 0)

  const band = windowed.columns.includes('bid') && windowed.columns.includes('ask')
    ? {
        label: 'Buy – sell',
        color: COLOR.mid,
        points: windowed.rows
          .filter((r) => r.bid != null && r.ask != null)
          .map((r) => ({ x: r.date, lo: r.bid as number, hi: r.ask as number }))
          .reverse(),
      }
    : undefined

  const decimals = 4

  return (
    <div className="page liz-fx-page">
      <PageHeader eyebrow="Exchange rates" title={`One US dollar in ${meta.label === 'ZiG' ? 'ZiG' : `${meta.label.toLowerCase()}`}`} />

      <nav className="liz-fx-tabs" aria-label="Currency">
        {FX_QUOTES.map((q) => (
          <Link
            key={q.code}
            href={`/data/currency?${new URLSearchParams({ c: q.code.toLowerCase(), range: range.id, view }).toString()}`}
            className="liz-fx-tab"
            aria-current={q.code === quote ? 'page' : undefined}
            scroll={false}
          >
            <span className="liz-fx-tab__code">{q.code}</span>
            <span className="liz-fx-tab__name">{q.label}</span>
          </Link>
        ))}
      </nav>

      {/* The latest figure for every rate held, each with its own date. */}
      <section className="liz-fx-now" aria-label="Latest rates">
        {tiles.map((c) => {
          const l = full.latest[c]!
          const change = l.previous ? ((l.value - l.previous) / l.previous) * 100 : null
          return (
            <div key={c} className="liz-fx-now__tile">
              <span className="liz-fx-now__label">
                <span className="liz-fx-now__swatch" style={{ background: COLOR[c] }} aria-hidden />
                {c === 'mid' ? (quote === 'ZWG' ? 'RBZ mid' : 'Official') : c === 'bid' ? 'RBZ buying' : c === 'ask' ? 'RBZ selling' : COLUMN_LABEL[c]}
              </span>
              <span className="liz-fx-now__value num">{meta.symbol} {fmt(l.value, c === 'cash' || c === 'interbank' ? 2 : decimals)}</span>
              <span className="liz-fx-now__meta">
                {change != null && Math.abs(change) >= 0.005 && (
                  <span className={`liz-fx-now__chg ${change > 0 ? 'is-up' : 'is-down'}`}>
                    <Icon name={change > 0 ? 'arrow_upward' : 'arrow_downward'} size={12} aria-hidden />
                    {Math.abs(change).toFixed(2)}%
                  </span>
                )}
                {day(l.date)}
              </span>
            </div>
          )
        })}
        {street && latestInformal && (
          <div className="liz-fx-now__tile">
            <span className="liz-fx-now__label">
              <span className="liz-fx-now__swatch" style={{ background: COLOR.informalHigh }} aria-hidden />
              Informal
            </span>
            <span className="liz-fx-now__value liz-fx-now__value--range num">
              {meta.symbol} {fmt(street.low, 2)}–{fmt(street.high, 2)}
            </span>
            <span className="liz-fx-now__meta">{day(latestInformal.date)}</span>
          </div>
        )}
      </section>

      {/* One row of controls above what they scope. */}
      <div className="liz-fx-controls">
        <div className="liz-fx-ranges" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <Link key={r.id} href={href({ range: r.id })} className="liz-fx-range" aria-current={r.id === range.id ? 'true' : undefined} scroll={false}>
              {r.label}
            </Link>
          ))}
        </div>
        <Segmented
          size="sm"
          value={view}
          options={[
            { value: 'table', label: 'Table', icon: 'table_rows', href: href({ view: 'table' }) },
            { value: 'graph', label: 'Graph', icon: 'show_chart', href: href({ view: 'graph' }) },
          ]}
        />
      </div>

      {view === 'graph' ? (
        <section className="liz-fx-card">
          <TimeChart
            title={`US dollar to ${meta.name}, ${range.label === 'All' ? 'all held' : `last ${range.label}`}`}
            series={series}
            band={band}
            format={{ prefix: `${meta.symbol} `, decimals: 2 }}
            gapDays={10}
            height={320}
          />
        </section>
      ) : (
        <>
          {officialRows.length > 0 && (
            <section className="liz-fx-card">
              <h2 className="liz-fx-card__title">{quote === 'ZWG' ? 'Reserve Bank of Zimbabwe' : 'Official rate'}</h2>
              <div className="liz-fx-table">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      {officialCols.map((c) => <th key={c} scope="col">{COLUMN_LABEL[c]}</th>)}
                      <th scope="col">Change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {officialRows.slice(0, everyRow ? undefined : SHOWN).map((r, i) => {
                      const prev = officialRows[i + 1]
                      const chg = r.mid != null && prev?.mid != null ? ((r.mid - prev.mid) / prev.mid) * 100 : null
                      return (
                        <tr key={r.date}>
                          <th scope="row">{rowDay(r.date)}</th>
                          {officialCols.map((c) => <td key={c} className="num">{fmt(r[c], decimals)}</td>)}
                          <td className={`num liz-fx-chg ${chg == null || Math.abs(chg) < 0.005 ? '' : chg > 0 ? 'is-up' : 'is-down'}`}>
                            {chg == null ? '—' : Math.abs(chg) < 0.005 ? '0.00%' : `${chg > 0 ? '+' : '−'}${Math.abs(chg).toFixed(2)}%`}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {!everyRow && officialAll.length > SHOWN && (
                <Link href={href({ rows: 'all' })} className="liz-more__link" scroll={false}>
                  Show all {officialAll.length} days
                  <Icon name="expand_more" size={18} aria-hidden />
                </Link>
              )}
            </section>
          )}

          {marketRows.length > 0 && (
            <section className="liz-fx-card">
              <h2 className="liz-fx-card__title">Business, street and cash</h2>
              <div className="liz-fx-table">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      {marketCols.map((c) => <th key={c} scope="col">{COLUMN_LABEL[c]}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {marketRows.map((r) => {
                      const g = informalRange(r)
                      return (
                        <tr key={r.date}>
                          <th scope="row">{rowDay(r.date)}</th>
                          {marketCols.map((c) => {
                            const v = c === 'informalLow' ? g?.low : c === 'informalHigh' ? g?.high : r[c]
                            return <td key={c} className="num">{fmt(v, 2)}</td>
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {officialRows.length === 0 && marketRows.length === 0 && (
            <p className="liz-fx-empty">No {meta.label} rates held for this period.</p>
          )}
        </>
      )}
    </div>
  )
}

function pts(rows: FxRow[], c: FxColumn) {
  return rows.filter((r) => r[c] != null).map((r) => ({ x: r.date, y: r[c] as number })).reverse()
}
