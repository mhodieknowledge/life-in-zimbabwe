/**
 * App shell — top app bar, menu, footer.
 *
 * Five destinations, and only five, in the bar on a desktop and in a
 * pop-up menu on a phone. Everything else is in the footer.
 *
 * The menu is a Material menu: a small surface that drops from the
 * button it belongs to, not a drawer across the page. It is a native
 * popover, so it opens and closes without JavaScript, and a tap outside
 * it or Escape closes it.
 */
import Link from '@/components/ui/Link'
import { Icon } from '@/components/ui'
import { ThemeToggle } from './ThemeToggle'
import { Logo, Wordmark as Name } from './Logo'
import { Suspense } from 'react'
import { RouteFeedback } from './RouteFeedback'

const PRIMARY_NAV = [
  { href: '/plan', label: 'My month', icon: 'tune' },
  { href: '/products', label: 'Prices', icon: 'storefront' },
  { href: '/baskets/medium-family', label: 'Baskets', icon: 'shopping_basket' },
  { href: '/data', label: 'Data', icon: 'analytics' },
  { href: '/ask', label: 'Ask', icon: 'auto_awesome' },
]

const FOOTER_COLUMNS = [
  {
    title: 'Work it out',
    links: [
      { href: '/plan', label: 'My month' },
      { href: '/baskets/medium-family', label: 'Food baskets' },
      { href: '/calculators', label: 'Calculators' },
      { href: '/ask', label: 'Ask ZiMINDEX' },
    ],
  },
  {
    title: 'Prices and data',
    links: [
      { href: '/products', label: 'Prices' },
      { href: '/cost-of-living', label: 'Browse by category' },
      { href: '/trends', label: "What's changing" },
      { href: '/data', label: 'Markets and statistics' },
      { href: '/data/currency', label: 'Exchange rates' },
    ],
  },
  {
    title: 'This site',
    links: [
      { href: '/about', label: 'About' },
      { href: '/contribute', label: 'Contribute a price' },
      { href: '/terms', label: 'Terms of use' },
      { href: '/privacy', label: 'Privacy policy' },
    ],
  },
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
      {/* Closes the menu on arrival, and shows a spinner on a slow tap. */}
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

          <button
            type="button"
            className="liz-menu-btn"
            popoverTarget="liz-menu"
            aria-label="Menu"
            aria-haspopup="menu"
          >
            <Icon name="menu" size={22} />
          </button>
        </div>
      </header>

      <nav id="liz-menu" popover="auto" className="liz-menu" aria-label="Menu">
        <ul className="liz-menu__list">
          {PRIMARY_NAV.map((n) => (
            <li key={n.href}>
              <Link href={n.href} className="liz-menu__item">
                <Icon name={n.icon} size={20} />
                <span>{n.label}</span>
              </Link>
            </li>
          ))}
        </ul>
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
        <div className="liz-footer__theme">
          <span>Dark mode</span>
          <ThemeToggle />
        </div>
      </div>
    </footer>
  )
}
