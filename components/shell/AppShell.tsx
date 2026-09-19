/**
 * App shell — top app bar, navigation, footer.
 *
 * The mobile navigation is a real Material navigation drawer opened from a
 * menu button, not the desktop link row squeezed into one line. It is built
 * with the checkbox/label pattern so it works without JavaScript.
 */
import Link from 'next/link'
import { Icon } from '@/components/ui'
import { ThemeToggle } from './ThemeToggle'
import { rateSpread } from '@/lib/db/queries'

/**
 * Five destinations, each answering a different question: what will this
 * cost me, how does it compare, can I just ask, what do things cost, and
 * here is what I paid. Everything else — trends, tariffs, sources, the
 * calculators — lives under Explore, where someone goes deliberately.
 */
const PRIMARY_NAV = [
  { href: '/plan', label: 'Plan', icon: 'tune' },
  { href: '/compare', label: 'Compare', icon: 'compare_arrows' },
  { href: '/ask', label: 'Ask', icon: 'auto_awesome' },
  { href: '/cost-of-living', label: 'Explore', icon: 'grid_view' },
  { href: '/contribute', label: 'Contribute', icon: 'add_circle' },
]

const DRAWER_NAV = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/plan', label: 'Plan my budget', icon: 'tune' },
  { href: '/compare', label: 'Compare', icon: 'compare_arrows' },
  { href: '/ask', label: 'Ask Life in Zim', icon: 'auto_awesome' },
  { href: '/cost-of-living', label: 'Explore prices', icon: 'grid_view' },
  { href: '/contribute', label: 'Contribute', icon: 'add_circle' },
]

/** Secondary destinations, kept out of the way of the five that matter. */
const DRAWER_MORE = [
  { href: '/data', label: 'Market data', icon: 'analytics' },
  { href: '/trends', label: 'Trends', icon: 'trending_up' },
  { href: '/cities', label: 'Cities', icon: 'location_on' },
  { href: '/calculators', label: 'Calculators', icon: 'calculate' },
  { href: '/about', label: 'About', icon: 'info' },
]

function Wordmark() {
  return (
    <Link
      href="/"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 9, flexShrink: 0, minHeight: 44 }}
      aria-label="Life in Zim, home"
    >
      <span
        aria-hidden="true"
        style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 28, height: 28, borderRadius: 8,
          background: 'var(--primary)', color: 'var(--on-primary)',
          fontSize: 15, fontWeight: 800, letterSpacing: '-0.04em',
        }}
      >
        Z
      </span>
      <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.028em' }}>Life in Zim</span>
    </Link>
  )
}

/** The rate spread, always visible. It reframes every other number. */
async function RateTicker() {
  const spread = await rateSpread()
  if (!spread) return null

  return (
    /* The link is 44px so the target meets the minimum; the pill inside
       stays 34px so the bar does not look heavy. */
    <Link
      href="/data/currency"
      title="Official rate to cash rate"
      className="liz-ticker"
    >
      <span className="liz-ticker__pill">
        <span className="t-label liz-ticker__label">USD/ZIG</span>
        <span className="num liz-ticker__rate">{spread.official.toFixed(2)}</span>
        <Icon name="arrow_right_alt" size={15} style={{ color: 'var(--text-3)' }} />
        <span className="num liz-ticker__rate" style={{ color: 'var(--up)' }}>
          {spread.cash.toFixed(2)}
        </span>
      </span>
    </Link>
  )
}

export async function TopAppBar() {
  return (
    <>
      {/* Drawer state lives in a checkbox so navigation works without JS */}
      <input type="checkbox" id="liz-drawer" className="sr-only liz-drawer-toggle" aria-hidden="true" />

      <header className="liz-appbar">
        <div className="page liz-appbar__inner">
          <Wordmark />

          <nav className="liz-nav-desktop" aria-label="Primary">
            {PRIMARY_NAV.map((n) => (
              <Link key={n.href} href={n.href} className="liz-navlink">
                {n.label}
              </Link>
            ))}
          </nav>

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
            <ThemeToggle compact />
            <RateTicker />
            <label
              htmlFor="liz-drawer"
              className="liz-menu-btn"
              aria-label="Open navigation menu"
              role="button"
              tabIndex={0}
            >
              <Icon name="menu" size={22} />
            </label>
          </div>
        </div>
      </header>

      {/* Scrim + drawer */}
      <label htmlFor="liz-drawer" className="liz-scrim" aria-hidden="true" />

      <aside className="liz-drawer" aria-label="Navigation">
        <div className="liz-drawer__head">
          <Wordmark />
          <label htmlFor="liz-drawer" className="liz-drawer__close" aria-label="Close navigation menu" role="button" tabIndex={0}>
            <Icon name="close" size={22} />
          </label>
        </div>

        <nav className="liz-drawer__nav">
          {DRAWER_NAV.map((n) => (
            <Link key={n.href} href={n.href} className="liz-drawer__item">
              <Icon name={n.icon} size={21} />
              <span>{n.label}</span>
            </Link>
          ))}
          <span className="liz-drawer__divider" role="separator" />
          {DRAWER_MORE.map((n) => (
            <Link key={n.href} href={n.href} className="liz-drawer__item liz-drawer__item--quiet">
              <Icon name={n.icon} size={21} />
              <span>{n.label}</span>
            </Link>
          ))}
        </nav>

        <div className="liz-drawer__appearance">
          <span className="t-label">Appearance</span>
          <ThemeToggle />
        </div>

        <div className="liz-drawer__foot">
          <RateTicker />
        </div>
      </aside>
    </>
  )
}

export function Footer() {
  return (
    <footer className="liz-footer">
      <div className="page liz-footer__inner">
        <div className="liz-footer__brand">
          <Wordmark />
        </div>

        <nav className="liz-footer__links" aria-label="Footer">
          <Link href="/plan">Plan</Link>
          <Link href="/cost-of-living">Explore</Link>
          <Link href="/data">Market data</Link>
          <Link href="/data/sources">Sources</Link>
          <Link href="/methodology">Methodology</Link>
          <Link href="/contribute">Contribute</Link>
          <Link href="/about">About</Link>
        </nav>

        <p className="t-xs" style={{ color: 'var(--text-3)' }}>
          © {new Date().getFullYear()} Life in Zim
        </p>
      </div>
    </footer>
  )
}
