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

/**
 * Pacing, so a full run survives a free-tier key.
 *
 * A full sweep is every suburb times every shape, fired as fast as the
 * network allows. Free-tier keys are limited per minute, so an unpaced run
 * gets a few suburbs in and then 429s its way through the rest, writing
 * partial data that looks like a complete refresh. Rent is not a figure
 * that changes while you wait, so spending a few minutes on the sweep
 * costs nothing and is the difference between free tier working and not.
 */
const PACE_MS = Number(process.env.RENT_RESEARCH_PACE_MS ?? 4_000)

/**
 * Give up on a suburb only after the quota has had time to recover.
 *
 * A 429 is a per-minute allowance refilling, not a refusal, so it is worth
 * waiting out. Each wait is long enough for a per-minute window to roll
 * over; if the daily cap is what has been hit, the retries fail too and
 * the run reports how far it got.
 */
const QUOTA_RETRIES = 2
const QUOTA_BACKOFF_MS = 65_000

/**
 * A ceiling on grounded searches per run.
 *
 * Grounding with Google Search is the metered part of this collector, and
 * the free allowance is monthly. A bug that multiplied the shape list, or
 * a run kicked off in a loop, would burn a month of it in one sitting.
 * The cap makes that a truncated run with a warning instead.
 */
const MAX_SEARCHES_PER_RUN = Number(process.env.RENT_RESEARCH_MAX_SEARCHES ?? 200)

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Whether an error is the quota refilling rather than a real fault. */
function isQuotaError(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e)
  return m.includes('429') || /quota|rate limit|RESOURCE_EXHAUSTED/i.test(m)
}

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
  let searches = 0
  let quotaExhausted = false

  const total = SUBURBS.length * SHAPES.length
  if (total > MAX_SEARCHES_PER_RUN) {
    log(`  rent research: ${total} searches wanted but the per-run cap is ${MAX_SEARCHES_PER_RUN}; the run will stop there.`)
  }
  log(`  rent research: up to ${Math.min(total, MAX_SEARCHES_PER_RUN)} grounded searches, paced at ${PACE_MS}ms.`)

  outer:
  for (const suburb of SUBURBS) {
    for (const shape of SHAPES) {
      if (searches >= MAX_SEARCHES_PER_RUN) {
        log(`  rent research: stopped at the ${MAX_SEARCHES_PER_RUN}-search cap for this run.`)
        break outer
      }

      let res
      for (let attempt = 0; ; attempt++) {
        if (searches > 0) await sleep(PACE_MS)
        searches++
        try {
          res = await gemini.chat(
            [{ role: 'user', content: prompt(suburb, shape) }],
            [],
            { googleSearch: true, maxTokens: 700 },
          )
          break
        } catch (e) {
          if (isQuotaError(e) && attempt < QUOTA_RETRIES) {
            log(`  quota reached; waiting ${Math.round(QUOTA_BACKOFF_MS / 1000)}s for it to refill`)
            await sleep(QUOTA_BACKOFF_MS)
            continue
          }
          if (isQuotaError(e)) {
            /* The allowance did not come back across two waits, so this is
               the daily cap rather than the per-minute one. Stopping keeps
               what has already been written and reports honestly; grinding
               on would just log another hundred failures. */
            log(`  rent research: quota exhausted after ${searches} searches. Stopping with what was written.`)
            quotaExhausted = true
            break outer
          }
          log(`  ${suburb.name} ${shape.bedrooms}-bed ${shape.propertyType}: request failed — ${e instanceof Error ? e.message : e}`)
          break
        }
      }
      if (!res) continue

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

  log(
    `  rent research: ${written} written, ${empty} with nothing found, ` +
    `${rejected} rejected for having no sources, ${searches} grounded searches spent` +
    (quotaExhausted ? ' (run cut short by quota — rerun to finish the remaining suburbs)' : ''),
  )
  return written
}
