/**
 * Reading ZIMSTAT's releases, and ZimPriceCheck's archived pages.
 *
 * The fixtures are the releases' own sentences, cut down. They carry the
 * quirks that broke the first version of each parser — a January 2025
 * release headed "January 2024", decimals inside the clause that joins a
 * rate to the month before, a year-ago index in its own sentence — so a
 * regression shows up as a figure filed under the wrong month rather
 * than as silence.
 */
import { describe, it, expect } from 'vitest'
import { parseCpi, parsePdl } from '../lib/ingest/collectors/zimstat-history'
import { parseArchivedZpc } from '../lib/ingest/collectors/fx-archive'
import { informalRange } from '../lib/fx-history'

const find = (out: ReturnType<typeof parseCpi>, period: string, measure: string) =>
  out.find((s) => s.period === period && s.measure === measure)

describe('a ZIMSTAT CPI release', () => {
  const release = [
    `ZWG Consumer Price Index January 2024 (APRIL 2024 = 100)
     The ZWG Consumer Price Index (ZWG CPI) was 183.76 in January 2025 and 166.30 in December 2024.
     The ZWG month-on-month inflation rate was 10.5 percent in January 2025, gaining 6.8
     percentage points on the December 2024 rate of 3.7 percent.
     The ZWG month-on-month Food and Non-Alcoholic Beverages inflation rate was 6.8 percent in January 2025.`,
  ]

  it('files a release by the month its body names, not its mistyped title', () => {
    const out = parseCpi(release)
    expect(find(out, '2025-01', 'index')?.value).toBe(183.76)
    expect(find(out, '2025-01', 'mom_pct')?.value).toBe(10.5)
    expect(find(out, '2024-01', 'mom_pct')).toBeUndefined()
  })

  it('reads the month before through a clause that has decimals in it', () => {
    const out = parseCpi(release)
    const dec = find(out, '2024-12', 'mom_pct')
    expect(dec?.value).toBe(3.7)
    expect(dec?.primary).toBe(false)
  })

  it('reads year-on-year, the year-ago index, and the thirteen-month table', () => {
    const out = parseCpi([
      `USD Consumer Price Index MAY 2026 (JUNE 2022 = 100)
       The USD Consumer Price Index (CPI) was 125.19 in May 2026 and 124.76 in April 2026. In May 2025 the index was 121.76.
       The USD month-on-month inflation rate for May 2026 was 0.3 percent shedding 0.8 percentage points on the April 2026 rate of 1.1 percent.
       The USD year-on-year inflation rate (annual percentage change) for the month of May 2026 as measured by the all-items USD Consumer Price Index (CPI), was 2.8 percent, gaining 0.6 percentage points on the April 2026 rate of 2.2 percent.`,
      `Table 1: Month-on-month inflation rate from May 2025 to May 2026
       Month May-25 Jun-25 Jul-25 Aug-25 Sept-25 Oct-25 Nov-25 Dec-25 Jan-26 Feb-26 Mar-26 Apr-26 May-26
       Rate -0.3 -0.2 0.3 0.0 0.0 0.3 0.2 0.0 0.2 0.1 0.5 1.1 0.3`,
    ])
    expect(find(out, '2026-05', 'yoy_pct')?.value).toBe(2.8)
    expect(find(out, '2026-04', 'yoy_pct')?.value).toBe(2.2)
    expect(find(out, '2025-05', 'index')?.value).toBe(121.76)
    expect(find(out, '2025-09', 'mom_pct')?.value).toBe(0)
    expect(find(out, '2025-05', 'mom_pct')?.value).toBe(-0.3)
    expect(out.every((s) => s.series === 'cpi_usd' && s.currency === 'USD')).toBe(true)
  })

  it('reads nothing from a page that is not a release', () => {
    expect(parseCpi(['Vacancy notice: Statistician, closing 30 April 2026'])).toEqual([])
  })
})

describe('a ZIMSTAT poverty line release', () => {
  it('reads both per-person lines, with thousands separators', () => {
    const out = parsePdl([
      `Poverty Datum Lines – May 2026
       The Food Poverty Line (FPL) for one person in May 2026 was ZWG 916.59.
       The Total Consumption Poverty Line (TCPL) for one person was ZWG 1,337.37 in May 2026.`,
    ])
    expect(out).toEqual([
      expect.objectContaining({ series: 'poverty_fpl', period: '2026-05', value: 916.59 }),
      expect.objectContaining({ series: 'poverty_tcpl', period: '2026-05', value: 1337.37 }),
    ])
  })
})

describe('an archived ZimPriceCheck rates page', () => {
  const page = (low: string, high: string) => `<html><body>
    <h2>Zimbabwe Gold (ZiG) Exchange Rates on Wednesday, 23 July 2025</h2>
    <table><tr><td>1 USD to ZiG</td><td>26.7891 ZiG</td></tr>
    <tr><td>Official Maximum Rate Businesses Can Use</td><td>27.4588 ZiG</td></tr>
    <tr><td>1 USD to ZiG Lowest Informal Sector Rate</td><td>${low} ZiG</td></tr>
    <tr><td>1 USD to ZiG Highest Informal Sector Rate</td><td>${high} ZiG</td></tr>
    <tr><td>1 USD to ZiG Cash rate</td><td>40.0000 ZiG</td></tr></table></body></html>`

  it('files the rates under the date the page states, not the date archived', () => {
    const out = parseArchivedZpc(page('35.0000', '38.0000'))
    expect(out?.observedAt).toBe('2025-07-23')
    expect(out?.rates).toEqual([
      { basis: 'official', rate: 26.7891 },
      { basis: 'interbank_max', rate: 27.4588 },
      { basis: 'informal_low', rate: 35 },
      { basis: 'informal_high', rate: 38 },
      { basis: 'cash', rate: 40 },
    ])
  })

  it('keeps an upside-down informal pair exactly as published', () => {
    const out = parseArchivedZpc(page('38.0000', '35.0000'))
    expect(out?.rates.find((r) => r.basis === 'informal_low')?.rate).toBe(38)
    expect(out?.rates.find((r) => r.basis === 'informal_high')?.rate).toBe(35)
  })

  it('reads nothing from a page with no date', () => {
    expect(parseArchivedZpc('<p>1 USD to ZiG 26.7891 ZiG</p>')).toBeNull()
  })
})

describe('the street range, as a reader sees it', () => {
  it('shows the lower figure as the low even when the source swapped them', () => {
    expect(informalRange({ date: '2025-07-23', informalLow: 38, informalHigh: 35 })).toEqual({ low: 35, high: 38 })
    expect(informalRange({ date: '2025-02-16', informalLow: 35, informalHigh: 38 })).toEqual({ low: 35, high: 38 })
  })

  it('has no range on a day with no informal reading', () => {
    expect(informalRange({ date: '2026-01-02', mid: 26.1 })).toBeNull()
  })
})
