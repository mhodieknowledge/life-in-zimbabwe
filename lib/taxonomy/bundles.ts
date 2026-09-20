/**
 * Shelving connectivity.
 *
 * A flat list of ninety bundles priced from ten cents to forty dollars is
 * not a price list, it is a dump. Nobody buys "a bundle" — they buy a
 * daily from their own network. So the shelf is the shape of the
 * decision: your network first, then how long it lasts.
 *
 * Both are read off the bundle name, because that is the only signal the
 * collected rows carry, and the names are consistent: the network is the
 * first word, and the validity is written into the name or the item it
 * was filed under.
 */

export type ProviderId = 'econet' | 'netone' | 'telecel' | 'other'

export type Provider = { id: ProviderId; label: string; icon: string }

export const BUNDLE_PROVIDERS: Provider[] = [
  { id: 'econet', label: 'Econet', icon: 'signal_cellular_alt' },
  { id: 'netone', label: 'NetOne', icon: 'signal_cellular_alt' },
  { id: 'telecel', label: 'Telecel', icon: 'signal_cellular_alt' },
  { id: 'other', label: 'Other networks', icon: 'sim_card' },
]

export function providerFor(name: string): ProviderId {
  if (/econet|ecocash|buddie/i.test(name)) return 'econet'
  if (/net\s*one|onefusion|khuluma/i.test(name)) return 'netone'
  if (/telecel|megaboost/i.test(name)) return 'telecel'
  return 'other'
}

export type PeriodId = 'daily' | 'weekly' | 'monthly' | 'other'

export type Period = { id: PeriodId; label: string; hint: string }

/** Ordered shortest to longest, which is how people shop for them. */
export const BUNDLE_PERIODS: Period[] = [
  { id: 'daily', label: 'Daily', hint: 'Good for one day' },
  { id: 'weekly', label: 'Weekly', hint: 'Seven days' },
  { id: 'monthly', label: 'Monthly', hint: 'Thirty days' },
  { id: 'other', label: 'Other', hint: 'Everything else' },
]

/**
 * How long a bundle lasts.
 *
 * Tried longest-first because "monthly" and "weekly" both contain strings
 * a looser rule would catch, and because a name carrying two periods —
 * "30 day monthly" — means the longer one.
 */
export function periodFor(name: string): PeriodId {
  if (/month|\b30\s*(?:day|d)\b|\b28\s*(?:day|d)\b/i.test(name)) return 'monthly'
  if (/week|\b7\s*(?:day|d)\b/i.test(name)) return 'weekly'
  if (/daily|\bday\b|\b24\s*(?:hour|hr)/i.test(name)) return 'daily'
  return 'other'
}

export type ShelvedBundles<T> = {
  provider: Provider
  periods: { period: Period; items: T[] }[]
  count: number
}

/**
 * Group bundles by network, then by how long they last.
 *
 * Empty shelves are dropped rather than rendered blank: a network we hold
 * no weekly bundles for should show no weekly heading.
 */
export function shelveBundles<T extends { name: string }>(items: T[]): ShelvedBundles<T>[] {
  return BUNDLE_PROVIDERS.map((provider) => {
    const mine = items.filter((i) => providerFor(i.name) === provider.id)
    const periods = BUNDLE_PERIODS.map((period) => ({
      period,
      items: mine.filter((i) => periodFor(i.name) === period.id),
    })).filter((p) => p.items.length > 0)
    return { provider, periods, count: mine.length }
  }).filter((p) => p.count > 0)
}
