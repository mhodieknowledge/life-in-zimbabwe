/**
 * Rent research, via Gemini with Google Search grounding.
 *
 * Rental portals disallow crawling their residential listings, so there is
 * no observation stream for the largest line in any Zimbabwean budget. What
 * there is, is a search index over agent listings, classifieds and property
 * news. Gemini can read that and report what a suburb is currently asking,
 * with the pages it drew on.
 *
 * This is a COLLECTOR, not a runtime answer. It runs like every other
 * collector, writes ranges into `housing_ranges` with their citations, and
 * from then on the deterministic engine serves them. Nothing about the
 * request path changes: the assistant still cannot state a figure the
 * database does not hold.
 *
 * That distinction is the whole design. A model asked "what is rent in
 * Kumalo" mid-conversation will produce a confident number whether or not
 * it knows. A model asked to research, whose output is parsed, bounds-
 * checked, dated and stored with its sources, is a data source that can be
 * audited and corrected.
 */
import { db, schema } from '../../db'
import { and, eq } from 'drizzle-orm'
import { GeminiProvider } from '../../ai/providers'
import { SUBURBS, type Suburb } from '../../../data/housing'

/** What we ask about. More combinations means more calls, so keep it tight. */
const SHAPES: { propertyType: string; bedrooms: number }[] = [
  { propertyType: 'flat', bedrooms: 1 },
  { propertyType: 'flat', bedrooms: 2 },
  { propertyType: 'house', bedrooms: 2 },
  { propertyType: 'house', bedrooms: 3 },
  { propertyType: 'house', bedrooms: 4 },
]

/**
 * A monthly rent outside this band in USD is not a rent figure.
 *
 * Search results mix in sale prices, nightly holiday lets and ZiG amounts
 * labelled as dollars. Without a bound, one of those lands in the database
 * and moves a whole suburb's estimate.
 */
const MIN_USD = 20
const MAX_USD = 5000

type Researched = {
  low: number
  high: number
  typical: number | null
  listings: number
  note: string
}

/**
 * Pull the numbers out of the model's answer.
 *
 * It is asked for strict JSON, but a search-grounded reply often wraps it
 * in prose or a code fence, so the parse is forgiving about the wrapper
 * and strict about the contents.
 */
export function parseResearch(text: string): Researched | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const raw = fenced ? fenced[1] : text
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(raw.slice(start, end + 1))
  } catch {
    return null
  }

  const o = parsed as Record<string, unknown>
  const low = Number(o.monthly_low_usd)
  const high = Number(o.monthly_high_usd)
  const typical = o.monthly_typical_usd != null ? Number(o.monthly_typical_usd) : null
  const listings = Number(o.listings_found ?? 0)

  if (!Number.isFinite(low) || !Number.isFinite(high)) return null
  if (low < MIN_USD || high > MAX_USD || high < low) return null
  if (listings <= 0) return null

  return {
    low,
    high,
    typical: typical != null && Number.isFinite(typical) && typical >= low && typical <= high ? typical : null,
    listings: Math.min(listings, 200),
    note: String(o.note ?? '').slice(0, 300),
  }
}

function prompt(suburb: Suburb, shape: { propertyType: string; bedrooms: number }): string {
  return [
    `Search for current residential rental listings for a ${shape.bedrooms}-bedroom ${shape.propertyType} to rent in ${suburb.name}, ${suburb.cityId === 'harare-city' ? 'Harare' : 'Bulawayo'}, Zimbabwe.`,
    '',
    'Use only asking rents from actual listings, agents or classifieds. Ignore sale prices, nightly or short-stay rates, and anything not in that suburb.',
    'Rents in Zimbabwe are usually quoted in US dollars. If a figure is in ZiG, do not convert it — leave it out.',
    '',
    'Reply with ONLY this JSON and nothing else:',
    '{"monthly_low_usd": number, "monthly_high_usd": number, "monthly_typical_usd": number, "listings_found": number, "note": "one short sentence on what you found"}',
    '',
    'If you cannot find at least two genuine listings, reply exactly: {"listings_found": 0}',
  ].join('\n')
}

export async function collectRentResearch(log: (s: string) => void): Promise<number> {
  const gemini = new GeminiProvider()
  if (!gemini.available()) {
    log('  rent research: GEMINI_API_KEY is not set, so no rent was researched. Nothing written.')
    return 0
  }

  const today = new Date().toISOString().slice(0, 10)
  let written = 0
  let empty = 0
  let rejected = 0

  for (const suburb of SUBURBS) {
    for (const shape of SHAPES) {
      let res
      try {
        res = await gemini.chat(
          [{ role: 'user', content: prompt(suburb, shape) }],
          [],
          { googleSearch: true, maxTokens: 700 },
        )
      } catch (e) {
        log(`  ${suburb.name} ${shape.bedrooms}-bed ${shape.propertyType}: request failed — ${e instanceof Error ? e.message : e}`)
        continue
      }

      const found = parseResearch(res.text)
      if (!found) { empty++; continue }

      /* A range with no sources behind it is the model recalling rather
         than reading, which is the failure this whole approach exists to
         avoid. */
      const citations = res.citations ?? []
      if (!citations.length) { rejected++; continue }

      const sourceNote = [
        found.note,
        `Researched from ${found.listings} listing${found.listings === 1 ? '' : 's'} via Google Search on ${today}.`,
        `Sources: ${citations.slice(0, 4).map((c) => c.url).join(', ')}`,
      ].filter(Boolean).join(' ')

      /* Replace the previous research for this exact shape rather than
         accumulating, so a suburb has one current figure. Editorial rows
         are left alone: they stay as the fallback if research is ever
         wiped. */
      await db
        .delete(schema.housingRanges)
        .where(
          and(
            eq(schema.housingRanges.suburbId, suburb.id),
            eq(schema.housingRanges.propertyType, shape.propertyType),
            eq(schema.housingRanges.bedrooms, shape.bedrooms),
            eq(schema.housingRanges.sourceKind, 'research'),
          ),
        )
        .run()

      await db.insert(schema.housingRanges).values({
        cityId: suburb.cityId,
        suburbId: suburb.id,
        propertyType: shape.propertyType,
        bedrooms: shape.bedrooms,
        bathrooms: null,
        furnished: false,
        monthlyMin: found.low,
        monthlyMax: found.high,
        currency: 'USD',
        sourceKind: 'research',
        sourceId: 'gemini-google-search',
        observations: found.listings,
        basisNote: sourceNote,
        verified: false,
        observedAt: today,
      }).run()

      written++
      log(`  ${suburb.name} ${shape.bedrooms}-bed ${shape.propertyType}: $${found.low}–${found.high} from ${found.listings} listings`)
    }
  }

  log(`  rent research: ${written} written, ${empty} with nothing found, ${rejected} rejected for having no sources`)
  return written
}
