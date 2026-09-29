import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site-url'
import { BASKET_PARAM } from '@/lib/basket'

const BASE = SITE_URL

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Admin and the AI endpoint are not useful to crawlers, and the
        // assistant costs money to run. A basket lives in the query string
        // and every product offers "this basket plus me", so basket URLs
        // are an endless space of server renders: never crawl them.
        disallow: ['/admin', '/admin/', '/api/', `/*${BASKET_PARAM}=`],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  }
}
