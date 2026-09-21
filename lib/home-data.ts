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
import { foodBasketCost } from './calc/basket'
import { essentialsCost } from './calc/essentials'
import { adviseElectricity } from './calc/electricity'
import type { Lifestyle } from './calc/budget'

/** Five minutes, the same figure the statically-revalidated pages use. */
const TTL = 300

/** For `revalidateTag('home')`, should the TTL ever become too slow. */
const TAG = 'home'

const cached = <A extends unknown[], R>(name: string, fn: (...a: A) => Promise<R>) =>
  unstable_cache(fn, [name], { revalidate: TTL, tags: [TAG] })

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
  return r.usd > 0 ? { usd: r.usd, kwh: r.kwh } : null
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
  const key = [
    p.cityId, p.suburbId ?? '', p.adults, p.children, p.lifestyle, p.housingMonthly ?? '',
  ].join('|')

  return unstable_cache(
    async () => computeBudget(p),
    ['home:budget', key],
    { revalidate: TTL, tags: [TAG] },
  )()
}
