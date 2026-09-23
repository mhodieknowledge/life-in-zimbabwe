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
  q.set('adults', String(p.adults))
  q.set('children', String(p.children))
  q.set('lifestyle', p.lifestyle)
  if (p.appliances) q.set('appliances', p.appliances.join(','))
  if (p.transportMode) q.set('transportMode', p.transportMode)
  if (p.tripDistance) q.set('tripDistance', p.tripDistance)
  if (p.tripFrequency) q.set('tripFrequency', p.tripFrequency)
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

  /* Food: the one big line the engine can genuinely re-price, because
     it is built from observed shelf prices rather than from a band. */
  if (p.lifestyle !== 'essential') {
    await add('essential-food', 'Shop for basics only', { lifestyle: 'essential' }, { lifestyle: 'essential' })
  }

  /* Appliances: the tariff is stepped and published, so switching one
     off produces a figure rather than a guess. The geyser is almost
     always the one worth naming. */
  if (p.appliances?.includes('geyser')) {
    const without = p.appliances.filter((a) => a !== 'geyser')
    await add('no-geyser', 'Heat water on the stove instead', { appliances: without }, { appliances: without.join(',') })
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
