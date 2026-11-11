import { NextResponse, type NextRequest } from 'next/server'
import { refuseCrawler } from '@/lib/crawl-guard'

/**
 * Turns crawlers away from reader-specific URLs (baskets, plans,
 * searches) before the page renders. Why: lib/crawl-guard.ts.
 */
export function middleware(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl
  if (!refuseCrawler(pathname, searchParams, req.headers.get('user-agent'), req.headers.get('referer'))) {
    return NextResponse.next()
  }

  return new NextResponse('Not for crawlers: this address is one reader\'s basket or plan.\n', {
    status: 403,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'x-robots-tag': 'noindex, nofollow',
      'cache-control': 'public, max-age=86400',
    },
  })
}

export const config = {
  /* Pages only: not static files, Next's own assets, or the API (which
     robots.txt already closes and which checks its own callers). Most
     requests here have no query string and leave at the first check. */
  matcher: ['/((?!_next/|api/|cdn-cgi/|favicon|icon|apple-icon|images/|research/files/).*)'],
}
