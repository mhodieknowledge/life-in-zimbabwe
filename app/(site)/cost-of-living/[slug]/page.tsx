import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { categoryBySlug, itemsInCategory, categorySummaries } from '@/lib/db/queries'
import { getSeries } from '@/lib/calc/prices'
import { computeElectricity, loadElectricityTariff } from '@/lib/calc/electricity'
import { fmtMoney, fmtMonth, relativeAge, unitName } from '@/lib/format'
import { seriesEra, REDENOMINATION } from '@/lib/currency'
import { categoryIcon, categorySubtitle, facetsFor, EVERYDAY_GOVERNMENT_FEES, isCollectionArtefact } from '@/lib/taxonomy'
import { shelveBundles } from '@/lib/taxonomy/bundles'
import { TRANSPORT_SIDES, transportSideFor, type TransportSide } from '@/lib/taxonomy'
import { PageHeader, SectionHeader, Button, Chip, Card, Icon, Disclosure, EmptyState, FilterChip } from '@/components/ui'
import { PriceRow, PriceList, StatusChip, KeyValue, Meta } from '@/components/data'
import { TrendChart, StepChart, ChartCard } from '@/components/charts'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const cat = await categoryBySlug(slug)
  if (!cat) return { title: 'Not found' }
  return {
    title: `${cat.name} prices`,
    description: `Current ${cat.name.toLowerCase()} prices in Zimbabwe.`,
  }
}

/**
 * "High volatility" is a word from the data model, not from anyone's
 * life. What a reader wants to know is whether the price moves.
 */
const PRICE_CHANGE_LABEL: Record<string, string> = {
  high: 'Changes often',
  medium: 'Changes now and then',
  low: 'Fairly steady',
  static: 'Rarely changes',
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  const sp = await searchParams
  const one = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))

  const cat = await categoryBySlug(slug)
  if (!cat) notFound()

  const query = (one('q') ?? '').trim()
  const facetId = one('f') ?? 'all'

  const allItems = (await itemsInCategory(cat.id, 400)).filter((i) => !isCollectionArtefact(i.name))
  const facets = facetsFor(cat.id)

  /* Government fees lead with the dozen documents people actually queue
     for. The remaining four hundred statutory fine schedules stay in the
     list below, and stay searchable — they are simply no longer the first
     thing the page says. */
  const everyday =
    cat.id === 'government-fees' && !query && facetId === 'all'
      ? EVERYDAY_GOVERNMENT_FEES.map((f) => ({ fee: f, item: allItems.find((i) => i.id === f.id) }))
          .filter((x): x is { fee: typeof x.fee; item: NonNullable<typeof x.item> } => x.item != null)
      : []
  /* Connectivity is shelved rather than listed: your network, then how
     long the bundle lasts. A flat list of ninety bundles is a dump. */
  const shelves =
    cat.id === 'mobile' && !query && facetId === 'all' ? shelveBundles(allItems) : []

  /* Transport is two different pages wearing one URL: a driver wants the
     diesel price and the tolls, a commuter wants the kombi and inDrive
     fares, and neither wants the other's half. */
  const isTransport = cat.id === 'transport' || cat.id === 'fuel'
  const side = (one('side') ?? 'no-car') as TransportSide
  const sideItems = isTransport && !query ? allItems.filter((i) => transportSideFor(i.name) === side) : []

  const activeFacet = facets.find((f) => f.id === facetId)

  const filtered = allItems
    .filter((i) => (activeFacet ? activeFacet.match.test(i.name) : true))
    .filter((i) => (query ? i.name.toLowerCase().includes(query.toLowerCase()) : true))

  // Long categories (government fees runs to several hundred rows) are
  // paginated rather than rendered in full, which otherwise produces a page
  // tens of thousands of pixels tall.
  const PAGE_SIZE = 40
  const page = Math.max(1, Number(one('p') ?? 1) || 1)
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, totalPages)
  const items = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  const summary = (await categorySummaries()).find((c) => c.id === cat.id)
  const tariff = cat.domain === 'energy' && cat.id === 'electricity' ? await loadElectricityTariff() : null

  // Headline figure: a tariff rate where one exists, otherwise the median
  // across the category. Never a single item's name — statutory fee names
  // run to a full citation and destroy the header.
  const medianOf = (xs: number[]) => {
    if (!xs.length) return null
    const sorted = [...xs].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)]
  }
  const usdItems = allItems.filter((i) => i.currency === 'USD')
  const categoryMedian = medianOf(usdItems.map((i) => i.median))

  const tariffUnitCost = tariff ? (await computeElectricity(150)).value / 150 : null
  const examples = tariff
    ? await Promise.all([100, 300, 600].map(async (k) => ({ k, r: await computeElectricity(k) })))
    : []
  const headline = tariffUnitCost != null
    ? fmtMoney(tariffUnitCost, 'USD', { decimals: 2 })
    : categoryMedian != null
      ? fmtMoney(categoryMedian, 'USD')
      : null
  const headlineUnit = tariff
    ? 'per kWh at 150 units'
    : categoryMedian != null
      ? 'typical'
      : undefined

  // Trend for the longest series held here.
  const trendItem = allItems.slice().sort((a, b) => b.n - a.n)[0]
  const series = trendItem ? await getSeries(trendItem.id) : null
  const chartData = (series?.points ?? []).map((s) => ({
    label: fmtMonth(s.period),
    value: s.value,
    era: seriesEra(s.currency, `${s.period}-01`),
    n: s.n,
  }))

  const base = `/cost-of-living/${slug}`
  const qs = (f: string, pg?: number) => {
    const p = new URLSearchParams()
    if (f !== 'all') p.set('f', f)
    if (query) p.set('q', query)
    if (pg && pg > 1) p.set('p', String(pg))
    const s = p.toString()
    return s ? `${base}?${s}` : base
  }

  return (
    <div className="page" style={{ paddingBottom: 40 }}>
      <PageHeader
        breadcrumb={[{ label: 'Explore', href: '/cost-of-living' }]}
        title={cat.name}
        metric={headline ?? undefined}
        metricUnit={headlineUnit}
        chips={
          <>
            {summary?.latestObserved && <Chip icon="schedule">Updated {relativeAge(summary.latestObserved)}</Chip>}
            {cat.isEssential && <Chip tone="primary">Essential</Chip>}
            <Chip>{PRICE_CHANGE_LABEL[cat.volatility] ?? cat.volatility}</Chip>
            {summary && summary.currentCount > 0 && (
              <Chip tone="positive" icon="check_circle">{summary.currentCount} current</Chip>
            )}
          </>
        }
        action={
          tariff ? (
            <Button href="/calculators/electricity" variant="filled" icon="calculate">Calculate my bill</Button>
          ) : cat.id === 'fuel' ? (
            <Button href="/calculators/fuel" variant="filled" icon="calculate">Trip cost</Button>
          ) : undefined
        }
      />

      {/* ---- Tariff structure, where the category is billed not sold ---- */}
      {tariff && (
        <section style={{ marginTop: 32 }}>
          <ChartCard title="Current tariff">
            <StepChart
              title="ZETDC stepped domestic tariff"
              bands={tariff.bands.map((b) => ({
                from: b.fromUnits,
                to: b.toUnits,
                price: b.unitPrice,
                label: b.toUnits == null ? `${b.fromUnits}+` : `${b.fromUnits}–${b.toUnits}`,
              }))}
              format={(v) => `$${v.toFixed(2)}`}
            />
            <Meta parts={['ZERA approved', `from ${relativeAge(tariff.validFrom)}`, tariff.levyName ? `+${(tariff.levyPct * 100).toFixed(0)}% ${tariff.levyName}` : null]} className="num" />
          </ChartCard>

          <div className="liz-grid-examples" style={{ marginTop: 16 }}>
            {examples.map(({ k, r }) => {
              return (
                <Card key={k} variant="filled" padding={16} href="/calculators/electricity">
                  <p className="t-label">{k} units</p>
                  <p className="t-metric num" style={{ marginTop: 6 }}>
                    {fmtMoney(r.value, r.currency, { decimals: 2 })}
                  </p>
                </Card>
              )
            })}
          </div>
        </section>
      )}

      {/* ---- Search & facets ---- */}
      {allItems.length > 6 && (
        <section style={{ marginTop: 36 }}>
          <form method="get" action={base} className="liz-filterbar">
            <div className="liz-search">
              <Icon name="search" size={18} style={{ color: 'var(--text-3)' }} />
              <input
                type="search"
                name="q"
                defaultValue={query}
                placeholder={`Search ${cat.name.toLowerCase()}`}
                aria-label={`Search ${cat.name}`}
              />
            </div>
            {facetId !== 'all' && <input type="hidden" name="f" value={facetId} />}
            <Button type="submit" variant="tonal" size="md">Search</Button>
          </form>

          {facets.length > 0 && (
            <div className="scroll-x" style={{ display: 'flex', gap: 8, marginTop: 12, paddingBottom: 4 }}>
              <FilterChip href={qs('all')} selected={facetId === 'all'} count={allItems.length}>All</FilterChip>
              {facets.map((f) => (
                <FilterChip
                  key={f.id}
                  href={qs(f.id)}
                  selected={facetId === f.id}
                  count={allItems.filter((i) => f.match.test(i.name)).length}
                >
                  {f.label}
                </FilterChip>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ---- What people actually need, first ---- */}
      {everyday.length > 0 && (
        <section style={{ marginTop: 28 }}>
          <SectionHeader title="Common documents" subtitle="What most people come here for." />
          <div className="liz-grid-docs">
            {everyday.map(({ fee, item }) => (
              <article key={fee.id} className="liz-doccard">
                <span className="liz-doccard__icon" aria-hidden><Icon name={fee.icon} size={22} /></span>
                <h3 className="liz-doccard__name">{fee.label}</h3>
                <p className="liz-doccard__purpose">{fee.purpose}</p>
                <p className="liz-doccard__price num">
                  {fmtMoney(item.median + (fee.alsoPay?.amount ?? 0), item.currency)}
                </p>
                {fee.alsoPay && (
                  <p className="liz-doccard__note">
                    {fmtMoney(item.median, item.currency)} + {fmtMoney(fee.alsoPay.amount, item.currency)}{' '}
                    {fee.alsoPay.label}
                  </p>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {isTransport && !query && (
        <section style={{ marginTop: 24 }}>
          <nav className="liz-sidebar" aria-label="Do you have a car?">
            {TRANSPORT_SIDES.map((t) => (
              <Link
                key={t.id}
                href={`${base}?side=${t.id}`}
                className={`liz-sidetab${side === t.id ? ' is-on' : ''}`}
              >
                <Icon name={t.icon} size={20} />
                <span>
                  <strong>{t.label}</strong>
                  <em>{t.hint}</em>
                </span>
              </Link>
            ))}
          </nav>

          {sideItems.length > 0 ? (
            <PriceList>
              {sideItems.map((i) => (
                <PriceRow
                  key={i.id}
                  name={i.name}
                  unit={i.unit ? unitName(i.unit) : null}
                  price={fmtMoney(i.median, i.currency)}
                  range={i.min !== i.max ? `${fmtMoney(i.min, i.currency)} – ${fmtMoney(i.max, i.currency)}` : null}
                  meta={[]}
                />
              ))}
            </PriceList>
          ) : (
            <EmptyState
              icon="directions_bus"
              title={side === 'no-car' ? 'No fares collected yet' : 'Nothing here yet'}
              action="Tell us what you paid"
              actionHref="/contribute"
            />
          )}
        </section>
      )}

      {shelves.length > 0 && (
        <section style={{ marginTop: 28 }}>
          <SectionHeader title="Bundles by network" subtitle="Pick your network, then how long you want it to last." />
          {shelves.map(({ provider, periods }) => (
            <div key={provider.id} className="liz-netshelf">
              <h3 className="liz-netshelf__name">
                <Icon name={provider.icon} size={18} />
                {provider.label}
              </h3>
              {periods.map(({ period, items: bundles }) => (
                <div key={period.id} className="liz-netshelf__period">
                  <h4 className="liz-netshelf__periodname">
                    {period.label}
                    <span className="liz-netshelf__hint">{period.hint}</span>
                  </h4>
                  <PriceList>
                    {bundles.map((i) => (
                      <PriceRow
                        key={i.id}
                        name={i.name}
                        unit={i.unit ? unitName(i.unit) : null}
                        price={fmtMoney(i.median, i.currency)}
                        range={i.min !== i.max ? `${fmtMoney(i.min, i.currency)} – ${fmtMoney(i.max, i.currency)}` : null}
                        meta={[]}
                      />
                    ))}
                  </PriceList>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {/* ---- Price list ---- */}
      <section style={{ marginTop: 28 }}>
        {everyday.length > 0 && (
          <SectionHeader
            title="Looking for something else?"
            subtitle="Several hundred other statutory fees and fines are held here. Search for one by name."
          />
        )}
        {/* On the documents page the full schedule is a wall of fines
            nobody scrolls. It appears once someone actually searches. */}
        {everyday.length > 0 || shelves.length > 0 || (isTransport && !query) ? null : items.length > 0 ? (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
              <p className="t-label">
                {filtered.length} {filtered.length === 1 ? 'price' : 'prices'}
                {query && ` matching “${query}”`}
                {totalPages > 1 && ` · page ${current} of ${totalPages}`}
              </p>
              {(query || facetId !== 'all') && (
                <Link href={base} className="t-sm" style={{ color: 'var(--primary)', fontWeight: 600 }}>Clear</Link>
              )}
            </div>

            <PriceList>
              {items.map((i) => (
                <PriceRow
                  key={i.id}
                  name={i.name}
                  unit={i.unit ? unitName(i.unit) : null}
                  price={fmtMoney(i.median, i.currency)}
                  range={i.min !== i.max ? `${fmtMoney(i.min, i.currency)} – ${fmtMoney(i.max, i.currency)}` : null}
                  meta={[]}
                  href={i.n > 2 ? `/trends?item=${i.id}` : undefined}
                />
              ))}
            </PriceList>

            {totalPages > 1 && (
              <nav className="liz-pager" aria-label="Pagination">
                {current > 1 ? (
                  <Button href={qs(facetId, current - 1)} variant="outlined" size="sm" icon="arrow_back">Previous</Button>
                ) : <span />}
                <span className="t-sm num" style={{ color: 'var(--text-2)' }}>
                  {current} / {totalPages}
                </span>
                {current < totalPages ? (
                  <Button href={qs(facetId, current + 1)} variant="outlined" size="sm" trailingIcon="arrow_forward">Next</Button>
                ) : <span />}
              </nav>
            )}
          </>
        ) : allItems.length > 0 ? (
          <EmptyState icon="search" title="No matches" action="Clear filters" actionHref={base} />
        ) : tariff ? null : (
          <EmptyState
            icon="inbox"
            title="No current prices"
            action="Contribute a price"
            actionHref="/contribute"
            secondary={summary && summary.totalCount > 0 ? 'View history' : undefined}
            secondaryHref={summary && summary.totalCount > 0 ? `/trends` : undefined}
          />
        )}
      </section>

      {/* ---- History, behind a disclosure ---- */}
      {chartData.length > 2 && trendItem && (
        <section style={{ marginTop: 44 }}>
          <ChartCard
            title={`${trendItem.name} over time`}
            action={
              <Link href={`/trends?item=${trendItem.id}`} className="t-sm liz-section-action" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                All trends
              </Link>
            }
          >
            <TrendChart
              title={`${trendItem.name} price by month`}
              data={chartData}
              format={(v) => (v >= 1000 ? v.toFixed(0) : v.toFixed(2))}
            />
            <Meta
              parts={[
                ...(series?.currency ? [`${series.currency}${series.unit ? ` per ${unitName(series.unit)}` : ''}`] : []),
                ...(chartData.some((d) => d.era === 'ZWL') && chartData.some((d) => d.era !== 'ZWL')
                  ? [`Currency changed ${REDENOMINATION.date}`]
                  : []),
                ...(series?.otherBases.length
                  ? [`${series.otherBases.length} other measure${series.otherBases.length === 1 ? '' : 's'} held, not plotted`]
                  : []),
              ]}
            />
          </ChartCard>
        </section>
      )}

    </div>
  )
}
