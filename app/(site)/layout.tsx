import Link from 'next/link'
import { rateSpread } from '@/lib/db/queries'
import { fmtDate } from '@/lib/format'

const NAV = [
  { href: '/cost-of-living', label: 'Cost of living' },
  { href: '/build', label: 'Build' },
  { href: '/compare', label: 'Compare' },
  { href: '/trends', label: 'Trends' },
  { href: '/data', label: 'Data' },
  { href: '/ask', label: 'Ask' },
]

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  const spread = rateSpread()

  return (
    <div className="flex min-h-screen flex-col">
      <header className="rule-b sticky top-0 z-40" style={{ background: 'var(--ground)' }}>
        <div className="wrap flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
          <Link href="/" className="no-underline">
            <span className="figure text-[1.15rem] tracking-tight">Life in Zim</span>
          </Link>

          <nav aria-label="Primary" className="order-3 -mx-1 w-full overflow-x-auto md:order-2 md:mx-0 md:w-auto">
            <ul className="m-0 flex list-none gap-4 p-0 px-1 text-[14px] md:gap-5">
              {NAV.map((n) => (
                <li key={n.href} className="shrink-0">
                  <Link href={n.href} className="no-underline hover:underline" style={{ color: 'var(--ink-soft)' }}>
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {spread && (
            <Link
              href="/data/currency"
              className="order-2 ml-auto no-underline md:order-3"
              title="Exchange rates differ by where you transact. This is the gap between the official rate and the cash rate."
            >
              <span className="flex items-baseline gap-1.5">
                <span className="unit-label">USD/ZiG</span>
                <span className="num text-[14px] font-semibold">{spread.official.toFixed(2)}</span>
                <span className="unit-label">to</span>
                <span className="num text-[14px] font-semibold" style={{ color: 'var(--accent)' }}>
                  {spread.cash.toFixed(2)}
                </span>
              </span>
            </Link>
          )}
        </div>
      </header>

      <main id="main" className="flex-1">{children}</main>

      <footer className="rule-t mt-16 py-10" style={{ color: 'var(--ink-soft)' }}>
        <div className="wrap grid gap-8 text-[14px] md:grid-cols-4">
          <div>
            <p className="figure mb-2 text-[1rem]">Life in Zim</p>
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--ink-mute)' }}>
              What it actually costs to live in Zimbabwe — sourced, dated, and priced in the currency you earn.
            </p>
          </div>
          <FooterCol title="Explore" links={[
            ['/cost-of-living', 'Cost of living'],
            ['/cities', 'Cities & provinces'],
            ['/calculators', 'Calculators'],
            ['/simulate', 'Simulate a change'],
          ]} />
          <FooterCol title="Data" links={[
            ['/data', 'Official statistics'],
            ['/data/sources', 'Source catalogue'],
            ['/data/currency', 'Exchange rates'],
            ['/methodology', 'Methodology'],
          ]} />
          <FooterCol title="Take part" links={[
            ['/contribute', 'Contribute a price'],
            ['/ask', 'Ask the assistant'],
            ['/about', 'About'],
          ]} />
        </div>
        <div className="wrap mt-8 text-[12px]" style={{ color: 'var(--ink-mute)' }}>
          <p>
            Figures carry the date they were observed, not the date you read them.
            {spread && ` Rates shown as of ${fmtDate(spread.observedAt)}.`}{' '}
            Life in Zim publishes estimates and community reports distinctly from official statistics, and never presents one as the other.
          </p>
        </div>
      </footer>
    </div>
  )
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="unit-label mb-2">{title}</p>
      <ul className="m-0 list-none space-y-1 p-0 text-[13px]">
        {links.map(([href, label]) => (
          <li key={href}>
            <Link href={href} className="no-underline hover:underline">{label}</Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
