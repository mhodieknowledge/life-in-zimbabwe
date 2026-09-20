/**
 * What a trip costs, via Gemini with Google Search grounding.
 *
 * Fares were the last big line in a Zimbabwean month with no data behind
 * them at all. The transport model carried a hard-coded fifty cents and
 * said so honestly — "fares are not collected, change it to what you
 * actually pay" — which is better than inventing one, but it means the
 * commute in every estimate rests on a guess the reader has to correct.
 *
 * There is no fare API. Kombi fares are set on the road, and the ride
 * apps quote per trip rather than publishing a tariff. What exists is
 * news reporting, operator announcements and passengers saying what they
 * paid. That is a search problem, and the same pattern that researches
 * rent reads it.
 *
 * Like rent research, this is a COLLECTOR. It writes dated observations
 * with their citations and the deterministic engine serves them from then
 * on. The assistant still cannot state a fare the database does not hold.
 */
import { GeminiProvider } from '../../ai/providers'
import { resolveItem } from '../items'
import { writeObservation } from '../write'
import { CITIES } from '../../../data/reference'

/**
 * The ways people actually move around a Zimbabwean city.
 *
 * Each is priced per trip, because that is how every one of them is sold
 * and how a commuter counts them: two trips a day, twenty-two days.
 */
const MODES = [
  {
    id: 'kombi',
    label: 'Kombi fare',
    /* How a passenger would describe the journey, not how a planner would. */
    query: 'commuter omnibus (kombi) fare for one trip within the city',
    min: 0.2,
    max: 3,
  },
  {
    id: 'bus',
    label: 'ZUPCO bus fare',
    query: 'ZUPCO bus fare for one trip within the city',
    min: 0.2,
    max: 3,
  },
  {
    id: 'indrive',
    label: 'inDrive trip',
    query: 'typical inDrive fare for a short trip across town',
    min: 1,
    max: 30,
  },
  {
    id: 'taxi',
    label: 'Taxi trip',
    query: 'typical metered or negotiated taxi fare for a short trip across town',
    min: 1,
    max: 50,
  },
] as const

/** Cities worth asking about: the ones a commute is modelled in. */
const CITY_IDS = ['harare-city', 'bulawayo-city', 'chitungwiza', 'mutare', 'gweru', 'masvingo-city']

const PACE_MS = Number(process.env.FARE_RESEARCH_PACE_MS ?? 4_000)
const MAX_SEARCHES_PER_RUN = Number(process.env.FARE_RESEARCH_MAX_SEARCHES ?? 40)
const QUOTA_RETRIES = 2
const QUOTA_BACKOFF_MS = 65_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function isQuotaError(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e)
  return m.includes('429') || /quota|rate limit|RESOURCE_EXHAUSTED/i.test(m)
}

export type FareFinding = { low: number; high: number; typical: number | null; sources: number; note: string }

/**
 * Pull the fare out of the model's answer.
 *
 * Strict about the numbers, forgiving about the wrapper — a grounded
 * reply routinely arrives fenced or wrapped in a sentence of prose. A
 * figure outside the mode's own plausible band is discarded rather than
 * stored: a "kombi fare" of forty dollars is a misread long-distance
 * coach ticket, and one of those in the database moves every commute.
 */
export function parseFare(text: string, min: number, max: number): FareFinding | null {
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
  const low = Number(o.fare_low_usd)
  const high = Number(o.fare_high_usd)
  const typical = o.fare_typical_usd != null ? Number(o.fare_typical_usd) : null
  const sources = Number(o.sources_found ?? 0)

  if (!Number.isFinite(low) || !Number.isFinite(high)) return null
  if (high < low) return null
  if (low < min || high > max) return null
  if (sources <= 0) return null

  return {
    low,
    high,
    typical: typical != null && Number.isFinite(typical) && typical >= low && typical <= high ? typical : null,
    sources: Math.min(sources, 50),
    note: String(o.note ?? '').slice(0, 300),
  }
}

function prompt(mode: (typeof MODES)[number], cityName: string): string {
  return [
    `Search for what people are currently paying for a ${mode.query} in ${cityName}, Zimbabwe.`,
    '',
    'Use recent news reports, operator announcements, or passengers and drivers saying what they paid. Ignore long-distance and intercity fares, airport transfers, and hired-for-the-day rates.',
    'Fares are usually quoted in US dollars. If a figure is in ZiG, do not convert it — leave it out.',
    '',
    'Reply with ONLY this JSON and nothing else:',
    '{"fare_low_usd": number, "fare_high_usd": number, "fare_typical_usd": number, "sources_found": number, "note": "one short sentence on what you found"}',
    '',
    'If you cannot find at least two recent figures, reply exactly: {"sources_found": 0}',
  ].join('\n')
}

export async function collectFareResearch(log: (s: string) => void): Promise<number> {
  const gemini = new GeminiProvider()
  if (!gemini.available()) {
    log('  fare research: GEMINI_API_KEY is not set, so no fare was researched. Nothing written.')
    return 0
  }

  const today = new Date().toISOString().slice(0, 10)
  let written = 0
  let empty = 0
  let rejected = 0
  let searches = 0

  log(`  fare research: up to ${Math.min(MODES.length * CITY_IDS.length, MAX_SEARCHES_PER_RUN)} grounded searches, paced at ${PACE_MS}ms.`)

  outer:
  for (const cityId of CITY_IDS) {
    const cityName = CITIES.find((c) => c.id === cityId)?.name ?? cityId

    for (const mode of MODES) {
      if (searches >= MAX_SEARCHES_PER_RUN) {
        log(`  fare research: stopped at the ${MAX_SEARCHES_PER_RUN}-search cap for this run.`)
        break outer
      }

      let res
      for (let attempt = 0; ; attempt++) {
        if (searches > 0) await sleep(PACE_MS)
        searches++
        try {
          res = await gemini.chat(
            [{ role: 'user', content: prompt(mode, cityName) }],
            [],
            { googleSearch: true, maxTokens: 700 },
          )
          break
        } catch (e) {
          if (isQuotaError(e) && attempt < QUOTA_RETRIES) {
            /* Say what the provider actually said. A bare "quota reached"
               hides the difference between an allowance refilling and a
               key that cannot ground searches at all, and the retry then
               makes the second look like the first. */
            log(`  quota-shaped error from the model: ${e instanceof Error ? e.message : e}`)
            log(`  waiting ${Math.round(QUOTA_BACKOFF_MS / 1000)}s in case it is an allowance refilling`)
            await sleep(QUOTA_BACKOFF_MS)
            continue
          }
          if (isQuotaError(e)) {
            log(`  last error: ${e instanceof Error ? e.message : e}`)
            log(`  fare research: quota exhausted after ${searches} searches. Stopping with what was written.`)
            break outer
          }
          log(`  ${cityName} ${mode.label}: request failed — ${e instanceof Error ? e.message : e}`)
          break
        }
      }
      if (!res) continue

      const found = parseFare(res.text ?? '', mode.min, mode.max)
      if (!found) {
        if (/"sources_found"\s*:\s*0/.test(res.text ?? '')) empty++
        else rejected++
        continue
      }

      try {
        const item = await resolveItem(mode.label, 'transport', 'count')
        const r = await writeObservation({
          itemId: item.id,
          categoryId: 'transport',
          locationId: cityId,
          valueMin: found.low,
          valueMax: found.high,
          currency: 'USD',
          rawUnit: 'trip',
          rawQuantity: 1,
          canonicalUnit: item.canonicalUnit,
          quantityIsCanonical: true,
          observedUnit: 'count',
          observedAt: today,
          sourceId: 'fare-research',
          sourceKind: 'editorial',
          volatility: 'medium',
          /* Read off search results by a model, then bounds-checked and
             dated here — closest to a survey, and never 'api'. */
          method: 'survey',
          domain: 'transport',
          note: found.note || null,
        })
        if (r.written) written++
      } catch (e) {
        log(`  ${cityName} ${mode.label}: could not be written — ${e instanceof Error ? e.message : e}`)
      }
    }
  }

  log(`  fare research: ${written} written, ${empty} with nothing found, ${rejected} rejected as implausible, across ${searches} searches.`)
  return written
}
