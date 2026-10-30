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
import { dataCoverage, itemNames, officialRateTrend, priceTrend, storeTillRate } from './db/queries'
import { computeBudget, type Budget, type BudgetProfile } from './calc/budget'
import { foodBasketCost } from './calc/basket'
import { essentialsCost } from './calc/essentials'
import { householdBasket, basketView, PRESETS } from './calc/preset-baskets'
import { FAMILY_RENT } from '../data/reference-rent'
import { adviseElectricity } from './calc/electricity'
import type { Lifestyle } from './calc/budget'

/**
 * Six hours. Freshness does not come from this timer: the collector
 * workflow revalidates the `home` tag the moment new data lands. The
 * timer is only the backstop, and every expiry is a set of queries.
 */
const TTL = 21600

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
const V = 'v3'

const cached = <A extends unknown[], R>(name: string, fn: (...a: A) => Promise<R>) =>
  unstable_cache(fn, [V, name], { revalidate: TTL, tags: [TAG] })

/* ------------------------------------------------------------------ */
/* The same for every visitor                                          */
/* ------------------------------------------------------------------ */

export const homeCoverage = cached('home:coverage', async () => dataCoverage())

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

/** The family basket for the household, priced by the pack. */
export const homeEssentials = unstable_cache(
  async (adults: number, children: number) => householdBasket(adults, children),
  [V, 'home:essentials'],
  { revalidate: 6 * 60 * 60, tags: [TAG] },
)

/**
 * All five baskets, laid out by aisle, for their own pages.
 *
 * Computed together because each page's switcher shows every basket's
 * total, so one page needs all five anyway; cached once, it is five
 * pages built from one pass over the shelf.
 */
export const basketViews = unstable_cache(
  async () => (await Promise.all(PRESETS.map((p) => basketView(p.id)))).filter((v): v is NonNullable<typeof v> => v != null),
  [V, 'baskets:views'],
  { revalidate: 6 * 60 * 60, tags: [TAG] },
)

/**
 * A standard family's month: two adults and two children, fed from the
 * family basket the front page shows, running the electricity card's
 * house, and paying the reference rent.
 *
 * Built from the two figures the page has already loaded, so the sum
 * can never disagree with the cards it is the sum of. Every part is
 * shown beside the total, and the rent says where it came from, because
 * it is the one part not read off our own data.
 */
export function familyMonth(
  basket: { label: string; total: number; presetId: string } | null,
  power: { usd: number; kwh: number } | null,
) {
  if (!basket || !power) return null
  const parts = [
    { id: 'food', label: 'Food and basics', usd: basket.total, note: basket.label },
    { id: 'power', label: 'Electricity', usd: power.usd, note: `ZESA, ${Math.round(power.kwh)} kWh` },
    { id: 'rent', label: 'Rent', usd: FAMILY_RENT.monthly, note: FAMILY_RENT.short },
  ]
  return {
    total: Number(parts.reduce((s, p) => s + p.usd, 0).toFixed(2)),
    parts,
    basketId: basket.presetId,
  }
}

/**
 * What the country costs today: the rate, and a litre of fuel.
 *
 * Both are national by nature — one rate, one pump price band — which is
 * why they survived the removal of everything that pretended to be
 * local. Nothing here is derived; each figure is the latest observation
 * we hold.
 */
/** The currencies the mirror publishes, in the order they are read. */
const QUOTES = [
  { code: 'ZWG', label: 'ZiG' },
  { code: 'ZAR', label: 'ZAR' },
  { code: 'BWP', label: 'BWP' },
] as const

export const todaySnapshot = cached('home:today', async () => {
  const FUEL = ['diesel', 'petrol']

  const [names, fuelTrend, ...official] = await Promise.all([
    itemNames(FUEL),
    priceTrend(FUEL),
    ...QUOTES.map((q) => officialRateTrend(q.code)),
  ])

  const quotes = QUOTES.map((q, i) => {
    const t = official[i]
    return t ? { code: q.code, label: q.label, ...t } : null
  }).filter((q): q is NonNullable<typeof q> => q != null)

  /* The cash rate and its gap on the official one are not here.
     They are a third group on a card that was already the tallest
     thing in its column, and they are one tap away on /data/currency,
     where the five bases are set out against each other properly. */

  return {
    quotes,

    /* The latest observation, not a median.
     *
     * `groceryItemsByIds` takes the median across an item's whole
     * history and labels it with the newest date it saw — which for a
     * shelf of bread is a reasonable middle of the market, and for fuel
     * is a figure from March presented as today's pump price. It had
     * diesel at US$1.95 while the readings taken on the day said 2.08.
     * A price and the arrow beside it have to come from the same two
     * numbers, and both have to be ones we actually observed. */
    fuel: FUEL.map((id) => {
      const t = fuelTrend.get(id)
      if (!t) return null
      return {
        id,
        name: names.get(id) ?? id,
        price: t.value,
        observedAt: t.observedAt,
        previous: t.previous,
      }
    }).filter((f): f is NonNullable<typeof f> => f != null),
  }
})

/**
 * The two rates the front page converts at, and why they are two.
 *
 * A ZESA token is bought at the government's rate, because that is what
 * the utility charges at. A trolley is paid for at the till, and a till
 * runs on the shop's own rate — OK and Sai Mart at 32 against an
 * official 26.65 on the day this was written, which is a fifth more ZiG
 * for the same bread.
 *
 * Converting both at one rate would be the mistake this platform exists
 * to avoid: an official, an interbank, a cash and a till rate are four
 * different numbers and are never interchangeable. So each card names
 * the rate it used.
 */
export const conversionRates = cached('home:fx', async () => {
  const [official, till] = await Promise.all([officialRateTrend('ZWG'), storeTillRate()])

  return {
    government: official ? { rate: official.value, observedAt: official.observedAt } : null,
    store: till,
  }
})
