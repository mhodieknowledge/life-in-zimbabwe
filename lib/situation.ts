/**
 * What we remember about the person reading.
 *
 * The planner already keeps a whole plan in the URL, which is the right
 * place for it: a plan is shareable, bookmarkable and needs no account.
 * But the front page has no URL to read from, and "tell us about your
 * life" is worth nothing if the answer is gone by the time you scroll
 * back to the top.
 *
 * So this is the smallest thing that closes the loop: four fields in one
 * cookie, written by the planner when it produces a result, read by the
 * homepage when it renders. No store, no context, no provider — the
 * existing architecture already carries the state, this only lets one
 * page recall where the last one got to.
 *
 * Nothing here is a secret, so the cookie is readable by the page that
 * writes it. Parsing is total: anything malformed is treated as absent
 * rather than throwing, because a broken cookie must not break a render.
 */
import type { BudgetProfile, Lifestyle } from './calc/budget'

export const SITUATION_COOKIE = 'liz-situation'

/** A year. Long enough to be useful, short enough not to be creepy. */
export const SITUATION_MAX_AGE = 60 * 60 * 24 * 365

export type Situation = {
  cityId: string
  suburbId: string | null
  adults: number
  children: number
  lifestyle: Lifestyle
  /** Rent the reader told us they actually pay, where they did. */
  housingMonthly: number | null
}

const LIFESTYLES = new Set<Lifestyle>(['essential', 'balanced', 'premium'])

function clampInt(v: unknown, min: number, max: number): number | null {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n >= min && n <= max ? n : null
}

/**
 * `cityId|suburbId|adults|children|lifestyle|housingMonthly`.
 *
 * A pipe-separated string rather than JSON so it survives a round trip
 * through a cookie without encoding, and so a human reading their own
 * cookie jar can see exactly what we kept.
 */
export function encodeSituation(s: Situation): string {
  return [
    s.cityId,
    s.suburbId ?? '',
    s.adults,
    s.children,
    s.lifestyle,
    s.housingMonthly ?? '',
  ].join('|')
}

export function parseSituation(raw: string | undefined | null): Situation | null {
  if (!raw) return null
  const [cityId, suburbId, adults, children, lifestyle, housing] = raw.split('|')

  /* A city id we do not recognise is checked against the database by the
     caller; the shape check here only rejects obvious junk. */
  if (!cityId || !/^[a-z0-9-]{2,64}$/.test(cityId)) return null

  const a = clampInt(adults, 1, 12)
  const c = clampInt(children, 0, 12)
  if (a == null || c == null) return null
  if (!LIFESTYLES.has(lifestyle as Lifestyle)) return null

  const rent = Number(housing)

  return {
    cityId,
    suburbId: suburbId && /^[a-z0-9-]{2,64}$/.test(suburbId) ? suburbId : null,
    adults: a,
    children: c,
    lifestyle: lifestyle as Lifestyle,
    housingMonthly: Number.isFinite(rent) && rent > 0 && rent < 1_000_000 ? rent : null,
  }
}

/** The subset of a plan worth remembering. */
export function situationFrom(p: BudgetProfile): Situation {
  return {
    cityId: p.cityId,
    suburbId: p.suburbId ?? null,
    adults: p.adults,
    children: p.children,
    lifestyle: p.lifestyle,
    housingMonthly: p.housingMonthly ?? null,
  }
}

/** Feed a remembered situation straight back into the budget engine. */
export function budgetProfileFor(s: Situation): BudgetProfile {
  return {
    cityId: s.cityId,
    suburbId: s.suburbId,
    adults: s.adults,
    children: s.children,
    lifestyle: s.lifestyle,
    ...(s.housingMonthly != null ? { housingMonthly: s.housingMonthly } : {}),
  }
}

/** Where "see your full picture" should land, with the plan pre-filled. */
export function planHref(s: Situation, step = 'result'): string {
  const q = new URLSearchParams({
    cityId: s.cityId,
    adults: String(s.adults),
    children: String(s.children),
    lifestyle: s.lifestyle,
    step,
  })
  if (s.suburbId) q.set('suburbId', s.suburbId)
  if (s.housingMonthly != null) q.set('housingMonthly', String(s.housingMonthly))
  return `/plan?${q.toString()}`
}

/** "2 adults · 2 children". */
export function householdLine(adults: number, children: number): string {
  const a = `${adults} adult${adults === 1 ? '' : 's'}`
  if (!children) return a
  return `${a} · ${children} child${children === 1 ? '' : 'ren'}`
}
