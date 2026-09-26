/**
 * The public origin used for absolute URLs: Open Graph images, the sitemap,
 * robots.txt.
 *
 * SITE_URL can override it, but never with a *.vercel.app host. Those are
 * per-deployment URLs behind Vercel's deployment protection, so a link
 * preview crawler following one gets a login redirect instead of the image.
 */
const CANONICAL = 'https://www.zimindex.co.zw'

function resolve(): string {
  const raw = process.env.SITE_URL?.trim()
  if (!raw) return CANONICAL
  try {
    const url = new URL(raw)
    if (url.hostname.endsWith('.vercel.app')) return CANONICAL
    return url.origin
  } catch {
    return CANONICAL
  }
}

export const SITE_URL = resolve()
