import Link from 'next/link'
import type { Metadata } from 'next'
import { locations, provincialInflation } from '@/lib/db/queries'
import { db, schema } from '@/lib/db'
import { SectionHead, Ledger, LedgerRow, Badge, GapNotice } from '@/components/data/ui'
import { ZimbabweMap } from '@/components/charts/ZimbabweMap'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Cities and provinces',
  description:
    'How living costs and official inflation differ across Zimbabwe, province by province and city by city.',
}

export default function CitiesPage() {
  const cities = locations('city')
  const zwg = provincialInflation('ZWG')
  const usd = provincialInflation('USD')

  const obs = db.select().from(schema.priceObservations).all()
  const byLocation = new Map<string, number>()
  for (const o of obs) {
    if (!o.locationId) continue
    byLocation.set(o.locationId, (byLocation.get(o.locationId) ?? 0) + 1)
  }
  // Roll market-level observations up to their parent city.
  const allLocations = db.select().from(schema.locations).all()
  for (const l of allLocations) {
    if (l.kind === 'market' && l.parentId && byLocation.has(l.id)) {
      byLocation.set(l.parentId, (byLocation.get(l.parentId) ?? 0) + byLocation.get(l.id)!)
    }
  }

  return (
    <div className="wrap py-10 md:py-14">
      <header className="max-w-[62ch]">
        <p className="unit-label mb-3">Place</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">Zimbabwe is not one market</h1>
        <p className="mt-4 text-[17px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          Official inflation is published for all ten provinces, and the spread between them is
          wider than the national figure suggests. Our own price observations are concentrated in
          Harare, and the map shows that honestly.
        </p>
      </header>

      <section className="mt-10 grid gap-10 md:grid-cols-[minmax(0,30rem)_1fr]">
        <div>
          <p className="unit-label mb-3">Year-on-year ZiG inflation by province</p>
          <ZimbabweMap values={Object.fromEntries(zwg.map((p) => [p.locationId, p.yoy]))} unit="%" />
        </div>

        <div>
          <SectionHead title="Provinces" />
          <Ledger>
            {zwg.map((p) => {
              const u = usd.find((x) => x.locationId === p.locationId)
              return (
                <LedgerRow
                  key={p.locationId}
                  label={p.name}
                  sub={u ? `ZiG ${p.yoy.toFixed(1)}% · USD ${u.yoy.toFixed(1)}% year on year` : undefined}
                  meta={<Badge tone="official">ZIMSTAT</Badge>}
                  value={<span>{p.yoy.toFixed(1)}%</span>}
                />
              )
            })}
          </Ledger>
        </div>
      </section>

      <section className="mt-14">
        <SectionHead
          title="Cities"
          lede="Where we hold observations tied to a specific place. Most of our current price data comes from Mbare Musika in Harare."
        />
        <Ledger>
          {cities
            .slice()
            .sort((a, b) => (byLocation.get(b.id) ?? 0) - (byLocation.get(a.id) ?? 0) || (b.population ?? 0) - (a.population ?? 0))
            .map((c) => {
              const n = byLocation.get(c.id) ?? 0
              return (
                <LedgerRow
                  key={c.id}
                  label={
                    n > 0 ? (
                      <Link href={`/cities/${c.id}`} className="no-underline hover:underline">{c.name}</Link>
                    ) : (
                      <span style={{ color: 'var(--ink-mute)' }}>{c.name}</span>
                    )
                  }
                  sub={`${zwg.find((p) => p.locationId === c.province)?.name ?? c.province}${c.population ? ` · population ${c.population.toLocaleString()}` : ''}`}
                  value={
                    n > 0
                      ? <span>{n.toLocaleString()}<span className="unit-label ml-1">observations</span></span>
                      : <span className="unit-label">no local prices yet</span>
                  }
                  muted={n === 0}
                />
              )
            })}
        </Ledger>
      </section>

      <GapNotice>
        <strong>Where this is weak.</strong> Provincial inflation is official and covers the whole
        country. Our own observed prices do not: they are overwhelmingly Harare. We could infer
        other cities&rsquo; prices by applying provincial inflation to Harare levels, but that
        would be modelling dressed up as observation, so we do not.{' '}
        <Link href="/contribute">Prices from Bulawayo, Mutare, Gweru and elsewhere</Link> would
        change that faster than anything else.
      </GapNotice>
    </div>
  )
}
