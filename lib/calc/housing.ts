/**
 * Housing estimates.
 *
 * Rent is the largest line in most Zimbabwean budgets and the one with the
 * weakest data, which is exactly why it gets a module rather than a branch
 * in the household model. It must always produce something — a band and a
 * grade — so that a budget never shows a confident-looking total with its
 * biggest category silently missing.
 *
 * Precedence, best first:
 *   1. What the user told us they pay.
 *   2. Community submissions for that suburb.
 *   3. Collected listings.
 *   4. An editorial reference band, labelled as such.
 */
import { db, schema } from '../db'
import { and, desc, eq, isNull, or } from 'drizzle-orm'
import { memo } from '../db/reference'
import type { Confidence, Range } from './range'
import { gradeConfidence } from './range'

export type PropertyType = 'room' | 'cottage' | 'flat' | 'house'

export type HousingQuery = {
  cityId: string
  suburbId?: string | null
  propertyType: PropertyType
  bedrooms: number
}

export type HousingEstimate = {
  range: Range
  currency: string
  confidence: Confidence
  /** editorial | listing | community | official | user */
  sourceKind: string
  observations: number
  observedAt: string | null
  basisNote: string
  /** Whether the band is for the suburb asked about or the whole city. */
  locality: 'suburb' | 'city'
  assumptions: string[]
  warnings: string[]
}

/** Rank of a source when several cover the same query. */
const SOURCE_RANK: Record<string, number> = {
  community: 5,
  listing: 4,
  official: 3,
  /* Asking rents read off real listings by a search-grounded model. Better
     than a compiled band because it is current and cites its pages; below
     a collected listing or a submission from someone who actually pays it. */
  research: 2,
  editorial: 1,
}

async function loadRanges(cityId: string): Promise<(typeof schema.housingRanges.$inferSelect)[]> {
  return db
    .select()
    .from(schema.housingRanges)
    .where(
      and(
        eq(schema.housingRanges.cityId, cityId),
        or(isNull(schema.housingRanges.validTo), isNull(schema.housingRanges.validTo)),
      ),
    )
    .orderBy(desc(schema.housingRanges.observedAt))
    .all()
}

/**
 * The best band we hold for this home.
 *
 * Falls back from the exact suburb to the city rather than returning
 * nothing: "we do not know what Kumalo costs" is far less useful than
 * "somewhere in Bulawayo's range, and we have said so".
 */
export async function estimateHousing(q: HousingQuery): Promise<HousingEstimate | null> {
  const all = await memo(`housing:${q.cityId}`, () => loadRanges(q.cityId))
  if (!all.length) return null

  const matches = all.filter((r) => r.propertyType === q.propertyType && r.bedrooms === q.bedrooms)
  if (!matches.length) return null

  const suburbRows = q.suburbId ? matches.filter((r) => r.suburbId === q.suburbId) : []
  const pool = suburbRows.length ? suburbRows : matches.filter((r) => r.suburbId == null)
  if (!pool.length) return null

  const best = pool.reduce((a, b) =>
    (SOURCE_RANK[b.sourceKind] ?? 0) > (SOURCE_RANK[a.sourceKind] ?? 0) ? b : a,
  )

  const locality: 'suburb' | 'city' = suburbRows.length ? 'suburb' : 'city'
  const spread = best.monthlyMax > 0 ? (best.monthlyMax - best.monthlyMin) / ((best.monthlyMax + best.monthlyMin) / 2) : 0

  const confidence = gradeConfidence({
    observations: best.observations,
    asOf: best.observedAt,
    spread,
    localityMatch: locality === 'suburb' ? 'exact' : 'city',
    sourceKind: best.sourceKind as never,
  })

  const warnings: string[] = []
  if (best.sourceKind === 'editorial') {
    warnings.push('Rent here is a reference band, not observed prices. It is the least certain figure in this budget.')
  }
  if (best.sourceKind === 'research') {
    warnings.push('Rent here comes from asking prices in current listings, not from rents actually paid.')
  }
  if (locality === 'city') {
    warnings.push('No suburb-level rent held, so this spans the whole city.')
  }

  return {
    range: {
      low: best.monthlyMin,
      typical: (best.monthlyMin + best.monthlyMax) / 2,
      high: best.monthlyMax,
    },
    currency: best.currency,
    confidence,
    sourceKind: best.sourceKind,
    observations: best.observations,
    observedAt: best.observedAt,
    basisNote: best.basisNote,
    locality,
    assumptions: [
      `A ${q.bedrooms}-bedroom ${q.propertyType}${locality === 'suburb' ? ' in this suburb' : ' in this city'}.`,
    ],
    warnings,
  }
}

/**
 * What a household of this shape probably needs.
 *
 * A bedroom each for the adults as a couple, then children sharing in
 * pairs. Deliberately modest: assuming a bedroom per person would inflate
 * the largest line in the budget for every family.
 */
export function suggestHome(adults: number, children: number): { propertyType: PropertyType; bedrooms: number } {
  const people = adults + children
  if (people <= 1) return { propertyType: 'flat', bedrooms: 1 }
  if (people === 2) return { propertyType: 'flat', bedrooms: 2 }

  /* One room for the adults, then children two to a room but rarely more
     — a family of four reads as a three-bedroom house, not a two. */
  const childRooms = children > 0 ? Math.ceil(children / 1.5) : 0
  const bedrooms = Math.min(4, Math.max(2, 1 + childRooms + (adults > 2 ? 1 : 0)))
  return { propertyType: 'house', bedrooms }
}

/** Suburbs of a city, for the picker. */
export async function suburbsOf(cityId: string) {
  return memo(`suburbs:${cityId}`, async () =>
    db
      .select()
      .from(schema.locations)
      .where(and(eq(schema.locations.kind, 'suburb'), eq(schema.locations.parentId, cityId)))
      .all(),
  )
}

/**
 * A city name as someone would write it, turned into the id we store it
 * under.
 *
 * Our city ids are not consistent — Harare is `harare-city` while Mutare is
 * plain `mutare` — and nothing outside this module could reasonably know
 * which is which. Rather than make every caller guess, the guessing lives
 * here once: exact id, exact name, then the id with or without the `-city`
 * suffix, then a unique prefix match. Returns null when the name is
 * genuinely not a city we hold, which is a different thing from a name we
 * failed to spell the way the database does.
 */
export async function resolveCity(input: string): Promise<{ id: string; name: string } | null> {
  const q = input.trim().toLowerCase().replace(/\s+/g, '-')
  if (!q) return null

  const cities = await memo('cities:all', async () =>
    db.select().from(schema.locations).where(eq(schema.locations.kind, 'city')).all(),
  )

  const candidates = cities.map((c) => ({ id: c.id, name: c.name }))
  const bare = (s: string) => s.toLowerCase().replace(/-city$/, '')

  return (
    candidates.find((c) => c.id.toLowerCase() === q) ??
    candidates.find((c) => c.name.toLowerCase() === input.trim().toLowerCase()) ??
    candidates.find((c) => bare(c.id) === bare(q)) ??
    (candidates.filter((c) => bare(c.id).startsWith(bare(q))).length === 1
      ? candidates.find((c) => bare(c.id).startsWith(bare(q)))!
      : null) ??
    null
  )
}

/** Every city we hold, for a tool that needs to say what is available. */
export async function allCities(): Promise<{ id: string; name: string }[]> {
  const cities = await memo('cities:all', async () =>
    db.select().from(schema.locations).where(eq(schema.locations.kind, 'city')).all(),
  )
  return cities.map((c) => ({ id: c.id, name: c.name }))
}
