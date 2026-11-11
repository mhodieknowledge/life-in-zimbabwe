import Link from '@/components/ui/Link'
import { TopAppBar, Footer } from '@/components/shell/AppShell'
import { Icon } from '@/components/ui'

/**
 * A missing page, with the way back.
 *
 * Next's default 404 is a bare sentence outside the site's frame. This
 * keeps the header and footer, so a mistyped or stale link still lands
 * somewhere a reader can navigate from.
 */
export default function NotFound() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh' }}>
      <TopAppBar />
      <main id="main" style={{ flex: 1 }}>
        <div className="page page-narrow liz-errorview">
          <span className="liz-errorview__icon" aria-hidden>
            <Icon name="search" size={26} />
          </span>
          <h1 className="t-h2">We could not find that page</h1>
          <p className="t-body liz-errorview__text">
            The link may be old, or the page may have moved. These will get you back on track.
          </p>
          <div className="liz-errorview__actions">
            <Link href="/" className="liz-errorview__link">Front page</Link>
            <Link href="/products" className="liz-errorview__link">Prices</Link>
            <Link href="/plan" className="liz-errorview__link">My month</Link>
            <Link href="/ask" className="liz-errorview__link">Ask ZiMINDEX</Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  )
}
