import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { db, schema } from '@/lib/db'
import { eq } from 'drizzle-orm'
import { provincialInflation, itemsInCategory } from '@/lib/db/queries'
import { computeHouseholdAffordability } from '@/lib/calc/household'
import { archetypeProfile, ARCHETYPES, profileToQuery } from '@/lib/calc/profile'
import { fmtMoney, relativeAge } from '@/lib/format'
import { SectionHead, Ledger, LedgerRow, Badge, GapNotice, StatRow } from '@/components/data/ui'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const loc = db.select().from(schema.locations).where(eq(schema.locations.id, slug)).get()
  if (!loc) return { title: 'Place not found' }
  return {
    title: `Cost of living in ${loc.name}`,
    description: `What a household spends in ${loc.name}, official provincial inflation, and the prices we hold for this area.`,
  }
}

export default async function CityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const loc = db.select().from(schema.locations).where(eq(schema.locations.id, slug)).get()
  if (!loc) notFound()

  const zwg = provincialInflation('ZWG').find((p) => p.locationId === loc.province)
  const usd = provincialInflation('USD').find((p) => p.locationId === loc.province)

  const children = db.select().from(schema.locations).where(eq(schema.locations.parentId, loc.id)).all()
  const localIds = [loc.id, ...children.map((c) => c.id)]
  const obs = db.select().from(schema.priceObservations).all()
    .filter((o) => o.locationId && localIds.includes(o.locationId))

  const archetypes = ARCHETYPES.map((a) => {
    const profile = archetypeProfile(a.id, { locationId: loc.id })
    const { cost } = computeHouseholdAffordability(profile, 'USD')
    return { ...a, profile, cost }
  })

  const produce = itemsInCategory('food-produce', 14)

  return (
    <div className="wrap py-10 md:py-14">
      <nav aria-label="Breadcrumb" className="mb-4 text-[13px]" style={{ color: 'var(--ink-mute)' }}>
        <Link href="/cities" className="no-underline hover:underline">Cities</Link>
        <span aria-hidden="true"> / </span>
        <span>{loc.name}</span>
      </nav>

      <header className="max-w-[62ch]">
        <p className="unit-label mb-3">{loc.kind}</p>
        <h1 className="text-[clamp(1.9rem,5vw,3rem)]">Living costs in {loc.name}</h1>
        {loc.population && (
          <p className="mt-3 text-[15px]" style={{ color: 'var(--ink-mute)' }}>
            Population approximately {loc.population.toLocaleString()}.
          </p>
        )}
      </header>

      {(zwg || usd) && (
        <section className="mt-10">
          <SectionHead
            eyebrow="Official statistics"
            title={`Inflation in ${zwg?.name ?? usd?.name} province`}
            lede="Published by ZIMSTAT for the province this city sits in. This is the most reliable measure of local price change we have."
          />
          <div className="grid gap-x-10 md:grid-cols-2">
            {zwg && (
              <StatRow label="ZiG · year on year" figure={`${zwg.yoy.toFixed(1)}%`}
                       delta={`${zwg.mom > 0 ? '+' : ''}${zwg.mom.toFixed(1)}% m/m`}
                       deltaTone={zwg.mom > 0 ? 'up' : zwg.mom < 0 ? 'down' : 'flat'}
                       note={<Badge tone="official">ZIMSTAT</Badge>} />
            )}
            {usd && (
              <StatRow label="US dollar · year on year" figure={`${usd.yoy.toFixed(1)}%`}
                       delta={`${usd.mom > 0 ? '+' : ''}${usd.mom.toFixed(1)}% m/m`}
                       deltaTone={usd.mom > 0 ? 'up' : usd.mom < 0 ? 'down' : 'flat'}
                       note={<Badge tone="official">ZIMSTAT</Badge>} />
            )}
          </div>
        </section>
      )}

      <section className="mt-14">
        <SectionHead
          title={`What a household costs in ${loc.name}`}
          lede="Four common situations, priced with the data we hold. Totals exclude anything we cannot calculate, and say so."
        />
        <Ledger>
          {archetypes.map((a) => {
            const gaps = a.cost.lines.filter((l) => l.amount === 0 && l.warnings.length)
            return (
              <LedgerRow
                key={a.id}
                label={<Link href={`/build?${profileToQuery(a.profile)}`} className="no-underline hover:underline">{a.label}</Link>}
                sub={a.description}
                meta={
                  gaps.length > 0 ? (
                    <span className="text-[11px]" style={{ color: 'var(--warn)' }}>
                      excludes {gaps.map((g) => g.categoryName.toLowerCase()).join(', ')}
                    </span>
                  ) : undefined
                }
                value={fmtMoney(a.cost.total, a.cost.currency, { decimals: 2 })}
              />
            )
          })}
        </Ledger>
      </section>

      {obs.length > 0 ? (
        <section className="mt-14">
          <SectionHead
            eyebrow="Local observations"
            title={`${obs.length.toLocaleString()} prices recorded in ${loc.name}`}
            lede={children.length > 0 ? `Including ${children.map((c) => c.name).join(', ')}.` : undefined}
          />
          <Ledger>
            {produce.slice(0, 12).map((i) => (
              <LedgerRow
                key={i.id}
                label={i.name}
                sub={i.unit ? `per ${i.unit}` : undefined}
                meta={<span className="text-[11px]" style={{ color: 'var(--ink-mute)' }}>{relativeAge(i.observedAt)} · {i.n} observation{i.n === 1 ? '' : 's'}</span>}
                value={fmtMoney(i.median, i.currency)}
              />
            ))}
          </Ledger>
          <p className="mt-4 text-[13px]"><Link href="/cost-of-living/food-produce">All fresh produce prices →</Link></p>
        </section>
      ) : (
        <GapNotice>
          <strong>No prices recorded here yet.</strong> The household figures above use national
          prices, so they do not reflect anything specific to {loc.name}. Provincial inflation
          above is real and local; the prices are not.{' '}
          <Link href="/contribute">Adding a price from {loc.name}</Link> would start changing that.
        </GapNotice>
      )}

      <p className="mt-10 text-[13px]">
        <Link href={`/compare?mode=city&cityA=${loc.id}`}>Compare {loc.name} with another city →</Link>
      </p>
    </div>
  )
}
