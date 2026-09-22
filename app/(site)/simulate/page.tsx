import { redirect, permanentRedirect } from 'next/navigation'

/**
 * `/simulate` is now the planner's result.
 *
 * It answered a good question — change one thing, see exactly which costs
 * move — but it was reachable from precisely one place, the old builder's
 * result screen, and the builder is now a redirect. A page nothing links
 * to is not a feature, it is a maintenance cost that can quietly rot.
 *
 * The planner's result already answers the same question, from the same
 * household, in the terms the brief asks for: `computeLevers` produces
 * priced alternatives and each one states the month it would produce.
 *
 * The scenario engine itself is untouched. `lib/calc/scenario.ts` backs
 * the assistant's `simulate` tool, which is where arbitrary deltas — fuel
 * up twenty per cent, income down ten — are still answerable, in the
 * place a person would naturally ask for them.
 */

type SP = Record<string, string | string[] | undefined>

const one = (sp: SP, k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))

const RENAME: Record<string, string> = {
  locationId: 'cityId',
}

/**
 * The deltas themselves have no planner equivalent — the planner prices a
 * household, it does not apply a change to one — so they are dropped
 * rather than silently reinterpreted as answers.
 *
 * Dropped, but not in silence. Somebody following a two-year-old link
 * that said "fuel up twenty per cent" would otherwise land on a perfectly
 * ordinary plan with no fuel change in it and no way to know that the
 * thing they clicked for had been quietly discarded — a number that is
 * wrong for their question and looks right. So each one carries a name,
 * and the planner says what it could not bring across.
 */
const DELTAS: Record<string, string> = {
  rentChange: 'a change to the rent',
  fuelPriceChangePct: 'a change to the fuel price',
  electricityKwhChange: 'a change to how much power you use',
  incomeChangePct: 'a change to the income',
  adultsChange: 'a change to how many adults',
  childrenChange: 'a change to how many children',
  vehicleKmChange: 'a change to how far you drive',
  dropVehicle: 'giving up the car',
  rateBasis: 'a different exchange rate basis',
  preset: 'a saved scenario preset',
}

const LIFESTYLE: Record<string, string> = {
  lean: 'essential',
  modest: 'balanced',
  comfortable: 'premium',
}

export default async function SimulateRedirect({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const q = new URLSearchParams()

  const dropped: string[] = []

  for (const [key, raw] of Object.entries(sp)) {
    if (raw == null || key === 'step' || key === 'lifestyle') continue
    const value = Array.isArray(raw) ? raw.join(',') : raw
    if (!value) continue
    if (DELTAS[key]) { dropped.push(DELTAS[key]); continue }
    q.set(RENAME[key] ?? key, value)
  }

  const lifestyle = one(sp, 'lifestyle')
  if (lifestyle && LIFESTYLE[lifestyle]) q.set('lifestyle', LIFESTYLE[lifestyle])

  if (![...q.keys()].length && !dropped.length) permanentRedirect('/plan')

  if (dropped.length) q.set('dropped', [...new Set(dropped)].join('|'))

  q.set('step', 'result')
  redirect(`/plan?${q.toString()}`)
}
