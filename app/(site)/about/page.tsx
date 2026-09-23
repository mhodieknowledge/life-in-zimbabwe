import type { Metadata } from 'next'
import Image from 'next/image'
import { PageHeader, Button, Icon } from '@/components/ui'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'About',
  description: 'What ZiMINDEX is, who it is for, and the position it takes on data.',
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

        <p>
          Prices are the raw material, not the product. The product is what you get when real
          prices meet a household, an income and a date, with the arithmetic left open to
          inspection.
        </p>

        <h2>The one rule</h2>

        <p>
          No figure here is invented. Every number on this site is either something we observed and
          recorded with a date, something published by an official source, or something you told us
          about your own life. Nothing is filled in to make a total look complete.
        </p>

        <p>
          That rule does real work, and it costs us. We hold no rent figures for anywhere in
          Zimbabwe: rental listings cannot be collected, and the reference bands this site once
          carried were compiled rather than observed, so they were removed rather than dressed up.
          The same goes for anything presented by city. All but a handful of our price observations
          were collected nationally, never tied to a place — so a figure labelled with a city name
          would have been a national number wearing a local badge. Those pages are gone.
        </p>

        <p>
          What is left is smaller and true. When a cost cannot be worked out, the total says it is
          short rather than quietly counting the gap as zero.
        </p>

        <h2>Currencies and rates</h2>

        <p>
          Zimbabwe has more than one answer to what something costs, depending on the currency and
          which rate you get. Official, interbank, cash and retailer rates are held separately and
          never treated as interchangeable, and a price always carries the currency it was observed
          in.
        </p>

        <h2>Who it is for</h2>

        <p>
          Households working out whether an income covers a month. People sending money home and
          wanting to know what it buys. Anyone negotiating a wage who needs to know what that wage
          means in practice. And researchers and journalists who need a figure they can cite with a
          date against it.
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
          <p className="liz-founder__line">
            ZiMINDEX is designed, built and run by Knowledge Mhodi.
          </p>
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
          Prices are collected from Zimbabwean retailers. Official statistics come from ZIMSTAT, the
          Zimbabwe National Statistics Agency. The electricity tariff is ZETDC&rsquo;s published
          stepped tariff. Contributions from readers fill gaps that collection cannot reach.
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
