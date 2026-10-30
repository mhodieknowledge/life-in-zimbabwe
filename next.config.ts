import type { NextConfig } from 'next'

/** Any host starting research. (research.zimindex.co.zw, or research.localhost to try it). */
const RESEARCH_HOST = 'research\\..+'

/** Set by `npm run cf:build`: the build for Cloudflare Workers. */
const CLOUDFLARE = process.env.CF_BUILD === '1'

const config: NextConfig = {
  /* On a server, libSQL stays outside the bundle so its native SQLite
     binding can open a local file. On Workers there is no local file and
     no native code: Turso is reached over HTTPS by the fetch-based client,
     which is bundled like any other module. */
  serverExternalPackages: CLOUDFLARE ? [] : ['@libsql/client'],
  ...(CLOUDFLARE && {
    /* Next keeps libSQL external by default; listing it here bundles it. */
    transpilePackages: ['@libsql/client', '@libsql/core', '@libsql/hrana-client', '@libsql/isomorphic-ws', '@libsql/isomorphic-fetch'],
    webpack: (cfg) => {
      cfg.resolve.alias = { ...cfg.resolve.alias, '@libsql/client$': '@libsql/client/web' }
      return cfg
    },
  }),
  images: {
    /* On a host with a sliver of a CPU (Render's free instance), re-encoding
       sixty product photos per page would stall every other request. The
       photos are already small WebP files (68 KB at most), so there they
       are served as they are. */
    unoptimized: process.env.IMAGES_UNOPTIMIZED === '1',
    /* WebP only. AVIF is about 40% smaller and four to six times slower to
       encode: the product grid asks for sixty images at once, and on a
       two-core server a burst of AVIF encodes held up every other
       response for seconds after each deploy. */
    formats: ['image/webp'],
    /* The product photos change with a deploy, not by the minute. The
       sixty-second default had a busy server re-encoding the whole grid
       every minute. */
    minimumCacheTTL: 7 * 24 * 60 * 60,
  },
  experimental: {
    /* Keep a page the reader has just seen in the browser's router cache
       for half a minute, so going back to it — or tapping the same tab
       again — is instant rather than another round trip. Pre-built pages
       keep Next's default five minutes. */
    staleTimes: { dynamic: 30, static: 300 },
  },
  /**
   * Cities are gone, and so are the pages built on them.
   *
   * Every rent figure those pages published was compiled rather than
   * observed, and all but sixty-one of our price observations were never
   * tied to a place at all — so a city page and a city comparison were
   * presenting a national number as a local one. Rather than leave the
   * URLs to 404 for everyone holding a link, they land on the pages that
   * answer from real data.
   */
  async redirects() {
    return [
      /* www is the main domain. Render and Vercel did this in their domain
         settings; on Cloudflare the bare domain reaches the Worker too. */
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'zimindex.co.zw' }],
        destination: 'https://www.zimindex.co.zw/:path*',
        permanent: true,
      },
      { source: '/cities', destination: '/', permanent: true },
      { source: '/cities/:slug', destination: '/', permanent: true },
      { source: '/compare', destination: '/plan', permanent: true },
      { source: '/compare/:from/:to', destination: '/plan', permanent: true },
      { source: '/credits', destination: '/about', permanent: true },
      /* Official statistics and market data are one page now. */
      { source: '/statistics', destination: '/data', permanent: true },
      /* On the research host the explorer is the front page. */
      { source: '/research', has: [{ type: 'host', value: RESEARCH_HOST }], destination: '/', permanent: false },
    ]
  },
  /**
   * research.zimindex.co.zw is this app on another hostname: its front
   * page is /research, the explorer of published research data. The
   * files themselves are static (public/research/files) and are served
   * at the same paths on either host.
   */
  async rewrites() {
    return {
      beforeFiles: [{ source: '/', has: [{ type: 'host', value: RESEARCH_HOST }], destination: '/research' }],
      afterFiles: [],
      fallback: [],
    }
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ]
  },
}

export default config
