/**
 * ZIMSTAT official statistics collector.
 *
 * Zimbabwe publishes THREE parallel CPI series (ZWG, USD, weighted) plus
 * provincial breakdowns in two currencies and official poverty lines. The
 * state itself does not believe one inflation number describes the country,
 * and neither should we — so all three series are collected and shown.
 *
 * These rows land in `official_statistics`, deliberately apart from
 * `price_observations`, so an estimate can never be presented as an
 * official fact.
 */
import { db, schema } from '../../db'
import { politeFetchBytes, fetchJson } from '../fetcher'
import { PROVINCE_STAT_NAMES } from '../../../data/reference'
import { extractText, getDocumentProxy } from 'unpdf'

const MEDIA_URL =
  'https://zimstat.co.zw/wp-json/wp/v2/media?search=price&per_page=20&orderby=date&order=desc&_fields=id,date,title,source_url,mime_type'

type Media = { id: number; date: string; title: { rendered: string }; source_url: string; mime_type: string }

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
}

function toPeriod(monthName: string, year: string): string | null {
  const m = MONTHS[monthName.toLowerCase()]
  return m ? `${year}-${String(m).padStart(2, '0')}` : null
}

export type ParsedRelease = {
  period: string
  inflation: { series: string; measure: 'mom_pct' | 'yoy_pct'; value: number; currency: string }[]
  provincial: { series: string; province: string; measure: 'mom_pct' | 'yoy_pct'; value: number; currency: string }[]
  poverty: { series: string; value: number; currency: string }[]
  /** The previous month's rates, as this release quotes them. */
  previous: { series: string; period: string; measure: 'mom_pct' | 'yoy_pct'; value: number; currency: string }[]
}

export function parseRelease(pages: string[]): ParsedRelease | null {
  const all = pages.join('\n')

  // Reporting period, from the cover page.
  const cover = all.match(/PRICES STATISTICS\s+([A-Za-z]+)\s+(\d{4})/i)
  const period = cover ? toPeriod(cover[1], cover[2]) : null
  if (!period) return null

  const out: ParsedRelease = { period, inflation: [], provincial: [], poverty: [], previous: [] }

  // Headline inflation for each of the three series.
  const seriesSpecs: { key: string; label: RegExp; currency: string }[] = [
    { key: 'cpi_zwg', label: /The ZWG (?:month-on-month|year-on-year) inflation rate/i, currency: 'ZWG' },
    { key: 'cpi_usd', label: /The USD (?:month-on-month|year-on-year) inflation rate/i, currency: 'USD' },
    { key: 'cpi_weighted', label: /The [Ww]eighted (?:month-on-month|year-on-year) inflation rate/i, currency: 'WEIGHTED' },
  ]

  for (const spec of seriesSpecs) {
    // Each series has its own page; isolate it to avoid cross-matching.
    const page = pages.find((p) => spec.label.test(p))
    if (!page) continue
    const flat = page.replace(/\s+/g, ' ')

    const mom = flat.match(/month-on-month\s+inflation\s+rate\s+was\s+(-?[\d.]+)\s+percent/i)
    if (mom) out.inflation.push({ series: spec.key, measure: 'mom_pct', value: Number(mom[1]), currency: spec.currency })

    /* The month before, as the release quotes it: "…remaining constant
       on the July 2026 rate of 0.1 percent". When the previous month's
       own release never appears on the site — July 2026's did not —
       this is the only place its figure is published. */
    for (const [measure, re] of [
      ['mom_pct', /month-on-month inflation rate[\s\S]{0,160}?on the\s+([A-Za-z]+)\s+(\d{4})\s+rate of\s+(-?\d+(?:\.\d+)?)\s*percent/i],
      ['yoy_pct', /year-on-year inflation rate[\s\S]{0,320}?on the\s+([A-Za-z]+)\s+(\d{4})\s+rate of\s+(-?\d+(?:\.\d+)?)\s*percent/i],
    ] as const) {
      const prev = flat.match(re)
      const pp = prev ? toPeriod(prev[1], prev[2]) : null
      if (prev && pp) out.previous.push({ series: spec.key, period: pp, measure, value: Number(prev[3]), currency: spec.currency })
    }

    const yoy = flat.match(/year-on-year inflation rate[\s\S]{0,220}?was\s+(-?[\d.]+)\s*\n?\s*percent/i)
      ?? flat.match(/all-\s*items[^.]{0,80}?Consumer Price Index \(CPI\),?\s*was\s+(-?[\d.]+)\s+percent/i)
    if (yoy) out.inflation.push({ series: spec.key, measure: 'yoy_pct', value: Number(yoy[1]), currency: spec.currency })
  }

  // Provincial tables, one page per currency.
  for (const [headerRe, series, currency] of [
    [/ZWG Provincial Inflation Rates/i, 'cpi_zwg_provincial', 'ZWG'],
    [/USD Provincial Inflation Rates/i, 'cpi_usd_provincial', 'USD'],
  ] as const) {
    const page = pages.find((p) => headerRe.test(p))
    if (!page) continue
    for (const [statName, locationId] of Object.entries(PROVINCE_STAT_NAMES)) {
      const re = new RegExp(`${statName.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)`, 'i')
      const m = page.match(re)
      if (!m) continue
      out.provincial.push({ series, province: locationId, measure: 'mom_pct', value: Number(m[1]), currency })
      out.provincial.push({ series, province: locationId, measure: 'yoy_pct', value: Number(m[2]), currency })
    }
  }

  // Poverty lines.
  //
  // Page selection must key on the data, not the words: the introduction
  // page also mentions "Poverty lines" in passing, and matching that gave a
  // page with no figures on it.
  const FPL_RE = /Food Poverty Line \(FPL\)[^.]*?was\s+ZWG\s+([\d,]+\.?\d*)/i
  const TCPL_RE = /(?:Total Consumption Poverty Line|\(TCPL\))[^.]*?was\s+ZWG\s+([\d,]+\.?\d*)/i

  for (const page of pages) {
    const flat = page.replace(/\s+/g, ' ')
    const fpl = flat.match(FPL_RE)
    const tcpl = flat.match(TCPL_RE)
    if (!fpl && !tcpl) continue
    if (fpl && !out.poverty.some((x) => x.series === 'poverty_fpl')) {
      out.poverty.push({ series: 'poverty_fpl', value: Number(fpl[1].replace(/,/g, '')), currency: 'ZWG' })
    }
    if (tcpl && !out.poverty.some((x) => x.series === 'poverty_tcpl')) {
      out.poverty.push({ series: 'poverty_tcpl', value: Number(tcpl[1].replace(/,/g, '')), currency: 'ZWG' })
    }
  }

  return out
}

export async function collectZimstat(log: (s: string) => void): Promise<number> {
  const media = await fetchJson<Media[]>('zimstat', MEDIA_URL, { maxAgeMs: 12 * 60 * 60 * 1000 })
  if (!media.data) {
    log(`  zimstat media discovery failed: ${media.error}`)
    return 0
  }

  const pdfs = media.data.filter((m) => m.mime_type === 'application/pdf' && /price/i.test(m.source_url))
  if (!pdfs.length) {
    log('  zimstat: no price statistics PDF found in the media library')
    return 0
  }
  log(`  zimstat: ${pdfs.length} candidate release(s)`)

  let written = 0
  for (const pdf of pdfs.slice(0, 3)) {
    const res = await politeFetchBytes('zimstat', pdf.source_url, { maxAgeMs: 7 * 24 * 60 * 60 * 1000 })
    if (!res.ok || !res.bytes) { log(`  ${pdf.source_url}: fetch failed — ${res.error}`); continue }
    const buf = res.bytes

    let pages: string[]
    try {
      const doc = await getDocumentProxy(buf)
      const out = await extractText(doc, { mergePages: false })
      pages = out.text as string[]
    } catch (e) {
      log(`  ${pdf.source_url}: PDF parse failed — ${e instanceof Error ? e.message : e}`)
      continue
    }

    const parsed = parseRelease(pages)
    if (!parsed) { log(`  ${pdf.source_url}: could not determine reporting period — skipped rather than guessed`); continue }

    const publishedAt = pdf.date.slice(0, 10)
    const insert = async (series: string, geographyId: string | null, measure: string, value: number, currency: string, note?: string) => {
      const r = await db.insert(schema.officialStatistics).values({
        series, geographyId, period: parsed.period, measure, value, currency,
        sourceId: 'zimstat', documentUrl: pdf.source_url, publishedAt, note: note ?? null,
      }).onConflictDoNothing().run()
      written += r.rowsAffected
    }

    for (const i of parsed.inflation) await insert(i.series, 'zw', i.measure, i.value, i.currency)
    for (const q of parsed.previous) {
      const r = await db.insert(schema.officialStatistics).values({
        series: q.series, geographyId: 'zw', period: q.period, measure: q.measure, value: q.value,
        currency: q.currency, sourceId: 'zimstat', documentUrl: pdf.source_url, publishedAt,
        note: 'Quoted for this month in a later ZIMSTAT release.',
      }).onConflictDoNothing().run()
      written += r.rowsAffected
    }
    for (const p of parsed.provincial) await insert(p.series, p.province, p.measure, p.value, p.currency)
    for (const p of parsed.poverty) {
      await insert(p.series, 'zw', 'level', p.value, p.currency,
        p.series === 'poverty_fpl'
          ? 'Food Poverty Line: the monthly amount one person needs for a daily minimum intake of 2,100 calories.'
          : 'Total Consumption Poverty Line: the FPL plus the non-food consumption of a person deemed extremely poor.')
    }

    log(`  ${parsed.period}: ${parsed.inflation.length} headline, ${parsed.provincial.length} provincial, ${parsed.poverty.length} poverty rows`)
  }

  return written
}
