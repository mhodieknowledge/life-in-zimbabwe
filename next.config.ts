import type { NextConfig } from 'next'

const config: NextConfig = {
  serverExternalPackages: ['@libsql/client'],
  images: { formats: ['image/avif', 'image/webp'] },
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
      { source: '/cities', destination: '/', permanent: true },
      { source: '/cities/:slug', destination: '/', permanent: true },
      { source: '/compare', destination: '/plan', permanent: true },
      { source: '/compare/:from/:to', destination: '/plan', permanent: true },
      { source: '/credits', destination: '/about', permanent: true },
    ]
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
