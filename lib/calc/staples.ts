/**
 * This month's essentials basket.
 *
 * The front page used to show a fixed sixteen-entry basket: a number,
 * a sentence listing the contents, and no way to see a single actual
 * product or price behind it. The reader was asked to take US$186 on
 * faith.
 *
 * The shelf underneath is four and a half thousand branded till-lines,
 * alphabetical, and picking the dozen things a Zimbabwean household
 * really buys out of that is a judgement, not a rule. Sorting by name
 * files AIR SCENTS LEMON ZEST under produce; sorting by observation
 * count gives whatever the collector happened to see most. So a model
 * picks, and this module is built so that the picking is the *only*
 * thing it does.
 *
 * The contract, which is the whole point:
 *
 *   The model receives a list of ids and names we already hold prices
 *   for. It returns ids. Anything it returns that is not in the list it
 *   was given is dropped without comment. It never sees a price, never
 *   supplies one, and cannot introduce a product that does not exist.
 *
 * Every figure on the finished card therefore comes from the same price
 * query as the rest of the platform. If the model is unreachable — the
 * free endpoint often is — a deterministic pick runs instead and the
 * basket still appears.
 */
import { pooledProducts, type PooledProduct } from '../db/queries'
import { aisleFor, type AisleId } from '../taxonomy/aisles'
import { pickedBasketCost, type PickedBasket } from './basket-pick'
import { availableProviders } from '../ai/providers'

/**
 * The shape of a month's shopping.
 *
 * Food first, then the bathroom and laundry things that are not food
 * and are not optional. The counts are what a basket needs to look like
 * a real trolley rather than a list of groceries with a bar of soap
 * added as an afterthought.
 */
const WANTED: { aisle: AisleId; take: number; hint: string }[] = [
  { aisle: 'staples', take: 3, hint: 'mealie meal, bread, rice, flour, sugar, salt' },
  { aisle: 'produce', take: 2, hint: 'fresh vegetables and fruit a household buys weekly' },
  { aisle: 'meat', take: 1, hint: 'chicken or another everyday protein' },
  { aisle: 'dairy', take: 2, hint: 'milk, eggs' },
  { aisle: 'cooking', take: 1, hint: 'cooking oil' },
  { aisle: 'cleaning', take: 2, hint: 'washing powder, dish liquid, bar soap for laundry' },
  { aisle: 'personal', take: 2, hint: 'bath soap, toothpaste — bathroom basics' },
]

/** How many candidates per aisle the model is shown. */
const POOL_PER_AISLE = 40

/** How long a model gets to choose before the rule takes over. */
const MODEL_BUDGET_MS = 12_000

export type StapleLine = {
  itemId: string
  name: string
  aisle: AisleId
  quantity: number
  unit: 'kg' | 'l' | 'count'
  unitPrice: number
  monthly: number
}

export type StaplesBasket = {
  lines: StapleLine[]
  total: number
  /** Whether a model chose the contents, or the fallback rule did. */
  curator: 'model' | 'rule'
  observations: number
  asOf: string | null
  sources: { id: string; name: string }[]
  /** Chosen items we could not price, named rather than dropped. */
  unpriced: string[]
  adults: number
  children: number
}

/* ------------------------------------------------------------------ */
/* Candidates                                                          */
/* ------------------------------------------------------------------ */

/**
 * What an essential looks like, by name.
 *
 * A required match, not a score. The first version scored this and let
 * anything unmatched through on tie-breaks, which is how CASHEW SALTED
 * and BEEFEATER reached a household essentials basket — brand names
 * carry no category, so a blocklist of words like "gin" never sees
 * them. Requiring a positive match inverts the default: an item that
 * looks like nothing a household buys every month is not an essential,
 * and we do not have to have predicted it by name to keep it out.
 */
const EVERYDAY: Record<AisleId, string[]> = {
  staples: ['mealie', 'maize meal', 'roller meal', 'bread', 'rice', 'flour', 'sugar', 'salt', 'samp', 'oats', 'macaroni', 'spaghetti', 'pasta', 'cereal', 'porridge'],
  produce: ['tomato', 'onion', 'potato', 'cabbage', 'covo', 'rape', 'carrot', 'butternut', 'banana', 'apple', 'orange', 'spinach', 'beans', 'pea', 'pumpkin'],
  meat: ['chicken', 'beef', 'mince', 'kapenta', 'matemba', 'pork', 'sausage', 'drumstick', 'gizzard', 'offal'],
  dairy: ['milk', 'egg', 'margarine', 'butter', 'cheese', 'yoghurt', 'sour milk', 'maheu'],
  cooking: ['cooking oil', 'sunflower oil', 'vegetable oil', 'salt', 'peanut butter'],
  cleaning: ['washing powder', 'bar soap', 'green bar', 'laundry', 'dish', 'bleach', 'jik'],
  personal: ['bath soap', 'toothpaste', 'petroleum jelly', 'toilet roll', 'sanitary', 'vaseline'],
  tinned: [], drinks: [], household: [], other: [],
}

/**
 * What a household essential can plausibly cost, per unit, in USD.
 *
 * The second reason the first basket came to US$1,596: nothing checked
 * whether a unit price made sense for a staple. Bio-Oil at US$115 a
 * litre and cashews at US$77 a kilogram are real prices for real
 * products and belong on the shelf; multiplied by the quantity a
 * household gets through of *mealie meal* they are nonsense. An
 * essentials basket has a price envelope and these are outside it.
 */
const PLAUSIBLE: Record<'kg' | 'l' | 'count', { min: number; max: number }> = {
  kg: { min: 0.1, max: 15 },
  l: { min: 0.3, max: 25 },
  count: { min: 0.05, max: 20 },
}

function unitOf(raw: string | null): 'kg' | 'l' | 'count' {
  return raw === 'kg' || raw === 'l' ? raw : 'count'
}

/** Prepared and deli lines that carry a staple's name without being one. */
const PREPARED = /\b(boiled|fried|roast|cooked|grilled|sandwich|salad|pie|burger|platter|cane)\b/i

/**
 * Which everyday thing this product is, or null if it is none of them.
 *
 * Matched on word boundaries, because "sugar" inside "Sugarcane" is a
 * different plant and the first pass put a stalk of it in the basket
 * as the household's sugar.
 */
function everydayKind(p: PooledProduct, aisle: AisleId): string | null {
  const words = EVERYDAY[aisle]
  if (!words.length) return null

  const name = p.name.toLowerCase()
  if (PREPARED.test(name)) return null

  const hit = words.find((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(name))
  if (!hit) return null

  const env = PLAUSIBLE[unitOf(p.unit)]
  if (p.median < env.min || p.median > env.max) return null

  return hit
}

/** Among things that qualify, the plainest and best-observed first. */
function plainness(p: PooledProduct): number {
  const words = p.name.trim().split(/\s+/).length
  return Math.max(0, 6 - words) + Math.min(3, p.sources)
}

/** What each candidate id turned out to be, for setting its quantity. */
const KIND = new Map<string, { kind: string; aisle: AisleId }>()

async function candidates(): Promise<Map<AisleId, PooledProduct[]>> {
  KIND.clear()
  const { products } = await pooledProducts({ pageSize: 100000 })
  const byAisle = new Map<AisleId, PooledProduct[]>()

  for (const p of products) {
    if (!(p.median > 0)) continue
    const aisle = aisleFor(p.name)
    if (!WANTED.some((w) => w.aisle === aisle)) continue
    const list = byAisle.get(aisle)
    if (list) list.push(p)
    else byAisle.set(aisle, [p])
  }

  for (const [aisle, list] of byAisle) {
    byAisle.set(
      aisle,
      list
        .map((p) => ({ p, kind: everydayKind(p, aisle) }))
        .filter((x): x is { p: PooledProduct; kind: string } => x.kind != null)
        .sort((a, b) => plainness(b.p) - plainness(a.p) || a.p.median - b.p.median)
        /* One product per kind of thing. Two loaves of bread and two
           washing powders is not a basket with more in it, it is the
           same basket with a gap where the eggs should be. */
        .filter((x, i, all) => all.findIndex((y) => y.kind === x.kind) === i)
        .slice(0, POOL_PER_AISLE)
        .map((x) => {
          KIND.set(x.p.id, { kind: x.kind, aisle })
          return x.p
        }),
    )
  }
  /* An aisle we cannot fill honestly is left out rather than filled
     with the nearest thing. */
  for (const [aisle, list] of [...byAisle]) if (!list.length) byAisle.delete(aisle)
  return byAisle
}

/**
 * How much of each thing a household of four gets through in a month.
 *
 * The shared basket pricer scales by aisle and unit, which is right for
 * a generic staple and wrong for everything bought in small amounts: it
 * gave a family 12.8 kilograms of salt, because salt is a staple sold
 * by the kilogram and so is mealie meal. A quantity nobody would
 * recognise makes the total wrong and, worse, makes the card look
 * invented.
 *
 * So the essentials basket sets its own quantities, by what the thing
 * actually is. These are assumptions about a household, not
 * observations, and the card says so — but they are assumptions a
 * Zimbabwean shopper would recognise, which the aisle default was not.
 */
const PER_MONTH: Record<string, number> = {
  /* staples */
  mealie: 20, 'maize meal': 20, 'roller meal': 20, bread: 25, rice: 5,
  flour: 3, sugar: 3, salt: 0.5, samp: 2, oats: 1.5,
  macaroni: 2, spaghetti: 2, pasta: 2, cereal: 1.5, porridge: 2,
  /* produce */
  tomato: 4, onion: 3, potato: 6, cabbage: 4, covo: 4, rape: 4, carrot: 2,
  butternut: 3, banana: 4, apple: 3, orange: 3, spinach: 3, beans: 2,
  pea: 2, pumpkin: 3,
  /* protein */
  chicken: 6, beef: 4, mince: 4, kapenta: 1, matemba: 1, pork: 2,
  sausage: 2, drumstick: 4, gizzard: 2, offal: 2,
  /* dairy */
  milk: 20, egg: 30, margarine: 1, butter: 0.5, cheese: 0.5, yoghurt: 4,
  'sour milk': 4, maheu: 8,
  /* cooking */
  'cooking oil': 4, 'sunflower oil': 4, 'vegetable oil': 4, 'peanut butter': 1,
  /* cleaning — a second adult does not double the washing powder, so
     these stay flat rather than scaling with the household. */
  'washing powder': 3, 'bar soap': 4, 'green bar': 4, laundry: 3,
  dish: 2, bleach: 1, jik: 1,
  /* bathroom */
  'bath soap': 6, toothpaste: 0.3, 'petroleum jelly': 0.5,
  'toilet roll': 12, sanitary: 20, vaseline: 0.5,
}

/** Aisles whose quantities scale with mouths rather than staying flat. */
const SCALES_WITH_PEOPLE = new Set<AisleId>(['staples', 'produce', 'meat', 'dairy', 'cooking'])

/* ------------------------------------------------------------------ */
/* Choosing                                                            */
/* ------------------------------------------------------------------ */

const PROMPT = `You are choosing this month's essentials basket for a Zimbabwean household of two adults and two children, for a cost-of-living website.

Pick the products a real household in Harare or Bulawayo would put in their trolley every month. Prefer the plain, generic version of a thing over a flavour, a promotion pack or an imported brand. Do not pick luxuries, alcohol, confectionery, cosmetics or kitchen hardware. Avoid picking two products that are the same thing.

You will be given candidates grouped by aisle. Choose exactly the number asked for in each aisle.

Reply with ONLY a JSON object, no prose and no code fence:
{"picks":["id-one","id-two"]}

Use ids exactly as given. Any id not in the list is discarded.`

function buildUserMessage(pool: Map<AisleId, PooledProduct[]>): string {
  const parts: string[] = []
  for (const w of WANTED) {
    const list = pool.get(w.aisle) ?? []
    if (!list.length) continue
    parts.push(
      `## ${w.aisle} — choose ${w.take} (${w.hint})\n` +
        list.map((p) => `${p.id} :: ${p.name}${p.unit ? ` (per ${p.unit})` : ''}`).join('\n'),
    )
  }
  return parts.join('\n\n')
}

/**
 * Ask a model to choose, and believe none of it without checking.
 *
 * Returns ids that exist in the pool, in pool order, or null when the
 * model is unreachable or answers with something unusable. Null is a
 * normal outcome, not an error: the free endpoint this runs against is
 * unreliable by design and the caller has a rule to fall back on.
 */
async function modelPicks(pool: Map<AisleId, PooledProduct[]>): Promise<string[] | null> {
  const providers = availableProviders()
  if (!providers.length) return null

  const allowed = new Set([...pool.values()].flat().map((p) => p.id))

  for (const provider of providers) {
    try {
      /* Bounded, because the free endpoint is allowed to be slow and a
         front page is not. Forty-two seconds of a model deciding
         between two brands of washing powder is worse than the rule
         answering instantly — the two baskets are barely different and
         only one of them is on screen when the reader arrives. */
      const res = await Promise.race([
        provider.chat(
          [
            { role: 'system', content: PROMPT },
            { role: 'user', content: buildUserMessage(pool) },
          ],
          [],
          { maxTokens: 900 },
        ),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('curation timed out')), MODEL_BUDGET_MS),
        ),
      ])

      const match = res.text.match(/\{[\s\S]*\}/)
      if (!match) continue

      const parsed = JSON.parse(match[0]) as { picks?: unknown }
      if (!Array.isArray(parsed.picks)) continue

      /* Only ids we offered. A model that invents "mealie-meal-10kg"
         because it sounds right must not be able to put it on the page. */
      const picks = parsed.picks
        .filter((x): x is string => typeof x === 'string')
        .filter((id) => allowed.has(id))

      if (picks.length >= 6) return [...new Set(picks)]
    } catch {
      /* Next provider. An unreachable model is not a broken basket. */
    }
  }
  return null
}

/** The same job done by a rule, for when no model answers. */
function rulePicks(pool: Map<AisleId, PooledProduct[]>): string[] {
  const out: string[] = []
  for (const w of WANTED) {
    const list = pool.get(w.aisle) ?? []
    out.push(...list.slice(0, w.take).map((p) => p.id))
  }
  return out
}

/* ------------------------------------------------------------------ */
/* Pricing                                                             */
/* ------------------------------------------------------------------ */

/**
 * The basket, chosen and then priced.
 *
 * Pricing is the platform's ordinary path — the same `pickedBasketCost`
 * the planner and the shelf use — so this card cannot disagree with a
 * budget built from the same items.
 */
export async function essentialsBasket(adults = 2, children = 2): Promise<StaplesBasket | null> {
  const pool = await candidates()
  if (!pool.size) return null

  const chosen = await modelPicks(pool)
  const ids = chosen ?? rulePicks(pool)
  if (!ids.length) return null

  const byId = new Map([...pool.values()].flat().map((p) => [p.id, p]))
  const items = ids
    .map((id) => byId.get(id))
    .filter((p): p is PooledProduct => !!p)
    .map((p) => ({ itemId: p.id, name: p.name, unit: p.unit }))

  /* Quantities by what the thing is, scaled by the household where
     that makes sense. Fed through the pricer's existing override, so
     this basket and a planner basket of the same items agree. */
  const people = Math.max(1, adults + children)
  const eaters = adults + children * 0.6
  const quantities: Record<string, number> = {}
  for (const it of items) {
    const meta = KIND.get(it.itemId)
    const base = meta ? PER_MONTH[meta.kind] : undefined
    if (base == null || !meta) continue
    const scale = SCALES_WITH_PEOPLE.has(meta.aisle) ? eaters / 3.2 : Math.min(1.5, people / 4 + 0.5)
    quantities[it.itemId] = Number((base * scale).toFixed(2))
  }

  const priced: PickedBasket | null = await pickedBasketCost(items, adults, children, 'USD', quantities)
  if (!priced) return null

  return {
    lines: priced.lines.map((l) => ({
      itemId: l.itemId,
      name: l.name,
      aisle: l.aisle,
      quantity: l.quantity,
      unit: l.unit,
      unitPrice: l.unitPrice,
      monthly: l.monthly,
    })),
    total: priced.typical,
    curator: chosen ? 'model' : 'rule',
    observations: priced.observations,
    asOf: priced.asOf,
    sources: priced.sources.map((s) => ({ id: s.id, name: s.name })),
    unpriced: priced.unpriced,
    adults,
    children,
  }
}
