/**
 * Mobile data bundles.
 *
 * People know which network they are on and roughly how much data they get
 * through. They rarely know what that adds up to in a month. This maps a
 * chosen data volume onto a bundle actually observed that covers it, and
 * names the bundle, so the figure can be traced to a real offer rather than
 * an average nobody is charged.
 *
 * Only Econet bundles are currently collected. Other networks are offered
 * as a choice but priced from the Econet ladder, and say so.
 */
import { db, schema } from '../db'
import { memo } from '../db/reference'
import { and, eq, gte, isNull, sql } from 'drizzle-orm'
import type { SourceRef } from './types'

export type Network = 'econet' | 'netone' | 'telecel' | 'other'

export const NETWORKS: { id: Network; label: string }[] = [
  { id: 'econet', label: 'Econet' },
  { id: 'netone', label: 'NetOne' },
  { id: 'telecel', label: 'Telecel' },
  { id: 'other', label: 'Other' },
]

export type Bundle = {
  itemId: string
  name: string
  gb: number
  price: number
  currency: string
  observedAt: string
}

/** Data volume tiers, in the terms a user thinks in. */
export const DATA_TIERS = [
  { id: 'light', label: 'Just WhatsApp', gb: 1, hint: 'Messaging, a little browsing' },
  { id: 'moderate', label: 'About 5 GB', gb: 5, hint: 'Browsing and social media' },
  { id: 'heavy', label: 'About 10 GB', gb: 10, hint: 'Video and streaming' },
  { id: 'very-heavy', label: '20 GB or more', gb: 20, hint: 'Heavy streaming, working online' },
] as const

export type DataTier = (typeof DATA_TIERS)[number]['id']
export const DATA_TIER_MAP = new Map(DATA_TIERS.map((t) => [t.id, t]))

/**
 * Pull the data volume out of a bundle name.
 *
 * Names carry the size as "10GB", "1500MB" or "3000MB". A name with no
 * volume is not a data bundle and is rejected, which also filters out voice,
 * SMS, ringtones and line rental.
 */
export function parseGb(name: string): number | null {
  const gb = name.match(/(\d+(?:\.\d+)?)\s*GB/i)
  if (gb) return Number(gb[1])
  const mb = name.match(/(\d+(?:\.\d+)?)\s*MB/i)
  if (mb) return Number(mb[1]) / 1024
  return null
}

/**
 * A bundle priced above this in USD is a collection error, not an offer —
 * several rows carry a ZiG figure under a USD label. Including them would
 * put a $717 "bundle" in front of the user.
 */
const MAX_CREDIBLE_USD = 100

async function loadBundles(): Promise<Bundle[]> {
  const rows = await db
    .select({
      itemId: schema.items.id,
      name: schema.items.canonicalName,
      price: schema.priceObservations.valueMin,
      currency: schema.priceObservations.currency,
      observedAt: schema.priceObservations.observedAt,
    })
    .from(schema.priceObservations)
    .innerJoin(schema.items, eq(schema.items.id, schema.priceObservations.itemId))
    .where(
      and(
        eq(schema.items.categoryId, 'mobile'),
        isNull(schema.priceObservations.supersededBy),
        gte(schema.priceObservations.observedAt, '2024-04-01'),
        sql`${schema.priceObservations.valueMin} > 0`,
      ),
    )
    .all()

  const out: Bundle[] = []
  for (const r of rows) {
    const gb = parseGb(r.name)
    if (gb == null || gb <= 0) continue
    if (r.currency === 'USD' && r.price > MAX_CREDIBLE_USD) continue
    out.push({ itemId: r.itemId, name: r.name, gb, price: r.price, currency: r.currency, observedAt: r.observedAt })
  }
  return out
}

export async function mobileBundles(): Promise<Bundle[]> {
  return memo('mobile:bundles', loadBundles)
}

/**
 * The bundles to put in front of someone, for a given network.
 *
 * Several rows are the same offer with a bolt-on attached — 10 GB at $13,
 * at $17 "+ 250 Mins", at $18 "+ 300 Mins + 300 SMS". All three are real and
 * all three are kept, because the minutes are what someone is choosing
 * between; only exact size-and-price duplicates collapse.
 *
 * Every network returns the Econet ladder, because Econet is the only
 * network whose bundles are collected. The caller says so rather than
 * implying these are NetOne's prices.
 */
export async function bundlesForNetwork(network: Network, currency = 'USD'): Promise<Bundle[]> {
  const all = (await mobileBundles()).filter((b) => b.currency === currency)
  const seen = new Map<string, Bundle>()
  for (const b of [...all].sort((x, y) => x.name.length - y.name.length)) {
    const key = `${b.gb}|${b.price}`
    if (!seen.has(key)) seen.set(key, b)
  }
  return [...seen.values()].sort((x, y) => x.gb - y.gb || x.price - y.price)
}

/** Whether we hold this network's own prices, or are showing Econet's. */
export function hasOwnPrices(network: Network): boolean {
  return network === 'econet'
}

/**
 * The bundle a shopper would actually buy for `gb` of data.
 *
 * Closest fit first, then cheapest at that size — not simply the cheapest
 * bundle that covers the volume. The source does not record how long a
 * bundle lasts, so a short-validity promotion sits in the same list as a
 * monthly one; going straight for the cheapest would pick a one-day 1.17 GB
 * offer at $1 over the monthly 1 GB at $4 and understate every bill.
 * Matching the size first keeps those promotions out unless they are the
 * closest fit for what was asked.
 *
 * Falls back to the largest bundle held when nothing reaches the requested
 * volume, so a 20 GB request against a thin dataset returns the biggest real
 * offer rather than nothing.
 */
export function pickBundle(bundles: Bundle[], gb: number): Bundle | null {
  if (!bundles.length) return null
  const covering = bundles.filter((b) => b.gb >= gb)
  if (!covering.length) {
    return bundles.reduce((best, b) => (b.gb > best.gb ? b : best))
  }
  const closest = covering.reduce((best, b) => (b.gb < best.gb ? b : best)).gb
  return covering
    .filter((b) => b.gb === closest)
    .reduce((best, b) => (b.price < best.price ? b : best))
}

/**
 * One person's phone.
 *
 * `bundleItemId` is the item id of a real bundle. Links made before the
 * builder showed real bundles carry a tier id here instead; those still
 * resolve, through pickBundle, so old estimates keep working.
 */
export type MobilePerson = { network: Network; bundleItemId: string }

export type MobileEstimate = {
  total: number
  currency: string
  people: { network: Network; bundleItemId: string; bundle: Bundle | null }[]
  observedAt: string | null
  sources: SourceRef[]
  assumptions: string[]
  warnings: string[]
}

/** Monthly mobile cost for everyone in the household who has a phone. */
export async function computeMobile(people: MobilePerson[], currency = 'USD'): Promise<MobileEstimate> {
  const bundles = (await mobileBundles()).filter((b) => b.currency === currency)
  const byId = new Map(bundles.map((b) => [b.itemId, b]))

  const resolved = people.map((p) => {
    const tier = DATA_TIER_MAP.get(p.bundleItemId as DataTier)
    // A tier id means an older link, from before real bundles were shown.
    const bundle = tier ? pickBundle(bundles, tier.gb) : byId.get(p.bundleItemId) ?? null
    return { ...p, bundle }
  })

  const total = resolved.reduce((a, r) => a + (r.bundle?.price ?? 0), 0)
  const dates = resolved.map((r) => r.bundle?.observedAt).filter((d): d is string => !!d).sort()

  const warnings: string[] = []
  if (resolved.some((r) => !r.bundle)) {
    warnings.push('No current bundle price is held for part of this household, so mobile cost is understated.')
  }
  if (resolved.some((r) => !hasOwnPrices(r.network) && r.bundle)) {
    warnings.push('Only Econet bundle prices are collected. Other networks are priced from the Econet ladder.')
  }

  const src = await db.select().from(schema.sources).where(eq(schema.sources.id, 'zimpricecheck')).get()

  return {
    total: Number(total.toFixed(2)),
    currency,
    people: resolved,
    observedAt: dates.length ? dates[dates.length - 1] : null,
    sources: src ? [{ id: src.id, name: src.name, url: src.homepageUrl, kind: src.kind }] : [],
    assumptions: [
      'Each person is priced at the bundle they chose.',
      'Bundle validity is not recorded in the source, so these are treated as monthly purchases.',
    ],
    warnings,
  }
}

/**
 * URL encoding: `econet:private-wifi-10gb,netone:data-1gb`.
 *
 * Bundle ids contain hyphens but never a colon or a comma, so the split is
 * unambiguous. An unknown id is kept rather than dropped — it resolves to
 * "no bundle held" downstream, which is reported, instead of the person
 * silently vanishing from the household.
 */
export function parseMobilePeople(raw: string | undefined): MobilePerson[] | null {
  if (raw == null) return null
  if (raw === '') return []
  const out: MobilePerson[] = []
  for (const part of raw.split(',')) {
    const i = part.indexOf(':')
    if (i < 0) continue
    const network = NETWORKS.find((n) => n.id === part.slice(0, i))?.id
    const bundleItemId = part.slice(i + 1)
    if (network && bundleItemId) out.push({ network, bundleItemId })
  }
  return out
}

export function encodeMobilePeople(people: MobilePerson[]): string {
  return people.map((p) => `${p.network}:${p.bundleItemId}`).join(',')
}
