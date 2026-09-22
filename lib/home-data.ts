/**
 * The front page's data, cached where it is the same for everybody.
 *
 * The homepage reads a cookie, so Next renders it per request. That is
 * correct — the month on it is the reader's — but it made every visitor
 * pay for the whole page: 112 round trips to a database in another
 * building, 6,500 rows, ~1.7s warm and ~8.8s on a cold function.
 *
 * Of those 112, only the budget depends on who is reading. The city
 * rail, the movers, the shopping basket, the ZESA figure and the
 * coverage line are identical for every visitor on the planet, and they
 * are ~76 of the round trips.
 *
 * `lib/db/reference.ts` already memoises reads, but that cache lives in
 * one process's memory. On a serverless platform each cold instance
 * starts empty, and a low-traffic site is mostly cold instances — so the
 * memo was helping almost nobody. `unstable_cache` writes to Next's data
 * cache instead, which survives across invocations and instances, so the
 * first visitor after a deploy pays and nobody else does.
 *
 * The TTL matches the revalidate the rest of the site uses. The fastest
 * collector runs every six hours, so a five-minute window is two orders
 * of magnitude tighter than the data actually moves. The tag is there so
 * that an ingestion run can drop the cache with one `revalidateTag`
 * call if that ever stops being true; nothing calls it today, because
 * nothing needs to.
 */
import { unstable_cache } from 'next/cache'
import { dataCoverage, priceMovers, locations, observationCountsByLocation } from './db/queries'
import { computeBudget, type Budget, type BudgetProfile } from './calc/budget'
import { rankCitiesByCost } from './calc/cities'
import { compareCities, type CityComparison, type CompareHousehold } from './calc/compare'
import { compareSummary } from './ai/compare-summary'
import { foodBasketCost } from './calc/basket'
import { essentialsCost } from './calc/essentials'
import { essentialsBasket } from './calc/staples'
import { adviseElectricity } from './calc/electricity'
import type { Lifestyle } from './calc/budget'

/** Five minutes, the same figure the statically-revalidated pages use. */
const TTL = 300

/** For `revalidateTag('home')`, should the TTL ever become too slow. */
const TAG = 'home'

/**
 * Cache generation. Bump it when a cached value changes SHAPE.
 *
 * Next's data cache outlives a deployment — that is the whole point of
 * it, and it is why the front page is fast. It also means a deploy that
 * adds a field to a cached object keeps serving the old object, without
 * that field, for as long as the TTL says. It is not a stale price,
 * which would be merely old; it is an object the new code reads fields
 * off and gets `undefined` from, and `undefined` becomes `NaN` becomes
 * "US$NaN" on a page about money.
 *
 * That is exactly what happened when `noiseBand` was added to the city
 * comparison. The TTL is five minutes so it healed itself, but five
 * minutes of NaN after every deploy is five minutes too many. Including
 * a generation in every key means new code never reads an old shape.
 */
const V = 'v2'

const cached = <A extends unknown[], R>(name: string, fn: (...a: A) => Promise<R>) =>
  unstable_cache(fn, [V, name], { revalidate: TTL, tags: [TAG] })

/* ------------------------------------------------------------------ */
/* The same for every visitor                                          */
/* ------------------------------------------------------------------ */

export const homeCities = cached('home:cities', async () =>
  (await locations('city')).filter((c) => c.isMajor),
)

export const homeMovers = cached('home:movers', async () => priceMovers(40))

export const homeCoverage = cached('home:coverage', async () => dataCoverage())

export const homeLocalPrices = cached('home:local-prices', async () => {
  /* A Map does not survive the cache's serialisation, so it crosses as
     entries and is rebuilt by the caller. */
  const counts = await observationCountsByLocation()
  return [...counts.entries()]
})

/**
 * Food plus the cleaning basics, for the reference household.
 *
 * `essentials.total` is the NUMBER OF ITEMS in the basket, not their
 * cost — reading it as money is how the front page once came to offer a
 * family of four a month of basic needs for US$2.55.
 */
export const homeShopping = cached('home:shopping', async (adults: number, children: number) => {
  const essentials = await essentialsCost(adults, children)
  const food = await foodBasketCost(adults, children, 1)
  if (!food || !essentials) return null
  return {
    typical: food.typical + essentials.typical,
    priced: food.priced + essentials.priced,
    of: food.total + essentials.total,
    asOf: food.asOf,
    sources: [...new Set([...food.sources, ...essentials.sources].map((s) => s.name))],
  }
})

/** A typical Zimbabwean home, priced through the real tariff band by band. */
const TYPICAL_HOME = [
  { id: 'fridge' as const, hoursPerDay: 24 },
  { id: 'lights' as const, hoursPerDay: 9 },
  { id: 'tv' as const, hoursPerDay: 4 },
  { id: 'kettle' as const, hoursPerDay: 0.5 },
  { id: 'stove' as const, hoursPerDay: 1.5 },
  { id: 'iron' as const, hoursPerDay: 0.3 },
]

export const homePower = cached('home:power', async () => {
  const r = await adviseElectricity(TYPICAL_HOME, 2, 2)
  if (!(r.usd > 0)) return null

  /* The appliances come with it now, not just the total.
     A bill is an abstraction; a fridge running all day, lights on from
     six, and a kettle for half an hour is the same bill as something a
     reader can check against their own house. */
  const hours = new Map<string, number>(TYPICAL_HOME.map((a) => [a.id as string, a.hoursPerDay]))
  return {
    usd: r.usd,
    kwh: r.kwh,
    appliances: r.lines.map((l) => ({
      id: l.id,
      label: l.label,
      hoursPerDay: hours.get(l.id) ?? 0,
      kwhPerMonth: l.kwhPerMonth,
      sharePct: l.sharePct,
      savingIfOff: l.savingIfOff,
    })),
  }
})

/**
 * The city ranking, cached.
 *
 * Shared with `/compare`, which runs the same call: it is 49 round trips
 * — ten cities through the whole budget engine — and there are only nine
 * combinations of the household and tier that page offers. Exported from
 * here rather than duplicated because two callers running the same
 * expensive query under two different caches is how they drift apart.
 */
export const cityRanking = cached(
  'city-ranking',
  async (adults: number, children: number, lifestyle: Lifestyle) =>
    rankCitiesByCost({ adults, children, lifestyle }),
)

/* ------------------------------------------------------------------ */
/* The part that is about the reader                                   */
/* ------------------------------------------------------------------ */

/**
 * The month itself.
 *
 * Still cached, because "personalised" does not mean unique: the
 * demonstration has one shape, and the switcher offers four cities and
 * three households, so a handful of entries serve everyone who has not
 * told us their own rent. Somebody who has told us theirs misses the
 * cache and pays for one budget — 36 round trips, not 112.
 *
 * Keyed on the fields the engine actually reads, so two readers whose
 * situations differ only in something the budget ignores share an entry.
 */
export async function homeBudget(p: BudgetProfile): Promise<Budget> {
  return unstable_cache(
    async () => computeBudget(p),
    [V, 'home:budget', profileKey(p)],
    { revalidate: TTL, tags: [TAG] },
  )()
}

/**
 * The whole profile, canonically.
 *
 * This was a hand-written list of the fields the engine reads, which is
 * a correct key exactly until somebody adds a field — and somebody did,
 * within the hour: tenure and the user-entered water, school and health
 * lines went in, the list did not, and a household living rent-free with
 * family was served the cached budget of a tenant. Same failure as the
 * short key it replaced, one layer up.
 *
 * So nothing is listed. Every own property is sorted and serialised,
 * which means a field added to `BudgetProfile` is in the key the moment
 * it exists, with no second place to remember. Arrays that describe a
 * set rather than a sequence are sorted too, so two readers who ticked
 * the same appliances in a different order share an entry.
 */
const SET_LIKE = new Set(['appliances', 'foodItems'])

function profileKey(p: BudgetProfile): string {
  const canonical = (value: unknown, key?: string): unknown => {
    if (Array.isArray(value)) {
      const items = value.map((v) => canonical(v))
      return key && SET_LIKE.has(key)
        ? [...items].sort((a, b) => String(a).localeCompare(String(b)))
        : items
    }
    if (value && typeof value === 'object') {
      return Object.keys(value as object)
        .sort()
        .map((k) => [k, canonical((value as Record<string, unknown>)[k], k)])
    }
    /* undefined and null both mean "not answered", and JSON keeps only
       one of them, so they are folded together deliberately rather than
       by accident. */
    return value ?? null
  }

  return JSON.stringify(canonical(p))
}

/**
 * The planner's running estimate.
 *
 * Same cache, same engine, same key — the figure a reader watches move
 * as they answer is the figure they land on, because it is literally the
 * same call. Anything else is a promise the result page then breaks.
 */
export async function planBudget(p: BudgetProfile): Promise<Budget> {
  return homeBudget(p)
}

/**
 * One city set against another, cached.
 *
 * Two whole budgets — around a hundred round trips — for a choice the
 * reader makes from a short list of cities and three households, so the
 * same handful of pairings serves nearly everybody. Keyed on the pair in
 * the order asked, because A-to-B and B-to-A are the same arithmetic but
 * not the same sentence.
 */
export async function cityComparison(
  cityIdA: string,
  cityIdB: string,
  household: CompareHousehold,
): Promise<CityComparison | null> {
  /* Serialised whole rather than listed field by field, for the same
     reason `profileKey` is: a hand-written list is a correct key until
     somebody adds a field to the type and forgets this line. */
  const key = JSON.stringify([cityIdA, cityIdB, Object.entries(household).sort()])

  return unstable_cache(
    async () => compareCities(cityIdA, cityIdB, household),
    [V, 'compare:cities', key],
    { revalidate: TTL, tags: [TAG] },
  )()
}

/**
 * This month's essentials basket, curated once rather than per reader.
 *
 * The curation asks a model to choose a dozen products out of four and
 * a half thousand, which on the free endpoint can take the better part
 * of a minute. That is fine to do occasionally and unacceptable to do
 * while somebody waits for the front page, so it is cached for six
 * hours — far longer than the rest of this file, because the answer to
 * "what does a household buy" does not change between breakfast and
 * lunch even though the prices under it might.
 *
 * Prices are re-read on every cache miss, so a stale pick still shows
 * current money.
 */
export const homeEssentials = unstable_cache(
  async (adults: number, children: number) => essentialsBasket(adults, children),
  [V, 'home:essentials'],
  { revalidate: 6 * 60 * 60, tags: [TAG] },
)

/**
 * How many times a summary has come back empty for a given question.
 *
 * The number is part of the cache key, which is the point. A summary
 * that fails — the free endpoint times out, or the draft quotes a
 * figure the grounding check will not accept — must not be remembered
 * as "this comparison has no summary" for the next six hours; the
 * comparison is fine, the one attempt was not. Bumping the count moves
 * the next reader onto a fresh key, so they get a fresh attempt, while
 * a summary that did work stays cached under its stable key.
 *
 * In memory rather than in the data cache, deliberately: a deploy
 * should forget every failure and start again.
 */
const summaryAttempt = new Map<string, number>()
const ATTEMPT_CAP = 500

/**
 * The comparison's summary, cached alongside the comparison itself.
 *
 * Writing it costs a model call of up to half a minute on the free
 * endpoint. Doing that once per pair of cities is reasonable; doing it
 * once per reader is not, and the summary does not change between two
 * people asking the same question of the same figures.
 */
export async function comparisonSummary(
  cityIdA: string,
  cityIdB: string,
  household: CompareHousehold,
): Promise<{ text: string; provider: string } | null> {
  const key = JSON.stringify([cityIdA, cityIdB, Object.entries(household).sort()])
  const attempt = summaryAttempt.get(key) ?? 0

  const result = await unstable_cache(
    async () => {
      const cmp = await compareCities(cityIdA, cityIdB, household)
      if (!cmp) return null
      return compareSummary(cmp)
    },
    [V, 'compare:summary', key, String(attempt)],
    { revalidate: 6 * 60 * 60, tags: [TAG] },
  )()

  if (result) {
    summaryAttempt.delete(key)
  } else {
    if (summaryAttempt.size >= ATTEMPT_CAP) summaryAttempt.clear()
    summaryAttempt.set(key, attempt + 1)
  }
  return result
}
