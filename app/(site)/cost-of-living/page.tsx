import type { Metadata } from 'next'
import { categorySummaries, countForCategories, headlineInflation } from '@/lib/db/queries'
import { EXPLORE_GROUPS, categoryIcon, categorySubtitle } from '@/lib/taxonomy'
import { relativeAge } from '@/lib/format'
import { PageHeader, SectionHeader, Card, Icon, Chip } from '@/components/ui'
import { CategoryTile, StatusChip, freshnessToStatus } from '@/components/data'
import { buildSafe, DataPending } from '@/lib/build-safe'

/* Cached and revalidated rather than rebuilt per request. Collectors
   run at most daily, so serving a five-minute-old page costs nothing in
   accuracy and turns every navigation from a round trip to the database
   into a static serve. */
export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Explore prices',
  description: 'Browse current Zimbabwean prices by category — food, transport, utilities, government fees and more.',
}

export default async function ExplorePage() {
  return buildSafe(renderExplorePage, () => <DataPending title="Cost of living" />)
}

async function renderExplorePage() {
  const cats = await categorySummaries()
  const inflation = await headlineInflation()
  const weighted = inflation.find((i) => i.series === 'cpi_weighted')

  const groupCounts = await Promise.all(
    EXPLORE_GROUPS.map(async (group) => ({ group, count: (await countForCategories(group.categories)).count })),
  )

  const withData = cats.filter((c) => c.currentCount > 0).sort((a, b) => b.currentCount - a.currentCount)
  const historicalOnly = cats.filter((c) => c.currentCount === 0 && c.totalCount > 0)

  return (
    <div className="page" style={{ paddingBottom: 40 }}>
      <PageHeader
        eyebrow="Explore"
        title="What things cost"
        chips={
          weighted?.yoy != null ? (
            <>
              <Chip tone="primary" icon="trending_up">{weighted.yoy.toFixed(1)}% inflation</Chip>
              <Chip icon="calendar_month">{weighted.period}</Chip>
            </>
          ) : undefined
        }
      />

      <section style={{ marginTop: 28 }}>
        <div className="liz-grid-tiles stagger">
          {groupCounts.map(({ group: g, count }) => {
            return (
              <CategoryTile
                key={g.id}
                name={g.name}
                hint={g.hint}
                icon={g.icon}
                href={g.href}
                count={count || undefined}
                disabled={count === 0}
              />
            )
          })}
        </div>
      </section>

      <section style={{ marginTop: 52 }}>
        <SectionHeader title="All categories" />

        <div className="liz-grid-cats">
          {withData.map((c) => (
            <Card key={c.id} href={`/cost-of-living/${c.slug}`} variant="outlined" padding={16}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span
                  style={{
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    width: 36, height: 36, borderRadius: 'var(--radius-sm)',
                    background: 'var(--surface-2)', color: 'var(--text-2)', flexShrink: 0,
                  }}
                >
                  <Icon name={categoryIcon(c.id)} size={19} />
                </span>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <p className="t-body" style={{ fontWeight: 600 }}>{c.name}</p>
                  <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 1 }}>
                    {categorySubtitle(c.id) ?? `${c.currentCount} prices`}
                  </p>
                </div>

                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <p className="t-metric-sm num">{c.currentCount}</p>
                  {c.freshness && <div style={{ marginTop: 4 }}><StatusChip status={freshnessToStatus(c.freshness)} /></div>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {historicalOnly.length > 0 && (
        <section style={{ marginTop: 44 }}>
          <SectionHeader title="Historical only" />

          <div className="liz-grid-cats">
            {historicalOnly.map((c) => (
              <Card key={c.id} href={`/cost-of-living/${c.slug}`} variant="outlined" padding={16} style={{ opacity: 0.72 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span
                    style={{
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      width: 36, height: 36, borderRadius: 'var(--radius-sm)',
                      background: 'var(--surface-2)', color: 'var(--text-3)', flexShrink: 0,
                    }}
                  >
                    <Icon name={categoryIcon(c.id)} size={19} />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p className="t-body" style={{ fontWeight: 600 }}>{c.name}</p>
                    <p className="t-xs" style={{ color: 'var(--text-3)', marginTop: 1 }}>
                      {c.totalCount.toLocaleString()} historical
                    </p>
                  </div>
                  <StatusChip status="historical" />
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
