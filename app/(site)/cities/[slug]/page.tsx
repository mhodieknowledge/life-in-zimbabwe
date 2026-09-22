import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { db, schema } from '@/lib/db'
import { eq } from 'drizzle-orm'
import { provincialInflation, itemsAtLocation } from '@/lib/db/queries'
import { computeBudget, type Budget, type Lifestyle } from '@/lib/calc/budget'
import { estimateHousing, suggestHome } from '@/lib/calc/housing'
import { formatRange, CONFIDENCE_LABEL, type Confidence } from '@/lib/calc/range'
import { fmtMoney, fmtDate } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Chip, Button, Icon, EmptyState, type ChipTone } from '@/components/ui'
import { MetricWidget, PriceRow, PriceList, StatusChip } from '@/components/data'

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

/**
 * The households this page prices, and the engine it prices them with.
 *
 * It used to run `computeHouseholdAffordability` while the planner and
 * the comparison ran `computeBudget`. Two engines for one question is
 * not a duplicate page, it is a correctness problem, and this one had
 * gone wrong in the worst available way: for a family of four it
 * reported US$356 a month in Harare, in Bulawayo and in Mutare — the
 * same figure in three cities, because its housing line returned zero
 * with a warning attached, and the page rendered the total as its
 * headline and dropped the warning on the floor.
 *
 * The planner says US$810 for that household in Harare. A reader who
 * found this page from a search had no way to know which of the two
 * numbers their own platform meant, and the cheaper one was the one
 * with the rent missing.
 *
 * So: one engine, bands rather than point figures, the confidence grade
 * each band earned, and a total that says what it leaves out.
 */
const HOUSEHOLDS: { id: string; label: string; adults: number; children: number; lifestyle: Lifestyle }[] = [
  { id: 'single', label: 'Single adult', adults: 1, children: 0, lifestyle: 'balanced' },
  { id: 'couple', label: 'Couple, no children', adults: 2, children: 0, lifestyle: 'balanced' },
  { id: 'family', label: 'Family of four', adults: 2, children: 2, lifestyle: 'essential' },
  { id: 'student', label: 'Student', adults: 1, children: 0, lifestyle: 'essential' },
]

function planHrefFor(h: (typeof HOUSEHOLDS)[number], cityId: string): string {
  return `/plan?cityId=${cityId}&household=${h.adults}:${h.children}&lifestyle=${h.lifestyle}&step=area`
}

const CONFIDENCE_TONE: Record<Confidence, ChipTone> = {
  high: 'positive',
  moderate: 'neutral',
  low: 'caution',
  none: 'critical',
}

/** A budget's band, formatted the way the rest of the site formats one. */
function money(b: Budget): string {
  return formatRange(
    b.total,
    (v) => fmtMoney(v, b.currency, { decimals: 0 }),
    (v) => Math.round(v).toLocaleString('en-US'),
  )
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

  const households = await Promise.all(
    HOUSEHOLDS.map(async (h) => ({
      ...h,
      budget: await computeBudget({
        cityId: loc.id,
        adults: h.adults,
        children: h.children,
        lifestyle: h.lifestyle,
      }),
    })),
  )

  // The headline figure is the household everyone recognises.
  const family = households.find((h) => h.id === 'family') ?? households[0]

  /* What the rent here actually rests on.
   *
   * Rent is roughly two-thirds of every figure below it, and in
   * Zimbabwe it is the one line nobody can observe — property portals
   * do not permit collection. A page that leads with four monthly
   * totals and never mentions where their largest component came from
   * is four confident claims resting on one unexamined number. */
  const familyComplete = family.budget.completeness.complete

  const home = suggestHome(2, 2)
  const rent = await estimateHousing({
    cityId: loc.id,
    propertyType: home.propertyType,
    bedrooms: home.bedrooms,
  })

  return (
    <div className="page" style={{ paddingBottom: 40 }}>
      <PageHeader
        breadcrumb={[{ label: 'Cities', href: '/cities' }, { label: loc.name, href: `/cities/${loc.id}` }]}
        eyebrow={loc.kind}
        title={loc.name}
        /* No headline figure when the figure has a hole in it.
           A band across the top of the page is read as the answer, and
           the platform's own rule is that a total is never presented as
           complete when a major category is missing. Correcting it two
           blocks down is not the same as not claiming it. */
        metric={familyComplete ? money(family.budget) : undefined}
        metricUnit={familyComplete ? 'a month · family of four' : undefined}
        chips={
          <>
            {familyComplete ? (
              <Chip tone={CONFIDENCE_TONE[family.budget.confidence]} icon="shield">
                {CONFIDENCE_LABEL[family.budget.confidence]}
              </Chip>
            ) : (
              <Chip tone="critical" icon="warning">
                No monthly total — {family.budget.completeness.missing
                  .filter((m) => m.major)
                  .map((m) => m.label.toLowerCase())
                  .join(' and ')} not held
              </Chip>
            )}
            {(zwg ?? usd) && (zwg ?? usd)!.name !== loc.name && (
              <Chip icon="public">{(zwg ?? usd)!.name} province</Chip>
            )}
            {loc.population != null && <Chip icon="group">{loc.population.toLocaleString()} people</Chip>}
            {local.length === 0 && <StatusChip status="none" size="md" />}
          </>
        }
        action={
          <Button href={`/compare?from=${loc.id}`} variant="outlined" icon="compare_arrows">
            Compare
          </Button>
        }
      />

      {/* What the figures rest on, before the figures ---------------
          Rent is most of every total below and the one line nobody in
          Zimbabwe can observe, so it is stated first rather than left
          for whoever expands a disclosure. */}
      <section style={{ marginTop: 24 }}>
        <Card variant="filled" padding={18}>
          <div style={{ display: 'flex', gap: 10 }}>
            <Icon name="home_work" size={18} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 2 }} />
            <div>
              <p className="t-sm" style={{ fontWeight: 650 }}>
                {rent
                  ? `Rent for a ${home.bedrooms}-bedroom ${home.propertyType} here: ${formatRange(rent.range, (v) => fmtMoney(v, rent.currency, { decimals: 0 }), (v) => Math.round(v).toLocaleString())} a month`
                  : `No rent band is held for ${loc.name}`}
              </p>
              <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>
                {rent ? (
                  <>
                    {rent.basisNote}{' '}
                    {rent.sourceKind === 'editorial'
                      ? 'That is a compiled reference range rather than observed lettings, so it is the weakest number on this page and the largest.'
                      : `Based on ${rent.observations} ${rent.observations === 1 ? 'listing' : 'listings'}${rent.observedAt ? `, most recent ${fmtDate(rent.observedAt)}` : ''}. An asking price is not a rent paid.`}{' '}
                    Every total below moves with it.
                  </>
                ) : (
                  <>
                    The totals below leave housing out entirely rather than guessing at it, so they
                    are not a cost of living — they are everything except the biggest part of one.
                  </>
                )}{' '}
                <a href="/contribute" className="liz-link">Know what a place here lets for?</a>
              </p>
              <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 8 }}>
                {localCount > 0
                  ? `${localCount.toLocaleString()} price${localCount === 1 ? '' : 's'} recorded in ${loc.name} itself. Everything else on this page is a national figure.`
                  : `No price has ever been recorded in ${loc.name} itself, so every figure here except the rent band is national.`}
              </p>
            </div>
          </div>
        </Card>
      </section>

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
          subtitle="Four common households, through the same engine as the planner. Bands, because our data is thinner than a single figure implies."
          action="Work out your own"
          actionHref={`/plan?cityId=${loc.id}&step=area`}
        />

        <div className="liz-grid-metrics">
          {households.map((h) => {
            const missing = h.budget.completeness.missing.filter((m) => m.major)
            return (
              <Card key={h.id} href={planHrefFor(h, loc.id)} variant="outlined" padding={18}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <span className="t-label">{h.label}</span>
                  <Icon name="arrow_forward" size={16} style={{ color: 'var(--text-3)' }} />
                </div>
                <p className="t-metric num" style={{ marginTop: 10 }}>{money(h.budget)}</p>
                <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 4 }}>
                  typically {fmtMoney(h.budget.total.typical, h.budget.currency, { decimals: 0 })}
                </p>
                {/* An incomplete total is a correction, not a footnote —
                    which is the whole reason this page was rebuilt. */}
                {missing.length > 0 && (
                  <p className="t-xs" style={{ color: 'var(--caution)', fontWeight: 600, marginTop: 6 }}>
                    Excludes {missing.map((m) => m.label.toLowerCase()).join(' and ')} — the real cost is higher
                  </p>
                )}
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
                meta={[]}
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
