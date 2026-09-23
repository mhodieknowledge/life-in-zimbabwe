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
import { Logo, Wordmark as Name } from './Logo'
import { Suspense } from 'react'
import { RouteFeedback } from './RouteFeedback'

/**
 * Four destinations, one per thing a person comes here to do.
 *
 * There were five, and the fifth was the problem: "Explore" and "What's
 * changing" are both the evidence layer, and putting either in the top
 * row asked a first-time visitor to choose between two doors into the
 * database before they had asked it anything. Prices is the one people
 * actually arrive wanting — what does a thing cost — and it had no
 * primary link at all; it was reachable through "Explore", which is a
 * word for a feeling rather than for a question.
 *
 * So: work out my costs, find what something costs, ask. Trends, market
 * data and the calculators are a tap away in the menu, where the
 * evidence belongs — it is what makes the answer credible, not what the
 * visitor came for.
 */
const PRIMARY_NAV = [
  { href: '/plan', label: 'My month', icon: 'tune' },
  { href: '/products', label: 'Prices', icon: 'storefront' },
  { href: '/data', label: 'Today', icon: 'analytics' },
  { href: '/ask', label: 'Ask', icon: 'auto_awesome' },
]

/* Short labels. A menu tile is half a phone wide, so "ZiMINDEXbabwe
   Simulator" wraps to three lines and makes its row twice the height of
   its neighbours. The pages keep their full names in their own headings,
   where there is room for them. */
const DRAWER_NAV = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/plan', label: 'My month', icon: 'tune' },
  { href: '/products', label: 'Prices', icon: 'storefront' },
  { href: '/data', label: 'Today', icon: 'analytics' },
]

/**
 * Footer columns.
 *
 * A single wrapping row of seven links reflows into a ragged block at
 * every width and reads as a pile. Grouped columns give each link a
 * left edge to line up on, and give the group a name.
 */
const FOOTER_COLUMNS = [
  {
    title: 'Work it out',
    links: [
      { href: '/plan', label: 'My month' },
      { href: '/calculators', label: 'Calculators' },
      { href: '/ask', label: 'Ask ZiMINDEX' },
    ],
  },
  {
    title: 'Prices',
    links: [
      { href: '/products', label: 'Prices & basket' },
      { href: '/data/currency', label: 'Exchange rates' },
      { href: '/statistics', label: 'Official statistics' },
      { href: '/cost-of-living', label: 'Explore by category' },
      { href: '/trends', label: 'Trends' },
    ],
  },
  {
    title: 'This site',
    links: [
      { href: '/about', label: 'About' },
      { href: '/contribute', label: 'Contribute a price' },
    ],
  },
]

/** The evidence layer. Deliberately below the four that matter. */
const DRAWER_MORE = [
  { href: '/ask', label: 'Ask ZiMINDEX', icon: 'auto_awesome' },
  { href: '/data/currency', label: 'Exchange rates', icon: 'currency_exchange' },
  { href: '/statistics', label: 'Official statistics', icon: 'query_stats' },
  { href: '/cost-of-living', label: 'Explore by category', icon: 'grid_view' },
  { href: '/data', label: 'Market data', icon: 'analytics' },
  { href: '/trends', label: "What's changing", icon: 'trending_up' },
  { href: '/calculators', label: 'Calculators', icon: 'calculate' },
  { href: '/contribute', label: 'Contribute a price', icon: 'add_circle' },
  { href: '/about', label: 'About', icon: 'info' },
]

function Wordmark() {
  return (
    <Link href="/" className="liz-brand" aria-label="ZiMINDEX, home">
      <span className="liz-brand__mark">
        <Logo size={28} />
      </span>
      <Name />
    </Link>
  )
}

export async function TopAppBar() {
  return (
    <>
      {/* Drawer state lives in a checkbox so navigation works without JS.
          RouteFeedback unchecks it on arrival, because a checkbox cannot
          know that the route changed underneath it. */}
      <input type="checkbox" id="liz-drawer" className="sr-only liz-drawer-toggle" aria-hidden="true" />
      <Suspense fallback={null}><RouteFeedback /></Suspense>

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

          {/* The theme switch lives in the menu, not up here. The bar has
              room for the name, four destinations and one button, and a
              control most people set once did not earn a place beside
              them. */}
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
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

      {/* A drawer, not a floating card.
          It was a panel hovering in the middle of the screen with its
          destinations laid out as tiles — which reads as a dialogue
          interrupting you, and a dialogue is the wrong shape for "where
          else can I go". This is anchored to the edge, full height, and
          its contents are a list, because navigation is a list. */}
      <nav className="liz-drawer" aria-label="Navigation">
        <div className="liz-drawer__head">
          <Wordmark />
          <label
            htmlFor="liz-drawer"
            className="liz-drawer__close"
            aria-label="Close menu"
            role="button"
            tabIndex={0}
          >
            <Icon name="close" size={21} />
          </label>
        </div>

        <div className="liz-drawer__body">
          <p className="liz-drawer__title">Work it out</p>
          {DRAWER_NAV.map((n) => (
            <Link key={n.href} href={n.href} className="liz-drawer__link">
              <Icon name={n.icon} size={19} aria-hidden />
              <span>{n.label}</span>
              <Icon name="chevron_right" size={16} aria-hidden />
            </Link>
          ))}

          <p className="liz-drawer__title">Prices and data</p>
          {DRAWER_MORE.map((n) => (
            <Link key={n.href} href={n.href} className="liz-drawer__link">
              <Icon name={n.icon} size={19} aria-hidden />
              <span>{n.label}</span>
              <Icon name="chevron_right" size={16} aria-hidden />
            </Link>
          ))}
        </div>

        <div className="liz-drawer__foot">
          <span>Dark mode</span>
          <ThemeToggle />
        </div>
      </nav>
    </>
  )
}

export function Footer() {
  return (
    <footer className="liz-footer">
      <div className="page liz-footer__inner">
        <div className="liz-footer__brand">
          <Wordmark />
          <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 10, maxWidth: '28ch' }}>
            Real data. Real context. A living picture of Zimbabwe.
          </p>
        </div>

        {FOOTER_COLUMNS.map((col) => (
          <nav key={col.title} className="liz-footer__col" aria-label={col.title}>
            <h2 className="liz-footer__coltitle">{col.title}</h2>
            {col.links.map((l) => (
              <Link key={l.href} href={l.href}>{l.label}</Link>
            ))}
          </nav>
        ))}
      </div>

      <div className="page liz-footer__base">
        <p className="t-xs" style={{ color: 'var(--text-3)' }}>
          © {new Date().getFullYear()} ZiMINDEX
        </p>
      </div>
    </footer>
  )
}
