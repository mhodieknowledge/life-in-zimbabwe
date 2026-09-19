import type { Metadata } from 'next'
import { sourceCatalogue, dataCoverage } from '@/lib/db/queries'
import { relativeAge, fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Disclosure, Icon } from '@/components/ui'
import { KeyValue, Meta } from '@/components/data'

/* Cached and revalidated rather than rebuilt per request. Collectors
   run at most daily, so serving a five-minute-old page costs nothing in
   accuracy and turns every navigation from a round trip to the database
   into a static serve. */
export const revalidate = 300

export const metadata: Metadata = {
  title: 'Sources',
  description: 'Every source Life in Zim uses, and the ones it deliberately does not.',
}

const KIND_TONE = { official: 'primary', community: 'positive', editorial: 'caution' } as const

/** Sources we can reach but do not take. Short reasons, not essays. */
const EXCLUDED = [
  { name: 'PropertyBook', reason: 'robots.txt disallows /residential/', tag: 'Disallowed' },
  { name: 'Property.co.zw', reason: '403 to automated requests', tag: 'Blocked' },
  { name: 'Classifieds.co.zw', reason: '403 to automated requests', tag: 'Blocked' },
  { name: 'SPAR Zimbabwe', reason: 'catalogue only via a disallowed /api/ path', tag: 'Disallowed' },
  { name: 'ZimBuyer', reason: 'diaspora pricing carries remittance margins', tag: 'Excluded' },
  { name: 'Reserve Bank of Zimbabwe', reason: 'bot protection blocks collection', tag: 'Unreachable' },
  { name: 'Pricelyst', reason: 'placeholder site, not operating', tag: 'No data' },
]

export default async function SourcesPage() {
  const sources = await sourceCatalogue()
  const coverage = await dataCoverage()
  const active = sources.filter((s) => s.isActive)

  return (
    <div className="page page-narrow" style={{ paddingBottom: 40 }}>
      <PageHeader
        breadcrumb={[{ label: 'Data', href: '/data' }]}
        eyebrow="Provenance"
        title="Sources"
        metric={coverage.observations.toLocaleString()}
        metricUnit="observations"
        chips={<><Chip icon="database">{active.length} active</Chip><Chip icon="schedule">{relativeAge(coverage.latest)}</Chip></>}
      />

      <section style={{ marginTop: 28 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {active.map((s) => (
            <Card key={s.id} variant="outlined" padding={16}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {s.homepageUrl ? (
                      <a href={s.homepageUrl} target="_blank" rel="noopener nofollow" className="t-body liz-sourcelink" style={{ fontWeight: 600 }}>
                        {s.name}
                      </a>
                    ) : (
                      <span className="t-body" style={{ fontWeight: 600 }}>{s.name}</span>
                    )}
                    <Chip tone={(KIND_TONE as Record<string, 'primary' | 'positive' | 'caution'>)[s.kind] ?? 'neutral'} size="sm">
                      {s.kind}
                    </Chip>
                  </div>
                  <Meta
                    parts={[
                      s.fetches > 0 ? `${s.fetches.toLocaleString()} requests` : null,
                      s.lastFetch ? `checked ${relativeAge(new Date(s.lastFetch * 1000).toISOString().slice(0, 10))}` : null,
                      s.latestObserved ? `latest ${fmtDate(s.latestObserved)}` : null,
                    ]}
                    className="mt-1"
                  />
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <p className="t-metric-sm num">{(s.observations + s.statistics).toLocaleString()}</p>
                  <p className="t-xs" style={{ color: 'var(--text-3)' }}>rows</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section style={{ marginTop: 44 }}>
        <SectionHeader title="Not used" subtitle="Reachable, but not taken." />
        <Card variant="filled" padding={18}>
          {EXCLUDED.map((e) => (
            <KeyValue key={e.name} label={e.name} sub={e.reason} value={<Chip size="sm">{e.tag}</Chip>} muted />
          ))}
        </Card>
      </section>

      <section style={{ marginTop: 32 }}>
        <Disclosure label="How we collect" tone="quiet">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <KeyValue label="robots.txt" value="Re-read before every run" />
            <KeyValue label="Rate" value="1 request/second/host" muted />
            <KeyValue label="Identity" value="Named user agent + contact" muted />
            <KeyValue label="Audit" value="Every request logged" muted />
            <KeyValue label="Dates" value="Observed, not collected" muted />
          </div>
        </Disclosure>
      </section>
    </div>
  )
}
