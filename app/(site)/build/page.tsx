import { redirect, permanentRedirect } from 'next/navigation'

/**
 * `/build` is now `/plan`.
 *
 * There were two builders. They asked overlapping questions, they were
 * reached from different places, and — the part that actually mattered —
 * they ran different engines: this one composed
 * `computeHouseholdAffordability`, the planner composes `computeBudget`.
 * Two calculators for one question can disagree about the same
 * household, and on a platform whose whole claim is that its numbers are
 * traceable, that is not a duplicate page, it is a correctness problem.
 *
 * The planner won because it carries what this one could not: suburbs,
 * confidence grades on every line, an explicit account of what the total
 * leaves out, and the levers that say what would change it. What it was
 * missing — searching the whole catalogue for an item, and saying how
 * many phones the bundle is for — was ported across before this file
 * became a redirect, so nothing is lost by arriving here.
 *
 * The engine this page used is untouched: `lib/calc/household.ts` still
 * backs the assistant's household tool and the city pages.
 *
 * Deep links are translated rather than dropped. Someone's bookmarked
 * build — or a link shared in a WhatsApp group two years ago — lands on
 * the same household in the planner rather than on a blank first
 * question.
 */

type SP = Record<string, string | string[] | undefined>

const one = (sp: SP, k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))

/**
 * Which planner question corresponds to each builder step.
 *
 * `home` and `connect` asked for rent, internet and income, which the
 * planner asks on `adjust` rather than in the numbered run of questions.
 */
const STEP_MAP: Record<string, string> = {
  household: 'who',
  place: 'home',
  home: 'adjust',
  travel: 'travel',
  travelDetail: 'travel',
  power: 'power',
  connect: 'adjust',
  bundles: 'bundle',
  basket: 'food',
  result: 'result',
}

/** Builder parameter → planner parameter, where the names differ. */
const RENAME: Record<string, string> = {
  mobileNetwork0: 'network',
  mobileBundle0: 'bundleItemId',
}

/**
 * Parameters with no planner equivalent.
 *
 * `tenure` and `vehicleType` have no question in the planner; `q` was a
 * basket search term; the lifestyle vocabularies differ (`modest` is not
 * a planner tier), so it is translated rather than passed through.
 */
/* `locationId` joins these: the planner no longer has a place to put a
   city, because there was never a city's worth of evidence behind one. */
const DROP = new Set(['tenure', 'q', 'basketExclude', 'basketInclude', 'basketExtra', 'phoneCount0', 'lifestyle', 'locationId'])

/** The builder's three tiers, in the planner's words. */
const LIFESTYLE: Record<string, string> = {
  lean: 'essential',
  modest: 'balanced',
  comfortable: 'premium',
}

export default async function BuildRedirect({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const q = new URLSearchParams()

  for (const [key, raw] of Object.entries(sp)) {
    if (raw == null || key === 'step' || DROP.has(key)) continue
    const value = Array.isArray(raw) ? raw.join(',') : raw
    if (!value) continue
    q.set(RENAME[key] ?? key, value)
  }

  const lifestyle = one(sp, 'lifestyle')
  if (lifestyle && LIFESTYLE[lifestyle]) q.set('lifestyle', LIFESTYLE[lifestyle])

  /* An unrecognised step is someone's stale link, not a question — it
     goes to the first one rather than to a 404. */
  const step = one(sp, 'step')
  q.set('step', (step && STEP_MAP[step]) || 'home')

  const target = `/plan?${q.toString()}`

  /* A bare /build is a route that has moved, and search engines should be
     told so. A /build carrying someone's answers is a translation of
     those answers, which is a different response for every link, so it is
     not cacheable as permanent. */
  if (q.toString() === 'step=city') permanentRedirect('/plan')
  redirect(target)
}
