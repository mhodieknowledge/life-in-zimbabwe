import type { Metadata } from 'next'
import { locations, provincialInflation } from '@/lib/db/queries'
import { db, schema } from '@/lib/db'
import { PageHeader, SectionHeader, Card, Chip, Icon } from '@/components/ui'
import { KeyValue, StatusChip } from '@/components/data'
import { ZimbabweMap } from '@/components/charts/ZimbabweMap'
import { ChartCard } from '@/components/charts'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Cities & provinces',
  description: 'How living costs and official inflation differ across Zimbabwe.',
}

export default function CitiesPage() {
  const cities = locations('city')
  const zwg = provincialInflation('ZWG')
  const usd = provincialInflation('USD')

  const obs = db.select().from(schema.priceObservations).all()
  const all = db.select().from(schema.locations).all()
  const byLoc = new Map<string, number>()
  for (const o of obs) if (o.locationId) byLoc.set(o.locationId, (byLoc.get(o.locationId) ?? 0) + 1)
  for (const l of all) {
    if (l.kind === 'market' && l.parentId && byLoc.has(l.id)) {
      byLoc.set(l.parentId, (byLoc.get(l.parentId) ?? 0) + byLoc.get(l.id)!)
    }
  }

  const provinceName = new Map(zwg.map((p) => [p.locationId, p.name]))

  return (
    <div className="page" style={{ paddingBottom: 40 }}>
      <PageHeader
        eyebrow="Place"
        title="Cities & provinces"
        chips={<><Chip tone="primary" icon="verified">ZIMSTAT</Chip><Chip icon="public">10 provinces</Chip></>}
      />

      <section style={{ marginTop: 28 }}>
        <div className="liz-split">
          <ChartCard title="Inflation by province" meta={<p className="t-xs" style={{ color: 'var(--text-3)' }}>Year-on-year, ZiG</p>}>
            <ZimbabweMap
              values={Object.fromEntries(zwg.map((p) => [p.locationId, p.yoy]))}
              unit="%"
              title="Year-on-year ZiG inflation by province"
            />
          </ChartCard>

          <Card variant="outlined" padding={18}>
            <p className="t-label" style={{ marginBottom: 6 }}>Provinces</p>
            {zwg.map((p) => {
              const u = usd.find((x) => x.locationId === p.locationId)
              return (
                <KeyValue
                  key={p.locationId}
                  label={p.name}
                  sub={u ? `USD ${u.yoy.toFixed(1)}%` : undefined}
                  value={`${p.yoy.toFixed(1)}%`}
                />
              )
            })}
          </Card>
        </div>
      </section>

      <section style={{ marginTop: 52 }}>
        <SectionHeader title="Cities" subtitle="Where we hold prices tied to a place." />
        <div className="liz-grid-cats">
          {cities
            .slice()
            .sort((a, b) => (byLoc.get(b.id) ?? 0) - (byLoc.get(a.id) ?? 0) || (b.population ?? 0) - (a.population ?? 0))
            .map((c) => {
              const n = byLoc.get(c.id) ?? 0
              return (
                <Card key={c.id} href={n > 0 ? `/cities/${c.id}` : undefined} variant="outlined" padding={16} style={n === 0 ? { opacity: 0.6 } : undefined}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span
                      style={{
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                        width: 36, height: 36, borderRadius: 'var(--radius-sm)',
                        background: 'var(--surface-2)', color: 'var(--text-2)', flexShrink: 0,
                      }}
                    >
                      <Icon name="location_on" size={19} />
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <p className="t-body" style={{ fontWeight: 600 }}>{c.name}</p>
                      <p className="t-xs" style={{ color: 'var(--text-3)' }}>
                        {provinceName.get(c.province ?? '') ?? c.province}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      {n > 0 ? (
                        <>
                          <p className="t-metric-sm num">{n.toLocaleString()}</p>
                          <p className="t-xs" style={{ color: 'var(--text-3)' }}>prices</p>
                        </>
                      ) : (
                        <StatusChip status="none" />
                      )}
                    </div>
                  </div>
                </Card>
              )
            })}
        </div>
      </section>
    </div>
  )
}
