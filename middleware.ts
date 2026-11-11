import { NextResponse, type NextRequest } from 'next/server'
import { isOversized, isProbe, refuseCrawler } from '@/lib/crawl-guard'

const plain = (body: string, status: number) =>
  new NextResponse(body, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'public, max-age=86400' },
  })

/**
 * Answers, before any page renders: scanners' probes (404), addresses
 * longer than any the site makes (414), and crawlers on reader-specific
 * URLs such as baskets, plans and searches (403). Why: lib/crawl-guard.ts.
 * Cloudflare's own rules stop most of this before the Worker runs
 * (docs/CLOUDFLARE.md); this is the layer that holds if one is missed.
 */
export function middleware(req: NextRequest) {
  const { pathname, searchParams, search } = req.nextUrl

  if (isProbe(pathname)) return plain('Not found.\n', 404)
  if (isOversized(searchParams, search.length)) return plain('That address is longer than any this site makes.\n', 414)

  if (!refuseCrawler(pathname, searchParams, req.headers.get('user-agent'), req.headers.get('referer'))) {
    return NextResponse.next()
  }

  return plain('Not for crawlers: this address is one reader\'s basket or plan.\n', 403)
}

export const config = {
  /* Pages only: not static files, Next's own assets, or the API (which
     robots.txt already closes and which checks its own callers). Most
     requests here have no query string and leave at the first check. */
  matcher: ['/((?!_next/|api/|cdn-cgi/|favicon|icon|apple-icon|images/|research/files/).*)'],
}
