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
        // assistant costs money to run. Baskets, plans and searches live
        // in the query string and are one reader's answers: an endless
        // space of server renders, and nothing anybody searches for.
        // Crawlers that ignore this are refused by lib/crawl-guard.ts.
        disallow: [
          '/admin', '/admin/', '/api/',
          `/*${BASKET_PARAM}=`, '/*?q=', '/*&q=', '/*?q_', '/*&q_',
          '/plan?', '/simulate', '/build', '/ask?', '/ask/plain', '/contribute?',
        ],
        // Honoured by Bing, Yandex and others (not Google, which paces
        // itself): ten seconds apart is under 9,000 requests a day.
        crawlDelay: 10,
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  }
}
