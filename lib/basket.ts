/**
 * The shopping basket, as a thing that survives leaving the page.
 *
 * The picker lived inside one step of the planner and nowhere else. A
 * reader who found a price on /products could look at it and do nothing
 * with it — no quantity, no running total, no way to carry it into a
 * budget. The whole journey the brief describes, find a price and make
 * it part of your month, stopped at "look".
 *
 * So the basket is URL state, like every other answer on this platform:
 * shareable, bookmarkable, working without JavaScript, and readable by
 * any route that wants it. `/products` builds one, `/plan` prices one,
 * and neither owns it.
 *
 * `foodItems` is the existing planner parameter and keeps its name, so
 * every plan link already in the wild still works.
 */

export type BasketState = {
  /** Item ids, in the order they were added. */
  items: string[]
  /** Quantities the shopper set, by item id. Absent means "derive it". */
  quantities: Record<string, number>
}

export const BASKET_PARAM = 'foodItems'
const QTY_PREFIX = 'q_'

type SP = Record<string, string | string[] | undefined>

const first = (sp: SP, k: string): string | undefined => {
  const v = sp[k]
  return Array.isArray(v) ? v[0] : v
}

/**
 * Read a basket off a query string.
 *
 * Absent and empty are different answers and stay different: never
 * having reached the picker means "use the standard basket", while
 * clearing it means "I buy none of this", and collapsing the two is how
 * a reader's deliberate empty basket silently becomes sixteen staples
 * they did not choose.
 */
export function readBasket(sp: SP): BasketState | null {
  const raw = sp[BASKET_PARAM]
  if (raw === undefined) return null

  const list = (Array.isArray(raw) ? raw : [raw])
    .flatMap((s) => String(s).split(','))
    .map((s) => s.trim())
    .filter(Boolean)

  const quantities: Record<string, number> = {}
  for (const [key, value] of Object.entries(sp)) {
    if (!key.startsWith(QTY_PREFIX)) continue
    const id = key.slice(QTY_PREFIX.length)
    const n = Number(Array.isArray(value) ? value[0] : value)
    /* A quantity for something not in the basket is stale query junk,
       and a non-positive one is not a quantity. */
    if (Number.isFinite(n) && n > 0 && list.includes(id)) quantities[id] = n
  }

  return { items: [...new Set(list)], quantities }
}

/** The basket as query parameters, for building a link to another route. */
export function basketParams(basket: BasketState): URLSearchParams {
  const q = new URLSearchParams()
  q.set(BASKET_PARAM, basket.items.join(','))
  for (const [id, n] of Object.entries(basket.quantities)) {
    if (basket.items.includes(id)) q.set(`${QTY_PREFIX}${id}`, String(n))
  }
  return q
}

/** With one item added or removed, for the tick on a product tile. */
export function toggled(basket: BasketState | null, itemId: string): BasketState {
  const current = basket ?? { items: [], quantities: {} }
  if (current.items.includes(itemId)) {
    const { [itemId]: _dropped, ...rest } = current.quantities
    return { items: current.items.filter((i) => i !== itemId), quantities: rest }
  }
  return { ...current, items: [...current.items, itemId] }
}

/**
 * Where this basket continues, as a budget.
 *
 * It lands on the planner's result rather than its first question: the
 * reader has already done the work of choosing, and asking them to walk
 * nine steps to see what it costs is how a handoff becomes a dead end.
 */
export function basketToPlanHref(
  basket: BasketState,
  extra: Record<string, string | undefined> = {},
): string {
  const q = basketParams(basket)
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v)
  q.set('step', 'result')
  return `/plan?${q.toString()}`
}

/** The same basket, back on the shelf it was built from. */
export function basketToProductsHref(
  basket: BasketState,
  extra: Record<string, string | undefined> = {},
): string {
  const q = basketParams(basket)
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v)
  const s = q.toString()
  return s ? `/products?${s}` : '/products'
}
