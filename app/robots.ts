import type { MetadataRoute } from 'next'

const BASE = process.env.SITE_URL?.trim() || 'https://lifeinzim.co.zw'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Admin and the AI endpoint are not useful to crawlers, and the
        // assistant costs money to run.
        disallow: ['/admin', '/admin/', '/api/'],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  }
}
