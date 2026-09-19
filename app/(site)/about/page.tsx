import type { Metadata } from 'next'
import { dataCoverage, rateSpread } from '@/lib/db/queries'
import { fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, Icon } from '@/components/ui'
import { MetricWidget } from '@/components/data'

/* Cached and revalidated rather than rebuilt per request. Collectors
   run at most daily, so serving a five-minute-old page costs nothing in
   accuracy and turns every navigation from a round trip to the database
   into a static serve. */
export const revalidate = 300

export const metadata: Metadata = {
  title: 'About',
  description: 'What Life in Zim is, who it is for, and the data ethics position behind it.',
}

const AUDIENCES: [string, string, string][] = [
  ['Households deciding something', 'Whether a salary covers a city, what a car really adds, whether to move.', 'home_work'],
  ['People sending money home', 'What a remittance actually buys, at which rate.', 'currency_exchange'],
  ['Employers and negotiators', 'What a wage means in a specific place, in a specific currency.', 'balance'],
  ['Researchers and journalists', 'Sourced, dated figures with the methodology stated.', 'analytics'],
]

export default async function About() {
  const coverage = await dataCoverage()
  const spread = await rateSpread()

  return (
    <div className="page page-narrow" style={{ paddingBottom: 48 }}>
      <PageHeader
        eyebrow="About"
        title="What this is"
        chips={
          <>
            <Chip icon="database">{coverage.observations.toLocaleString()} observations</Chip>
            <Chip icon="public">Zimbabwe</Chip>
          </>
        }
      />

      <Card variant="filled" padding={22} style={{ marginTop: 24 }}>
        <p className="t-body" style={{ color: 'var(--text-2)' }}>
          A cost-of-living intelligence platform for Zimbabwe. It answers a question that sounds
          simple and is not: what does it actually cost to live here, and can a given income cover
          it? Prices are the raw material, not the product — the product is what you get when real
          prices meet official statistics, a household, an income, a place and a date, with the
          arithmetic left inspectable.
        </p>
      </Card>

      {/* Coverage ----------------------------------------------------- */}
      <section style={{ marginTop: 44 }}>
        <SectionHeader title="Where it stands" />
        <div className="liz-grid-metrics stagger">
          <MetricWidget
            label="Price observations"
            value={coverage.observations.toLocaleString()}
            unit={`${coverage.currentObservations.toLocaleString()} current era`}
            icon="database"
          />
          <MetricWidget label="Distinct items" value={coverage.items.toLocaleString()} icon="sell" />
          <MetricWidget label="Official statistics" value={coverage.officialStatistics.toLocaleString()} icon="verified" status="official" />
          <MetricWidget label="Exchange rates" value={coverage.exchangeRates.toLocaleString()} unit="every published basis" icon="currency_exchange" />
        </div>
        <p className="t-xs num" style={{ color: 'var(--text-3)', marginTop: 12 }}>
          {fmtDate(coverage.earliest)} – {fmtDate(coverage.latest)}
        </p>
      </section>

      {/* Strengths and gaps, as chips rather than a confession --------- */}
      <section style={{ marginTop: 44 }}>
        <SectionHeader title="Strong here, thin there" subtitle="Gaps stay visible throughout the interface rather than papered over." />
        <Card variant="outlined" padding={18}>
          <p className="t-label" style={{ marginBottom: 10 }}>Strong</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {['Electricity', 'Fuel', 'Fresh produce', 'Statutory fees', 'Official statistics'].map((s) => (
              <Chip key={s} tone="positive" icon="check_circle">{s}</Chip>
            ))}
          </div>
          <p className="t-label" style={{ margin: '20px 0 10px' }}>Thin or absent</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {['Rent', 'Supermarket staples', 'Outside Harare', 'Kombi fares'].map((s) => (
              <Chip key={s} tone="caution" icon="warning">{s}</Chip>
            ))}
          </div>
          <div style={{ marginTop: 18 }}>
            <Button href="/contribute" variant="tonal" icon="add">Help close a gap</Button>
          </div>
        </Card>
      </section>

      {/* The currency problem ----------------------------------------- */}
      <section style={{ marginTop: 44 }}>
        <SectionHeader title="Why the currency question dominates everything" />
        {spread && (
          <div className="liz-grid-metrics" style={{ marginBottom: 16 }}>
            <MetricWidget label="Official rate" value={spread.official.toFixed(2)} unit="ZiG per USD" status="official" icon="account_balance" />
            <MetricWidget label="Cash rate" value={spread.cash.toFixed(2)} unit="ZiG per USD" icon="local_fire_department" accent />
            <MetricWidget label="Gap" value={`${spread.spreadPct.toFixed(0)}%`} unit="between the two" icon="balance" />
          </div>
        )}
        <Card variant="outlined" padding={20}>
          <p className="t-body" style={{ color: 'var(--text-2)' }}>
            ZIMSTAT publishes three separate inflation rates for the same month because one would
            not describe the country. &ldquo;The price of bread&rdquo; is therefore not a number
            here: it is a number plus a currency plus a rate basis plus a place plus a date. Any
            platform that collapses that into one column throws away the most decision-relevant
            information a household has, so we do not collapse it.
          </p>
          <div style={{ marginTop: 16 }}>
            <Button href="/data/currency" variant="text" trailingIcon="arrow_forward">See every rate in force</Button>
          </div>
        </Card>
      </section>

      {/* Ethics -------------------------------------------------------- */}
      <section style={{ marginTop: 44 }}>
        <SectionHeader title="The data ethics position" />
        <Card variant="outlined" padding={20}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            <Chip icon="shield">robots.txt read every run</Chip>
            <Chip icon="visibility">Refusals published</Chip>
          </div>
          <p className="t-body" style={{ color: 'var(--text-2)' }}>
            If a source adds a restriction tomorrow, collection stops tomorrow without anyone
            changing code. The clearest consequence is rent — usually the largest line in a
            household budget, and the Zimbabwean property portals either disallow crawling their
            residential listings or block automated access outright. So we do not collect rent, and
            we would rather show that hole than fill it with something taken against a
            publisher&rsquo;s wishes.
          </p>
          <p className="t-body" style={{ color: 'var(--text-2)', marginTop: 12 }}>
            We also exclude sources we could take. Diaspora grocery services publish current,
            crawlable Zimbabwean prices, but those carry remittance and delivery margins;
            presenting them as domestic retail would misrepresent what a household here pays.
          </p>
          <div style={{ marginTop: 16 }}>
            <Button href="/data/sources" variant="text" trailingIcon="arrow_forward">
              Every source, including the ones we refuse
            </Button>
          </div>
        </Card>
      </section>

      {/* Audience ------------------------------------------------------ */}
      <section style={{ marginTop: 44 }}>
        <SectionHeader title="Who it is for" />
        <div className="liz-grid-metrics">
          {AUDIENCES.map(([t, d, icon]) => (
            <Card key={t} variant="outlined" padding={18}>
              <Icon name={icon} size={22} style={{ color: 'var(--text-3)' }} />
              <p className="t-body" style={{ fontWeight: 650, marginTop: 10 }}>{t}</p>
              <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>{d}</p>
            </Card>
          ))}
        </div>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 40 }}>
        <Button href="/methodology" variant="tonal" icon="science">Methodology</Button>
        <Button href="/build" variant="text" trailingIcon="arrow_forward">Build your own cost</Button>
      </div>
    </div>
  )
}
