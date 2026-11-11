import type { Metadata } from 'next'
import Image from 'next/image'
import Link from '@/components/ui/Link'
import { PageHeader, Button, Icon } from '@/components/ui'

/* Collections refresh pages on demand; this timer is only the fallback. */
export const revalidate = 21600

export const metadata: Metadata = {
  title: 'About',
  description: 'What ZiMINDEX is, how its figures are built, and who is behind it.',
}

/**
 * An about page: what this is, what it is for, how the numbers are
 * made, and who stands behind them.
 *
 * The sources are described the way the site describes them everywhere:
 * the official bodies by name (ZIMSTAT, ZESA, ZERA), and the rest as the
 * research and collection they are, without naming individual shops or
 * listing sites.
 */

const TOOLS = [
  { href: '/plan', icon: 'tune', title: 'Work out your month', text: 'Food, electricity, transport and rent for your household, added up.' },
  { href: '/baskets/medium-family', icon: 'shopping_basket', title: 'Compare food baskets', text: 'Five ready-made monthly baskets, from survival to premium, priced today.' },
  { href: '/products', icon: 'storefront', title: 'Check a price', text: 'What thousands of products cost, in the pack sizes they are sold in.' },
  { href: '/data', icon: 'analytics', title: 'Follow the markets', text: 'Exchange rates, fuel, inflation and the poverty lines in one place.' },
  { href: '/calculators/electricity', icon: 'bolt', title: 'Know your ZESA bill', text: 'What your appliances cost to run on the stepped tariff.' },
  { href: '/ask', icon: 'auto_awesome', title: 'Ask a question', text: 'Plain answers about prices and costs, from the same figures.' },
]

const SOURCES = [
  { icon: 'grocery', title: 'Local supermarkets', text: 'Shelf prices collected regularly across local supermarkets, read to the pack size on the shelf and pooled, so the price you see is the typical price rather than one shop’s.' },
  { icon: 'query_stats', title: 'ZIMSTAT', text: 'Inflation, the price indices and the poverty lines, as the national statistics agency publishes them.' },
  { icon: 'bolt', title: 'ZESA', text: 'The electricity tariff, band by band, behind every electricity figure on the site.' },
  { icon: 'local_gas_station', title: 'ZERA', text: 'Fuel prices for diesel and petrol.' },
  { icon: 'home_work', title: 'Rental market research', text: 'Asking rents for family homes, researched and analysed to give a reference figure for a typical household.' },
  { icon: 'group', title: 'Readers', text: 'Prices people have paid, reported through the site and reviewed before they are used.' },
]

const PRINCIPLES = [
  { title: 'Independent', text: 'No shop, brand or agency pays for a place on this site or a say in what it shows.' },
  { title: 'Typical, not extreme', text: 'Prices are the middle of what the market charges, so one mistyped till price never becomes the figure.' },
  { title: 'Dated', text: 'Every figure carries the date it was last seen, so you always know how current it is.' },
  { title: 'Honest about gaps', text: 'When something cannot be priced today, it is named rather than quietly counted as nothing.' },
]

export default function About() {
  return (
    <div className="page liz-about" style={{ paddingBottom: 56 }}>
      <PageHeader eyebrow="About" title="Everyday costs in Zimbabwe, made clear" />

      <p className="liz-about__lead">
        ZiMINDEX is an independent cost-of-living platform for Zimbabwe. It tracks what everyday life
        costs — groceries, electricity, fuel, rent and the exchange rate — and turns it into figures a
        household can plan with.
      </p>
      <p className="liz-about__lead liz-about__lead--quiet">
        Prices in Zimbabwe move quickly, differ from shop to shop and are quoted in more than one
        currency. We do the research, collection and analysis so that the answer to &ldquo;what does a
        month cost?&rdquo; is one figure you can trust, with the parts behind it in plain view.
      </p>

      <section className="liz-about__section" aria-labelledby="about-tools">
        <h2 id="about-tools" className="liz-about__h2">What you can do here</h2>
        <ul className="liz-about__tools">
          {TOOLS.map((t) => (
            <li key={t.href}>
              <Link href={t.href} className="liz-about__tool">
                <span className="liz-about__icon"><Icon name={t.icon} size={22} /></span>
                <span className="liz-about__tooltitle">{t.title}</span>
                <span className="liz-about__tooltext">{t.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="liz-about__section" aria-labelledby="about-data">
        <h2 id="about-data" className="liz-about__h2">How our figures are built</h2>
        <p className="liz-about__intro">
          Every figure on ZiMINDEX is the result of ongoing research, data collection, cleaning and
          analysis. Prices are gathered on a regular schedule, checked for errors, standardised to the
          sizes people actually buy and compared across the market before they are published.
        </p>
        <ul className="liz-about__sources">
          {SOURCES.map((s) => (
            <li key={s.title} className="liz-about__source">
              <span className="liz-about__icon liz-about__icon--quiet"><Icon name={s.icon} size={20} /></span>
              <span>
                <span className="liz-about__sourcetitle">{s.title}</span>
                <span className="liz-about__sourcetext">{s.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="liz-about__section" aria-labelledby="about-principles">
        <h2 id="about-principles" className="liz-about__h2">What we hold to</h2>
        <ul className="liz-about__principles">
          {PRINCIPLES.map((p) => (
            <li key={p.title}>
              <span className="liz-about__ptitle">{p.title}</span>
              <span className="liz-about__ptext">{p.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="liz-about__section" aria-labelledby="founder-name">
        <h2 className="liz-about__h2">Who is behind it</h2>
        <div className="liz-founder">
          <div className="liz-founder__photo">
            <Image
              src="/images/founder/knowledge-mhodi.webp"
              alt="Knowledge Mhodi"
              fill
              sizes="(max-width: 560px) 96px, 132px"
              priority={false}
            />
          </div>
          <div className="liz-founder__text">
            <p className="liz-founder__role">Founder and developer</p>
            <h3 className="liz-founder__name" id="founder-name">Knowledge Mhodi</h3>
            <a
              className="liz-founder__link"
              href="https://knowledgemhodi.co.zw"
              target="_blank"
              rel="noopener noreferrer"
            >
              knowledgemhodi.co.zw
              <Icon name="arrow_outward" size={16} aria-hidden />
            </a>
          </div>
        </div>
      </section>

      <section className="liz-about__section liz-about__cta" aria-labelledby="about-help">
        <h2 id="about-help" className="liz-about__h2">Help keep it accurate</h2>
        <p className="liz-about__intro">
          Paid a price that looks different from ours? Report it. Every report is reviewed, and it makes
          the figures better for everyone.
        </p>
        <div className="liz-prose__actions">
          <Button href="/contribute" variant="filled" icon="add_circle">Contribute a price</Button>
          <Button href="/plan" variant="tonal" trailingIcon="arrow_forward">Work out your month</Button>
        </div>
        <p className="liz-about__legal">
          <Link href="/terms">Terms of use</Link>
          <span aria-hidden>·</span>
          <Link href="/privacy">Privacy policy</Link>
        </p>
      </section>
    </div>
  )
}
