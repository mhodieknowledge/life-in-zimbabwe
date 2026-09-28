import type { Metadata } from 'next'
import Image from 'next/image'
import { PageHeader, Button, Icon } from '@/components/ui'
import { FAMILY_RENT } from '@/data/reference-rent'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'About',
  description: 'What ZiMINDEX is, who built it, and where the numbers come from.',
}

/**
 * An about page.
 *
 * This had become a dashboard: coverage counters, a rate spread, chips
 * for which categories were strong and which were thin, a widget. All
 * of it live data, none of it what somebody reads an about page for.
 * Somebody who wants the numbers is one tap from them everywhere else
 * on the site; somebody here wants to know what this is and whether to
 * trust it, and that is a matter of prose.
 */
export default function About() {
  return (
    <div className="page page-narrow" style={{ paddingBottom: 48 }}>
      <PageHeader eyebrow="About" title="What this is" />

      <div className="liz-prose">
        <p>
          ZiMINDEX is an intelligence layer for everyday life in Zimbabwe. It brings together
          the signals that shape how people live, spend and plan — shop prices, the exchange rate,
          the electricity tariff, official statistics — and turns fragmented information into a
          clearer picture of the country and the realities of its households.
        </p>

        <h2>Who built it</h2>
      </div>

      {/* A person, not a paragraph about a team. A reader deciding
          whether to trust a figure is helped by knowing somebody stands
          behind it, and by a way to reach them. */}
      <section className="liz-founder" aria-labelledby="founder-name">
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
      </section>

      <div className="liz-prose">
        <h2>Where the numbers come from</h2>

        <p>
          Prices from Zimbabwean retailers. Official statistics from ZIMSTAT. The electricity tariff
          from ZETDC. Rent from houses listed on{' '}
          <a href={FAMILY_RENT.source.url} target="_blank" rel="noopener noreferrer">{FAMILY_RENT.source.name}</a>.
          Contributions from readers.
        </p>

        <div className="liz-prose__actions">
          <Button href="/plan" variant="filled" trailingIcon="arrow_forward">
            Build your monthly picture
          </Button>
          <Button href="/contribute" variant="text" icon="add_circle">
            Contribute a price
          </Button>
        </div>
      </div>
    </div>
  )
}
