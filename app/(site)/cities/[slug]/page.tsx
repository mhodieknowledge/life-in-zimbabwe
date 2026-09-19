import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { db, schema } from '@/lib/db'
import { eq } from 'drizzle-orm'
import { provincialInflation, itemsAtLocation } from '@/lib/db/queries'
import { computeHouseholdAffordability } from '@/lib/calc/household'
import { archetypeProfile, ARCHETYPES, profileToQuery } from '@/lib/calc/profile'
import { fmtMoney, relativeAge } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, Icon, EmptyState } from '@/components/ui'
import { MetricWidget, PriceRow, PriceList, StatusChip, Meta } from '@/components/data'

/* Cached and revalidated rather than rebuilt per request. Collectors
   run at most daily, so serving a five-minute-old page costs nothing in
   accuracy and turns every navigation from a round trip to the database
   into a static serve. */
export const revalidate = 300

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const loc = await db.select().from(schema.locations).where(eq(schema.locations.id, slug)).get()
  if (!loc) return { title: 'Place not found' }
  return {
    title: `Cost of living in ${loc.name}`,
    description: `Household costs, provincial inflation and local prices for ${loc.name}.`,
  }
}

export default async function CityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const loc = await db.select().from(schema.locations).where(eq(schema.locations.id, slug)).get()
  if (!loc) notFound()

  const zwg = (await provincialInflation('ZWG')).find((p) => p.locationId === loc.province)
  const usd = (await provincialInflation('USD')).find((p) => p.locationId === loc.province)

  // Walk the whole subtree: prices are tagged to markets (Mbare Musika),
  // which sit under a city, which sits under a province.
  const all = await db.select().from(schema.locations).all()
  const descendants: typeof all = []
  const queue = [loc.id]
  while (queue.length) {
    const id = queue.shift()!
    for (const l of all) {
      if (l.parentId === id) {
        descendants.push(l)
        queue.push(l.id)
      }
    }
  }
  const children = descendants
  const localIds = [loc.id, ...descendants.map((c) => c.id)]
  const local = await itemsAtLocation(localIds, 18)
  const localCount = local.reduce((s, i) => s + i.n, 0)

  const archetypes = await Promise.all(
    ARCHETYPES.map(async (a) => {
      const profile = archetypeProfile(a.id, { locationId: loc.id })
      const { cost } = await computeHouseholdAffordability(profile, 'USD')
      return { ...a, profile, cost }
    }),
  )

  // The headline figure is the household everyone recognises.
  const family = archetypes.find((a) => a.id === 'family') ?? archetypes[0]

  return (
    <div className="page" style={{ paddingBottom: 40 }}>
      <PageHeader
        breadcrumb={[{ label: 'Cities', href: '/cities' }, { label: loc.name, href: `/cities/${loc.id}` }]}
        eyebrow={loc.kind}
        title={loc.name}
        metric={fmtMoney(family.cost.total, family.cost.currency, { decimals: 0 })}
        metricUnit="per month · family of four"
        chips={
          <>
            {(zwg ?? usd) && (zwg ?? usd)!.name !== loc.name && (
              <Chip icon="public">{(zwg ?? usd)!.name} province</Chip>
            )}
            {loc.population != null && <Chip icon="group">{loc.population.toLocaleString()} people</Chip>}
            {local.length > 0
              ? <Chip tone="primary" icon="database">{localCount.toLocaleString()} local prices</Chip>
              : <StatusChip status="none" size="md" />}
          </>
        }
        action={
          <Button href={`/compare?mode=city&cityA=${loc.id}`} variant="outlined" icon="compare_arrows">
            Compare
          </Button>
        }
      />

      {(zwg || usd) && (
        <section style={{ marginTop: 28 }}>
          <SectionHeader title="Provincial inflation" subtitle="ZIMSTAT, year on year." />
          <div className="liz-grid-metrics stagger">
            {zwg && (
              <MetricWidget label="ZiG" value={`${zwg.yoy.toFixed(1)}%`} unit="year on year"
                            trend={zwg.mom} sub={`${zwg.name} province`} status="official" icon="account_balance_wallet" />
            )}
            {usd && (
              <MetricWidget label="US dollar" value={`${usd.yoy.toFixed(1)}%`} unit="year on year"
                            trend={usd.mom} sub={`${usd.name} province`} status="official" icon="currency_exchange" />
            )}
          </div>
        </section>
      )}

      <section style={{ marginTop: 52 }}>
        <SectionHeader
          title="Monthly household cost"
          subtitle="Four common households, priced with the data we hold."
          action="Build your own"
          actionHref="/build"
        />

        <div className="liz-grid-metrics">
          {archetypes.map((a) => {
            const gaps = a.cost.lines.filter((l) => l.amount === 0 && l.warnings.length)
            return (
              <Card key={a.id} href={`/build?${profileToQuery(a.profile)}`} variant="outlined" padding={18}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <span className="t-label">{a.label}</span>
                  <Icon name="arrow_forward" size={16} style={{ color: 'var(--text-3)' }} />
                </div>
                <p className="t-metric num" style={{ marginTop: 10 }}>
                  {fmtMoney(a.cost.total, a.cost.currency, { decimals: 0 })}
                </p>
                <Meta
                  parts={[
                    `${a.cost.lines.filter((l) => l.amount > 0).length} categories`,
                    gaps.length > 0 ? `${gaps.length} unpriced` : null,
                  ]}
                  className="mt-1"
                />
              </Card>
            )
          })}
        </div>
      </section>

      <section style={{ marginTop: 52 }}>
        <SectionHeader
          title="Prices recorded here"
          subtitle={
            local.length > 0 && children.length > 0
              ? `${loc.name} and ${children.length} place${children.length === 1 ? '' : 's'} within it.`
              : undefined
          }
          action={local.length > 0 ? 'All prices' : undefined}
          actionHref="/cost-of-living"
        />

        {local.length > 0 ? (
          <PriceList>
            {local.map((i) => (
              <PriceRow
                key={i.id}
                name={i.name}
                unit={i.unit}
                price={fmtMoney(i.median, i.currency)}
                range={i.min !== i.max ? `${fmtMoney(i.min, i.currency)}–${fmtMoney(i.max, i.currency)}` : null}
                meta={[relativeAge(i.observedAt), `${i.n} obs`, i.retailers > 0 ? `${i.retailers} seller${i.retailers === 1 ? '' : 's'}` : '']}
              />
            ))}
          </PriceList>
        ) : (
          <EmptyState
            icon="location_on"
            title={`No prices recorded in ${loc.name}`}
            action="Add a price"
            actionHref="/contribute"
          />
        )}
      </section>
    </div>
  )
}
