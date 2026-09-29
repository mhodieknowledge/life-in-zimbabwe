import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site-url'
import { categorySummaries } from '@/lib/db/queries'
import { buildSafe } from '@/lib/build-safe'
import { PRESETS } from '@/lib/calc/preset-baskets'

/* Rebuilt hourly and after each collection run, not per crawler hit. */
/* Collections refresh pages on demand; this timer is only the fallback. */
export const revalidate = 21600

const BASE = SITE_URL

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()

  const staticPages = [
    ['', 1.0, 'daily'],
    ['/cost-of-living', 0.9, 'daily'],
    /* /build and /simulate are gone from here deliberately: both now
       redirect into /plan, and listing a redirect in a sitemap asks
       search engines to keep the old URL alive. */
    ['/plan', 0.9, 'weekly'],
    ['/trends', 0.8, 'daily'],
    ['/data', 0.8, 'daily'],
    ['/data/currency', 0.9, 'hourly'],
    ['/calculators', 0.7, 'monthly'],
    ['/calculators/electricity', 0.7, 'monthly'],
    ['/calculators/fuel', 0.7, 'monthly'],
    ['/ask', 0.7, 'weekly'],
    ['/contribute', 0.6, 'monthly'],
    ['/about', 0.5, 'monthly'],
    ['/terms', 0.2, 'yearly'],
    ['/privacy', 0.2, 'yearly'],
  ] as const

  const entries: MetadataRoute.Sitemap = staticPages.map(([path, priority, freq]) => ({
    url: `${BASE}${path}`,
    lastModified: now,
    changeFrequency: freq as 'daily',
    priority,
  }))

  for (const p of PRESETS) {
    entries.push({ url: `${BASE}/baskets/${p.id}`, lastModified: now, changeFrequency: 'daily', priority: 0.8 })
  }

  // Only index category pages that actually have current data — an empty
  // page is not worth a crawler's time or a searcher's click.
  /* During a build with the database unreachable, the sitemap goes out
     with the fixed pages and gains the categories on its next rebuild. */
  const categories = await buildSafe(() => categorySummaries(), () => [])
  for (const c of categories) {
    if (c.currentCount === 0) continue
    entries.push({
      url: `${BASE}/cost-of-living/${c.slug}`,
      lastModified: c.latestObserved ? new Date(c.latestObserved) : now,
      changeFrequency: 'daily',
      priority: 0.7,
    })
  }

  return entries
}
