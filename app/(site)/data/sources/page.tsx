import Link from 'next/link'
import type { Metadata } from 'next'
import { sourceCatalogue, dataCoverage } from '@/lib/db/queries'
import { fmtDate, relativeAge } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, Badge, GapNotice } from '@/components/data/ui'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Where our data comes from',
  description:
    'Every source Life in Zim uses, what we take from it, how it is collected, when it was last checked, and the sources we deliberately do not use.',
}

const KIND_TONE: Record<string, 'official' | 'community' | 'estimate' | 'mute'> = {
  official: 'official',
  community: 'community',
  editorial: 'estimate',
  aggregator: 'mute',
  retailer: 'mute',
}

export default function SourcesPage() {
  const sources = sourceCatalogue()
  const coverage = dataCoverage()

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[64ch]">
        <p className="unit-label mb-3">Provenance</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">Where our data comes from</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          Every figure on this site traces back to a recorded HTTP request or a moderated
          contribution. This page lists each source, what we take from it, and what we verified
          about whether we are permitted to.
        </p>
      </header>

      <section className="mt-12">
        <SectionHead title="Active sources" />
        <Ledger>
          {sources.filter((s) => s.isActive).map((s) => (
            <LedgerRow
              key={s.id}
              label={
                <span className="flex flex-wrap items-center gap-2">
                  {s.homepageUrl ? (
                    <a href={s.homepageUrl} target="_blank" rel="noopener nofollow">{s.name}</a>
                  ) : (
                    s.name
                  )}
                  <Badge tone={KIND_TONE[s.kind] ?? 'mute'}>{s.kind}</Badge>
                </span>
              }
              sub={s.licenceNote}
              meta={
                <span className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]" style={{ color: 'var(--ink-mute)' }}>
                  {s.robotsPolicy && <span>robots: {s.robotsPolicy}</span>}
                  {s.fetches > 0 && <span>{s.fetches.toLocaleString()} requests logged</span>}
                  {s.lastFetch && <span>last checked {relativeAge(new Date(s.lastFetch * 1000).toISOString().slice(0, 10))}</span>}
                </span>
              }
              value={
                <span>
                  {(s.observations + s.statistics).toLocaleString()}
                  <span className="unit-label ml-1">rows</span>
                  {s.latestObserved && (
                    <span className="unit-label mt-0.5 block">latest {fmtDate(s.latestObserved)}</span>
                  )}
                </span>
              }
            />
          ))}
        </Ledger>
      </section>

      <section className="mt-14">
        <SectionHead
          eyebrow="Deliberately excluded"
          title="Sources we do not use, and why"
          lede="Being able to take data is not the same as being entitled to, or being right to."
        />
        <Ledger>
          <LedgerRow
            label="PropertyBook — residential rental listings"
            sub="Their robots.txt contains Disallow: /residential/. That is the listings path, so we do not crawl it. This is the single biggest gap in our data and we accept it rather than ignore the instruction."
            meta={<Badge tone="alert">Disallowed by robots.txt</Badge>}
            value=""
            muted
          />
          <LedgerRow
            label="Property.co.zw, Classifieds.co.zw"
            sub="Both return 403 to automated requests. We read that as a clear signal that the operators do not want automated access."
            meta={<Badge>Blocked</Badge>}
            value=""
            muted
          />
          <LedgerRow
            label="SPAR Zimbabwe — product prices"
            sub="Their catalogue is a real, current, domestic price source, but it loads only through an /api/ path their robots.txt disallows. There is no permitted route to the data, so we take none of it."
            meta={<Badge tone="alert">Disallowed by robots.txt</Badge>}
            value=""
            muted
          />
          <LedgerRow
            label="ZimBuyer and diaspora grocery services"
            sub="Reachable and crawlable, but excluded on judgement: these services sell to buyers abroad and their prices carry remittance and delivery margins. Presenting them as domestic retail prices would misrepresent what a household in Zimbabwe pays."
            meta={<Badge>Excluded on judgement</Badge>}
            value=""
            muted
          />
          <LedgerRow
            label="Reserve Bank of Zimbabwe"
            sub="The official rate should come from here, but the site sits behind bot protection that blocks automated collection. We source the official rate from a published aggregator and cross-check it against an independent feed."
            meta={<Badge>Unreachable</Badge>}
            value=""
            muted
          />
          <LedgerRow
            label="Pricelyst"
            sub="Named as a reference point when this project started, but the site currently serves a “Launching Soon” placeholder dated 2024. There is no data to take."
            meta={<Badge>Not operating</Badge>}
            value=""
            muted
          />
        </Ledger>
      </section>

      <section className="mt-14">
        <SectionHead title="How we collect" />
        <ul className="m-0 grid list-none gap-4 p-0 text-[14px] leading-relaxed md:grid-cols-2" style={{ color: 'var(--ink-soft)' }}>
          {[
            ['We read robots.txt before every run', 'Not once at build time. If a source adds a restriction tomorrow, collection stops tomorrow, without anyone changing code.'],
            ['One request per second, per host', 'With exponential backoff on failure and aggressive caching, so re-running costs the source almost nothing.'],
            ['We identify ourselves', 'Every request carries a user agent naming this project and a contact address.'],
            ['Every request is logged', `${coverage.observations > 0 ? 'Each observation links to the exact HTTP request that produced it' : 'Each fetch is recorded'} — URL, status, timestamp, content hash and parser version.`],
            ['We record the date the price was true', 'Separately from the date we collected it. A figure gathered today but published six months ago is shown as six months old.'],
            ['We never silently correct a source', 'Where a source contradicts itself we store what it published and flag the contradiction.'],
          ].map(([t, d]) => (
            <li key={t} className="rule-t pt-3">
              <strong className="block" style={{ color: 'var(--ink)' }}>{t}</strong>
              {d}
            </li>
          ))}
        </ul>
      </section>

      <GapNotice tone="info">
        Life in Zim is not affiliated with any source listed here. Figures taken from other
        publishers are attributed and linked wherever they appear, and official statistics are
        always presented as the publisher&rsquo;s, not ours.
      </GapNotice>

      <p className="mt-6 text-[13px]">
        <Link href="/methodology">How we score confidence and freshness →</Link>
      </p>
    </div>
  )
}
