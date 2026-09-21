import type { MetadataRoute } from 'next'
import { refLocations } from '@/lib/db/reference'
import { categorySummaries } from '@/lib/db/queries'

export const dynamic = 'force-dynamic'

const BASE = process.env.SITE_URL?.trim() || 'https://lifeinzim.co.zw'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()

  const staticPages = [
    ['', 1.0, 'daily'],
    ['/cost-of-living', 0.9, 'daily'],
    /* /build and /simulate are gone from here deliberately: both now
       redirect into /plan, and listing a redirect in a sitemap asks
       search engines to keep the old URL alive. */
    ['/plan', 0.9, 'weekly'],
    ['/compare', 0.8, 'weekly'],
    ['/cities', 0.8, 'weekly'],
    ['/trends', 0.8, 'daily'],
    ['/data', 0.8, 'daily'],
    ['/data/currency', 0.9, 'hourly'],
    ['/calculators', 0.7, 'monthly'],
    ['/calculators/electricity', 0.7, 'monthly'],
    ['/calculators/fuel', 0.7, 'monthly'],
    ['/ask', 0.7, 'weekly'],
    ['/contribute', 0.6, 'monthly'],
    ['/about', 0.5, 'monthly'],
  ] as const

  const entries: MetadataRoute.Sitemap = staticPages.map(([path, priority, freq]) => ({
    url: `${BASE}${path}`,
    lastModified: now,
    changeFrequency: freq as 'daily',
    priority,
  }))

  // Only index category pages that actually have current data — an empty
  // page is not worth a crawler's time or a searcher's click.
  for (const c of await categorySummaries()) {
    if (c.currentCount === 0) continue
    entries.push({
      url: `${BASE}/cost-of-living/${c.slug}`,
      lastModified: c.latestObserved ? new Date(c.latestObserved) : now,
      changeFrequency: 'daily',
      priority: 0.7,
    })
  }

  for (const l of await refLocations()) {
    if (l.kind !== 'city') continue
    entries.push({
      url: `${BASE}/cities/${l.id}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: l.isMajor ? 0.7 : 0.5,
    })
  }

  return entries
}
