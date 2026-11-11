/**
 * Which requests a crawler gets turned away from, before anything renders.
 *
 * On Cloudflare's free plan the Worker has 100,000 requests a day, and
 * the site was spending all of them on crawlers. A basket and a plan
 * live in the query string, and every product tile and every "remove"
 * button offered "this page with one more (or one fewer) thing in it",
 * so the space of URLs had no end: the page cache filled with budgets
 * for baskets like tomato purée, adult nappies and 7up — the first
 * products on the shelf, in alphabetical order, added one at a time.
 * robots.txt already disallowed them; the crawlers doing this ignore it.
 *
 * The links themselves are forms now (components/ui/GoButton.tsx), so
 * there is nothing new to discover. This turns away what crawlers had
 * already queued, cheaply: a 403 costs no render, no database round
 * trip and no D1 write. It still counts as a Worker request — only a
 * rule in Cloudflare's dashboard stops one before the Worker runs
 * (docs/CLOUDFLARE.md) — but a crawler refused at every step stops
 * finding new URLs, and its queue dries up.
 *
 * People are never affected: only a user agent that says it is a robot,
 * or a request carrying a header no browser sends, is refused, and only
 * on reader-specific URLs.
 */

/** Crawlers, scrapers and HTTP libraries, as their user agents say. */
const ROBOT = /bot|crawl|spider|slurp|scrap|archiver|fetcher|python|curl|wget|go-http|java\/|okhttp|axios|node-fetch|undici|httpclient|libwww|headless|phantom|bytespider|gptbot|ccbot|anthropic|claude|perplexity|amazonbot|petalbot|semrush|ahrefs|mj12|dotbot|dataforseo|yandex|baidu|sogou|seznam|meta-external/i

/**
 * Link previews. One fetch when a person shares a link, and the person
 * on the other end should see what was shared.
 */
const PREVIEW = /facebookexternalhit|whatsapp|twitterbot|slackbot|linkedinbot|telegrambot|discordbot|skypeuripreview|redditbot|pinterest|embedly|iframely/i

/* Phones whose model name happens to contain "bot". */
const NOT_A_ROBOT = /cubot/i

/** Pages whose every query string is one reader's answers. */
const STATEFUL_PATHS = ['/plan', '/simulate', '/build', '/ask', '/contribute']

/** Query keys that are one reader's basket or search, on any page. */
const isStateKey = (k: string) => k === 'foodItems' || k === 'q' || k.startsWith('q_')

export function isRobot(userAgent: string | null | undefined): boolean {
  /* No user agent at all is not a browser. */
  if (!userAgent) return true
  if (PREVIEW.test(userAgent) || NOT_A_ROBOT.test(userAgent)) return false
  return ROBOT.test(userAgent)
}

/** A URL that belongs to one reader: a basket, a plan, a search. */
export function isReaderState(pathname: string, search: URLSearchParams): boolean {
  const keys = [...search.keys()].filter((k) => k !== '_rsc' && !k.startsWith('utm_') && k !== 'fbclid' && k !== 'gclid')
  if (keys.length === 0) return false
  if (STATEFUL_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return true
  return keys.some(isStateKey)
}

/**
 * A Referer no browser sends: an origin with no path.
 *
 * Browsers always serialise a referrer with at least "/". The scraper
 * that took the site down (November 2026: residential proxies, a Chrome
 * user agent, seven random products per basket) sent
 * "https://www.zimindex.co.zw" on every request, alongside
 * sec-fetch-site: none — "typed into the address bar", which in a real
 * browser never carries a referrer at all.
 */
export function isForgedReferer(referer: string | null | undefined): boolean {
  return !!referer && /^https?:\/\/[^/?#]+$/i.test(referer.trim())
}

export function refuseCrawler(
  pathname: string,
  search: URLSearchParams,
  userAgent: string | null | undefined,
  referer?: string | null,
): boolean {
  return isReaderState(pathname, search) && (isRobot(userAgent) || isForgedReferer(referer))
}

/**
 * Requests no reader makes, whoever sends them.
 *
 * Not tied to any one scraper: a basket bigger than any shopping list, a
 * query string longer than any link the site builds, and the paths
 * vulnerability scanners try on every site (this one has no PHP and no
 * WordPress). Each is answered at once, without rendering a page.
 */
export const MAX_BASKET_ITEMS = 100
export const MAX_QUERY_LENGTH = 8000

const PROBE = /^\/(wp-|wordpress|xmlrpc|cgi-bin|\.env|\.git|\.aws|\.ssh|vendor\/|phpmyadmin)|\.(php\d?|asp|aspx|jsp|cgi)$/i

export function isProbe(pathname: string): boolean {
  return PROBE.test(pathname)
}

export function isOversized(search: URLSearchParams, rawQueryLength: number): boolean {
  if (rawQueryLength > MAX_QUERY_LENGTH) return true
  const items = search.getAll('foodItems').flatMap((v) => v.split(',')).filter(Boolean)
  return items.length > MAX_BASKET_ITEMS
}
