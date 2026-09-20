/**
 * What would actually change this number.
 *
 * A total on its own is a fact, not intelligence. What makes it useful is
 * knowing which of your choices moves it most, and by how much — the
 * difference between "your life costs $1,390" and "your suburb is worth
 * $220 a month to you, and the car is worth $90".
 *
 * Every lever is priced by re-running the same engine with one input
 * changed. Nothing is asserted: if swapping the car for a kombi does not
 * save anything, the lever does not appear.
 */
import { computeBudget, type Budget, type BudgetProfile } from './budget'
import { estimateHousing, suburbsOf, suggestHome } from './housing'
import { locations } from '../db/queries'
import type { Range } from './range'

export type Lever = {
  id: string
  /** What the reader would do. */
  label: string
  /** What it saves (positive) or costs (negative), per month. */
  saving: number
  /** The whole-budget range under this change. */
  range: Range
  /** Where tapping it takes them. */
  href: string
}

/** A profile as query parameters, so a lever links to a real plan. */
function toQuery(p: BudgetProfile, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams()
  q.set('cityId', p.cityId)
  if (p.suburbId) q.set('suburbId', p.suburbId)
  q.set('adults', String(p.adults))
  q.set('children', String(p.children))
  q.set('lifestyle', p.lifestyle)
  if (p.appliances) q.set('appliances', p.appliances.join(','))
  if (p.transportMode) q.set('transportMode', p.transportMode)
  if (p.tripDistance) q.set('tripDistance', p.tripDistance)
  if (p.tripFrequency) q.set('tripFrequency', p.tripFrequency)
  if (p.propertyType) q.set('propertyType', p.propertyType)
  if (p.bedrooms) q.set('bedrooms', String(p.bedrooms))
  if (p.includeEssentials) q.set('essentials', 'yes')
  if (p.incomeMonthly) q.set('incomeMonthly', String(p.incomeMonthly))
  for (const [k, v] of Object.entries(extra)) q.set(k, v)
  q.set('step', 'result')
  return `/plan?${q.toString()}`
}

/** Only worth showing if it moves the month by a noticeable amount. */
const MIN_SAVING = 8

export async function computeLevers(p: BudgetProfile, current: Budget): Promise<Lever[]> {
  const base = current.total.typical
  const out: Lever[] = []

  const add = async (id: string, label: string, changed: Partial<BudgetProfile>, extra: Record<string, string>) => {
    const alt = await computeBudget({ ...p, ...changed })
    const saving = base - alt.total.typical
    if (Math.abs(saving) < MIN_SAVING) return
    out.push({ id, label, saving, range: alt.total, href: toQuery({ ...p, ...changed }, extra) })
  }

  /* Transport: only offered to someone who said they drive. Telling a
     kombi passenger they could save by not owning a car they never
     mentioned is noise. */
  if (p.transportMode === 'car' || p.transportMode === 'mixed') {
    await add('no-car', 'Use kombis instead of driving', { transportMode: 'public' }, { transportMode: 'public' })
  }

  /* Suburb: the single largest variable in most Zimbabwean budgets. The
     comparison is against the cheapest suburb we hold for this city, so
     the figure is a real alternative address rather than a percentage. */
  const suburbs = await suburbsOf(p.cityId)
  const currentHousing = current.categories.find((c) => c.id === 'housing')

  if (suburbs.length && currentHousing && !currentHousing.missing) {
    /* Only rent changes between suburbs, so this prices rent per suburb
       and substitutes it into the total rather than recomputing food,
       transport and everything else twelve times over. That loop was the
       whole cost of this page. */
    const home = p.propertyType && p.bedrooms
      ? { propertyType: p.propertyType, bedrooms: p.bedrooms }
      : suggestHome(p.adults, p.children)

    let best: { id: string; name: string; rent: number } | null = null
    for (const s of suburbs) {
      if (s.id === p.suburbId) continue
      const est = await estimateHousing({ cityId: p.cityId, suburbId: s.id, ...home })
      if (!est) continue
      if (!best || est.range.typical < best.rent) best = { id: s.id, name: s.name, rent: est.range.typical }
    }

    if (best) {
      const delta = currentHousing.range.typical - best.rent
      if (delta >= MIN_SAVING) {
        out.push({
          id: 'cheaper-suburb',
          label: `Live in ${best.name} instead`,
          saving: delta,
          range: {
            low: current.total.low - delta,
            typical: base - delta,
            high: current.total.high - delta,
          },
          href: toQuery({ ...p, suburbId: best.id }, { suburbId: best.id }),
        })
      }
    }
  }

  /* The other city, for anyone weighing a move rather than a street. */
  const cities = (await locations('city')).filter((c) => c.isMajor && c.id !== p.cityId)
  for (const city of cities) {
    const alt = await computeBudget({ ...p, cityId: city.id, suburbId: null })
    const housing = alt.categories.find((c) => c.id === 'housing')
    if (!housing || housing.missing) continue // no rent there: not a real comparison
    const saving = base - alt.total.typical
    if (Math.abs(saving) < MIN_SAVING) continue
    out.push({
      id: `city-${city.id}`,
      label: `Live in ${city.name} instead`,
      saving,
      range: alt.total,
      href: toQuery({ ...p, cityId: city.id, suburbId: null }, { cityId: city.id, suburbId: '' }),
    })
    break // one alternative city is a prompt; a list is a different page
  }

  /* A smaller home, where there is one to drop to. */
  if ((p.bedrooms ?? 0) > 1) {
    await add(
      'smaller-home',
      `A ${(p.bedrooms ?? 2) - 1}-bedroom instead`,
      { bedrooms: (p.bedrooms ?? 2) - 1 },
      { bedrooms: String((p.bedrooms ?? 2) - 1) },
    )
  }

  return out.sort((a, b) => b.saving - a.saving).slice(0, 4)
}

/**
 * The one line worth leading with: which choice owns this budget.
 *
 * Returns the biggest category and what share of the month it takes, in
 * the words a person would use rather than as a percentage alone.
 */
export function biggestVariable(b: Budget): { label: string; share: number; range: Range } | null {
  const present = b.categories.filter((c) => !c.missing && c.range.typical > 0)
  if (!present.length) return null
  const biggest = present.reduce((a, c) => (c.range.typical > a.range.typical ? c : a))
  return {
    label: biggest.label,
    share: b.total.typical > 0 ? biggest.range.typical / b.total.typical : 0,
    range: biggest.range,
  }
}
