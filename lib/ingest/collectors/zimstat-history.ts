/**
 * ZIMSTAT's back catalogue: monthly CPI and poverty lines since the ZiG.
 *
 * The `zimstat` collector reads the release on ZIMSTAT's front page, and
 * that page only ever carries the latest month. So the database held
 * one month of official statistics — one point, which is a fact but not
 * a picture: nobody can tell from a single 2.9% whether prices are
 * settling or taking off.
 *
 * ZIMSTAT keeps every monthly release on its own site, one PDF per
 * series per month, under predictable paths. This walks them from the
 * month the ZiG was introduced and reads each one the same way the
 * front-page collector reads the latest:
 *
 *   CPI, in each of ZWG, USD and the weighted blend:
 *     the all-items index, month-on-month and year-on-year inflation,
 *     and month-on-month food inflation — as the release states them;
 *     plus the thirteen-month table on page two, which fills months
 *     whose own release is missing from the site.
 *
 *   Poverty Datum Lines:
 *     the Food Poverty Line and Total Consumption Poverty Line for one
 *     person.
 *
 * A month already held is not fetched again. Historical releases do not
 * change, and a daily job re-reading forty PDFs from a government server
 * would be exactly the impoliteness the fetcher exists to prevent. What
 * it does re-try each run is the handful of recent months not yet on the
 * site.
 *
 * Nothing is inferred. A figure lands here only if a release printed it;
 * a month with no release and no table row stays empty, and the chart
 * that reads this shows the gap.
 */
import { and, eq, inArray } from 'drizzle-orm'
import { extractText, getDocumentProxy } from 'unpdf'
import { db, schema } from '../../db'
import { politeFetchBytes } from '../fetcher'

const BASE = 'https://zimstat.co.zw/wp-content/uploads/Macro/Prices'

/** The ZiG was introduced in April 2024; its CPI is based April 2024 = 100. */
const FIRST: [number, number] = [2024, 5]

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8,
  september: 9, october: 10, november: 11, december: 12,
}

const period = (month: string, year: string | number): string | null => {
  const m = MONTHS[month.toLowerCase()]
  if (!m) return null
  const y = Number(year) < 100 ? 2000 + Number(year) : Number(year)
  return `${y}-${String(m).padStart(2, '0')}`
}

type Kind = 'cpi_zwg' | 'cpi_usd' | 'cpi_weighted'

const KIND_OF: Record<string, Kind> = { zwg: 'cpi_zwg', zig: 'cpi_zwg', usd: 'cpi_usd', weighted: 'cpi_weighted' }
const CURRENCY: Record<Kind, string> = { cpi_zwg: 'ZWG', cpi_usd: 'USD', cpi_weighted: 'WEIGHTED' }

export type Stat = {
  series: string
  period: string
  measure: 'index' | 'mom_pct' | 'yoy_pct' | 'food_mom_pct' | 'level'
  value: number
  currency: string
  /** A figure the release printed for its own month, as opposed to one
      quoted for an earlier month in passing or in the table. Its own
      release is the authority on a month and is written first. */
  primary: boolean
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const num = (s: string) => Number(s.replace(/,/g, ''))

/* ------------------------------------------------------------------ */
/* Parsing                                                             */
/* ------------------------------------------------------------------ */

/**
 * Every CPI release inside a document.
 *
 * Usually one per file, but some 2024 files carry all three series back
 * to back, so each page that opens with a series header is read as its
 * own release, together with the page after it (where the table is).
 */
export function parseCpi(pages: string[]): Stat[] {
  const out: Stat[] = []

  pages.forEach((raw, i) => {
    const page = flat(raw)
    const head = page.match(/\b(ZWG|ZiG|ZIG|USD|Weighted)\s+Consumer Price Index\s+([A-Za-z]+)\s+(\d{4})/i)
    if (!head) return
    const kind = KIND_OF[head[1].toLowerCase()]

    /* The reference month is taken from the body, not the title. The
       titles are typed by hand and several carry last year's date — the
       January 2025 ZWG release is headed "January 2024" and the January
       2026 weighted one "January 2025" — while the sentence under it
       ("was 183.76 in January 2025") is right. Filing by the title put
       2026's inflation under 2025. */
    const body = page.match(/Consumer Price Index(?:\s*\([^)]*\))?,?\s+was\s+\d+(?:\.\d+)?\s+in\s+([A-Za-z]+)\s+(\d{4})/i)
      ?? page.match(/month-on-month inflation rate\s+(?:for\s+([A-Za-z]+)\s+(\d{4})\s+was|was\s+-?\d+(?:\.\d+)?\s*percent\s+in\s+([A-Za-z]+)\s+(\d{4}))/i)
    const p = body
      ? period(body[1] ?? body[3], body[2] ?? body[4])
      : period(head[2], head[3])
    if (!kind || !p) return
    const cur = CURRENCY[kind]
    const push = (per: string | null, measure: Stat['measure'], value: number, primary: boolean) => {
      if (per && Number.isFinite(value)) out.push({ series: kind, period: per, measure, value, currency: cur, primary })
    }

    /* The index: "was 191.31 in December 2025, 190.88 in November 2025
       and 166.30 in December 2024" — or with "and" and a separate
       sentence for the year before. */
    const idx = page.match(/Consumer Price Index(?:\s*\([^)]*\))?,?\s+was\s+(\d+(?:\.\d+)?)\s+in\s+([A-Za-z]+)\s+(\d{4})[,]?\s*(?:and\s+)?(\d+(?:\.\d+)?)\s+in\s+([A-Za-z]+)\s+(\d{4})/i)
    if (idx) {
      push(period(idx[2], idx[3]), 'index', Number(idx[1]), true)
      push(period(idx[5], idx[6]), 'index', Number(idx[4]), false)
    }
    /* The same month a year before: either its own sentence ("In May
       2025 the index was 121.76") or a third figure in the first one
       ("… 190.88 in November 2025 and 166.30 in December 2024"). */
    const ago =
      page.match(/In\s+([A-Za-z]+)\s+(\d{4}),?\s+(?:it|the index)\s+was\s+(\d+(?:\.\d+)?)/i) ??
      page.match(/was\s+[\d.]+\s+in\s+[A-Za-z]+\s+\d{4},\s*[\d.]+\s+in\s+[A-Za-z]+\s+\d{4}\s+and\s+(?<v>\d+(?:\.\d+)?)\s+in\s+(?<m>[A-Za-z]+)\s+(?<y>\d{4})/i)
    if (ago) {
      if (ago.groups?.v) push(period(ago.groups.m, ago.groups.y), 'index', Number(ago.groups.v), false)
      else push(period(ago[1], ago[2]), 'index', Number(ago[3]), false)
    }

    /* Month on month, all items. The first statement on the page is the
       all-items one; the food and non-food figures come after it. */
    /* "…on the April 2026 rate of 1.1 percent" follows within a clause;
       the gap is matched by length rather than "up to the next full
       stop", because the gap itself contains decimals. */
    const mom = page.match(/month-on-month inflation rate\s+(?:for\s+[A-Za-z]+\s+\d{4}\s+)?was\s+(-?\d+(?:\.\d+)?)\s*percent(?:[\s\S]{0,140}?on the\s+([A-Za-z]+)\s+(\d{4})\s+rate of\s+(-?\d+(?:\.\d+)?))?/i)
    if (mom) {
      push(p, 'mom_pct', Number(mom[1]), true)
      if (mom[2]) push(period(mom[2], mom[3]), 'mom_pct', Number(mom[4]), false)
    }

    const food = page.match(/Food and Non-?\s?Alcoholic Beverages inflation rate\s+was\s+(-?\d+(?:\.\d+)?)\s*percent/i)
    if (food) push(p, 'food_mom_pct', Number(food[1]), true)

    const yoy = page.match(/year-on-year inflation rate[\s\S]{0,260}?was\s+(-?\d+(?:\.\d+)?)\s*percent(?:[\s\S]{0,140}?on the\s+([A-Za-z]+)\s+(\d{4})\s+rate of\s+(-?\d+(?:\.\d+)?))?/i)
    if (yoy) {
      push(p, 'yoy_pct', Number(yoy[1]), true)
      if (yoy[2]) push(period(yoy[2], yoy[3]), 'yoy_pct', Number(yoy[4]), false)
    }

    /* The thirteen-month table: a row of "Mar-24 Apr-24 …" and a row of
       rates under it, on this page or the next. */
    const tablePage = flat(`${raw}\n${pages[i + 1] ?? ''}`)
    const t = tablePage.match(/Table 1[^:]*:\s*Month-on-month inflation rate[\s\S]*?((?:[A-Z][a-z]{2,4}-\d{2}\s+){6,}[A-Z][a-z]{2,4}-\d{2})\s+(?:Rate\s+)?((?:-?[\d.]+\s+){6,}-?[\d.]+)/)
    if (t) {
      const months = t[1].trim().split(/\s+/)
      const rates = t[2].trim().split(/\s+/).map(Number)
      if (months.length === rates.length) {
        months.forEach((m, j) => {
          const [mon, yy] = m.split('-')
          push(period(mon, yy), 'mom_pct', rates[j], false)
        })
      }
    }
  })

  return out
}

/** The two per-person poverty lines, from a PDL release. */
export function parsePdl(pages: string[]): Stat[] {
  const text = flat(pages.join(' '))
  const out: Stat[] = []

  const fpl = text.match(/Food Poverty Line\s*\(FPL\)\s*for one person\s+in\s+([A-Za-z]+)\s+(\d{4})\s+was\s+(?:ZWG|ZiG|ZIG)\s*([\d,]+(?:\.\d+)?)/i)
  if (fpl) {
    const p = period(fpl[1], fpl[2])
    if (p) out.push({ series: 'poverty_fpl', period: p, measure: 'level', value: num(fpl[3]), currency: 'ZWG', primary: true })
  }

  const tcpl = text.match(/Total Consumption Poverty Line\s*\(TCPL\)\s*for one person\s+(?:in\s+([A-Za-z]+)\s+(\d{4})\s+)?was\s+(?:ZWG|ZiG|ZIG)\s*([\d,]+(?:\.\d+)?)(?:\s+in\s+([A-Za-z]+)\s+(\d{4}))?/i)
  if (tcpl) {
    const p = period(tcpl[1] ?? tcpl[4] ?? '', tcpl[2] ?? tcpl[5] ?? '')
    if (p) out.push({ series: 'poverty_tcpl', period: p, measure: 'level', value: num(tcpl[3]), currency: 'ZWG', primary: true })
  }

  return out
}

/* ------------------------------------------------------------------ */
/* Where the releases are                                              */
/* ------------------------------------------------------------------ */

/**
 * 2024's files were named by hand, differently most months; from 2025
 * the names settle into one pattern. These are the 2024 names as they
 * appear on ZIMSTAT's site.
 */
const CPI_2024: Record<string, string[]> = {
  '2024-05': ['CPI/2024/CPI_USD_05_2024.pdf', 'CPI/2024/CPI_Weighted_05_2024.pdf'],
  '2024-06': ['CPI/2024/CPI_06_2024.pdf'],
  '2024-07': ['CPI/2024/CPI_ZiG_07_2024.pdf', 'CPI/2024/CPI_USD_07_2024.pdf', 'CPI/2024/CPI_Weighted_07_2024.pdf'],
  '2024-09': ['CPI/2024/CPI_ZWG_Front_09_2024.pdf', 'CPI/2024/CPI_USD_09_2024.pdf', 'CPI/2024/CPI_Weighted_Front_09_2024.pdf'],
  '2024-10': ['CPI/2024/CPI_ZWG_10_2024.pdf', 'CPI/2024/CPI_USD_Front_10_2024.pdf', 'CPI/2024/CPI_Weighted_10_2024%20.pdf'],
  '2024-11': ['CPI/2024/CPI_ZWG_11_2024.pdf', 'CPI/2024/CPI_USD_11_2024.pdf', 'CPI/2024/CPI_Weighted_11_2024.pdf'],
  '2024-12': ['CPI/2024/CPI_ZWG_Front12_2024.pdf', 'CPI/2024/CPI_USD_Front_12_2024.pdf', 'CPI/2024/CPI_Weighted_Front_12_2024.pdf'],
}

const PDL_BEFORE_MAY_2025: Record<string, string> = {
  '2024-07': 'PDL/2024/July_2024_PDL.pdf',
  '2024-08': 'PDL/2024/Poverty%20Datum%20Lines%20Front_%20Aug_%202024.pdf',
  '2024-09': 'PDL/2024/Poverty%20Datum%20Lines%20Front_%20Sept_%202024.pdf',
  '2024-10': 'PDL/2024/Poverty%20Datum%20Lines%20Front_%20Oct_%202024.pdf',
  '2024-11': 'PDL/2024/November_2024_PDL.pdf',
  '2024-12': 'PDL/2024/December%202024%20PDL.pdf',
  '2025-01': 'PDL/2025/Poverty%20Datum%20Lines%20Front_%20Jan_%202025.pdf',
  '2025-02': 'PDL/2025/Poverty%20Datum%20Lines%20Front_%20Feb_%202025.pdf',
  '2025-03': 'PDL/2025/Poverty%20Datum%20Lines%20Front_%20Mar_%202025.pdf',
  '2025-04': 'PDL/2025/Poverty%20Datum%20Lines%20Front_%20Apr_%202025.pdf',
  '2025-06': 'PDL/2025/PDL_06_2025_%202025.pdf',
}

function monthsSince([y, m]: [number, number], until: Date): string[] {
  const out: string[] = []
  let yy = y
  let mm = m
  const endY = until.getUTCFullYear()
  const endM = until.getUTCMonth() + 1
  while (yy < endY || (yy === endY && mm <= endM)) {
    out.push(`${yy}-${String(mm).padStart(2, '0')}`)
    mm++
    if (mm > 12) { mm = 1; yy++ }
  }
  return out
}

function cpiUrls(p: string): string[] {
  if (CPI_2024[p]) return CPI_2024[p].map((f) => `${BASE}/${f}`)
  const [y, m] = p.split('-')
  return ['ZWG', 'USD', 'Weighted'].map((k) => `${BASE}/CPI/${y}/CPI_${k}_${m}_${y}.pdf`)
}

function pdlUrl(p: string): string {
  if (PDL_BEFORE_MAY_2025[p]) return `${BASE}/${PDL_BEFORE_MAY_2025[p]}`
  const [y, m] = p.split('-')
  return `${BASE}/PDL/${y}/PDL_${m}_${y}.pdf`
}

/* ------------------------------------------------------------------ */
/* Collecting                                                          */
/* ------------------------------------------------------------------ */

async function pagesOf(url: string, log: (s: string) => void): Promise<string[] | null> {
  const res = await politeFetchBytes('zimstat', url, { maxAgeMs: 30 * 24 * 60 * 60 * 1000 })
  if (!res.ok || !res.bytes) {
    /* A 404 is the normal answer for a month not yet published, and is
       not worth a line in the log each run. */
    if (res.status !== 404) log(`  ${url.split('/').pop()}: ${res.error ?? 'fetch failed'}`)
    return null
  }
  try {
    const doc = await getDocumentProxy(res.bytes)
    const text = await extractText(doc, { mergePages: false })
    return text.text as string[]
  } catch (e) {
    log(`  ${url.split('/').pop()}: could not read the PDF — ${e instanceof Error ? e.message : e}`)
    return null
  }
}

/** What is already held, as "series|period|measure". */
async function held(): Promise<Set<string>> {
  const rows = await db
    .select({ s: schema.officialStatistics.series, p: schema.officialStatistics.period, m: schema.officialStatistics.measure })
    .from(schema.officialStatistics)
    .where(and(
      eq(schema.officialStatistics.geographyId, 'zw'),
      inArray(schema.officialStatistics.series, ['cpi_zwg', 'cpi_usd', 'cpi_weighted', 'poverty_fpl', 'poverty_tcpl']),
    ))
    .all()
  return new Set(rows.map((r) => `${r.s}|${r.p}|${r.m}`))
}

export async function collectZimstatHistory(log: (s: string) => void): Promise<number> {
  const have = await held()
  const months = monthsSince(FIRST, new Date())
  const found: (Stat & { url: string })[] = []

  /* A month's CPI is "held" once all three series have their own
     year-on-year figure — the one number only that month's release can
     give. The table rows fill mom for other months but never yoy. */
  const cpiDone = (p: string) =>
    (['cpi_zwg', 'cpi_usd', 'cpi_weighted'] as const).every((s) => have.has(`${s}|${p}|yoy_pct`) || have.has(`${s}|${p}|index`))

  let fetched = 0
  for (const p of months) {
    if (!cpiDone(p)) {
      for (const url of cpiUrls(p)) {
        const pages = await pagesOf(url, log)
        fetched++
        if (pages) for (const s of parseCpi(pages)) found.push({ ...s, url })
      }
    }

    if (!have.has(`poverty_fpl|${p}|level`)) {
      const url = pdlUrl(p)
      const pages = await pagesOf(url, log)
      fetched++
      if (pages) for (const s of parsePdl(pages)) found.push({ ...s, url })
    }
  }

  /* A release's own figures first, so where a later table quotes an
     earlier month and the two disagree — a revision — the month's own
     release is the one kept, and the insert that follows is a no-op. */
  found.sort((a, b) => Number(b.primary) - Number(a.primary))

  let written = 0
  for (const s of found) {
    const key = `${s.series}|${s.period}|${s.measure}`
    if (have.has(key)) continue
    const r = await db.insert(schema.officialStatistics).values({
      series: s.series,
      geographyId: 'zw',
      period: s.period,
      measure: s.measure,
      value: s.value,
      currency: s.currency,
      sourceId: 'zimstat',
      documentUrl: s.url,
      note: s.primary ? null : 'Quoted for this month in a later ZIMSTAT release.',
    }).onConflictDoNothing().run()
    if (r.rowsAffected) {
      have.add(key)
      written++
    }
  }

  log(`  ${fetched} release(s) checked, ${found.length} figures read, ${written} new`)
  return written
}
