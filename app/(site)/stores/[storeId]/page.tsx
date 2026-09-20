import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { storesWithPrices, shelfFor, rateFor, latestRates } from '@/lib/db/queries'
import { relativeAge, unitName } from '@/lib/format'
import { PageHeader, Card, Chip, Icon } from '@/components/ui'
import { groupByAisle } from '@/lib/taxonomy/aisles'

export const revalidate = 300

export async function generateMetadata({ params }: { params: Promise<{ storeId: string }> }): Promise<Metadata> {
  const { storeId } = await params
  const store = (await storesWithPrices()).find((s) => s.id === storeId)
  return {
    title: store ? `${store.name} prices` : 'Shop prices',
    description: store ? `What ${store.name} charges, in US dollars and ZiG.` : undefined,
  }
}

/**
 * One shop's shelf, in both currencies.
 *
 * Where a price was observed in only one currency — which is most of them
 * — the other is converted at that shop's own till rate, and marked with
 * a tilde. The distinction matters: a converted figure tells you what the
 * shop *should* charge at its posted rate, not what the label says, and
 * in Zimbabwe those are routinely different numbers.
 */
export default async function StorePage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params
  const store = (await storesWithPrices()).find((s) => s.id === storeId)
  if (!store) notFound()

  const shelf = await shelfFor(storeId)
  if (!shelf.length) notFound()

  /* This shop's own till rate if it posts one, otherwise the cash rate —
     never the official rate, which almost nobody actually transacts at. */
  const till = await rateFor('retailer', storeId)
  const cash = (await latestRates()).find((r) => r.basis === 'cash' && !r.retailerId)
  const rate = till?.rate ?? cash?.rate ?? null
  const rateLabel = till ? `${store.name}'s till rate` : cash ? 'the cash rate' : null

  /* One row per item, carrying whichever currencies were observed. */
  type Row = { itemId: string; name: string; unit: string | null; usd?: number; zwg?: number; observedAt: string }
  const byItem = new Map<string, Row>()
  for (const s of shelf) {
    const row = byItem.get(s.itemId) ?? { itemId: s.itemId, name: s.name, unit: s.unit, observedAt: s.observedAt }
    if (s.currency === 'USD') row.usd = s.price
    if (s.currency === 'ZWG') row.zwg = s.price
    byItem.set(s.itemId, row)
  }
  const rows = [...byItem.values()].sort((a, b) => a.name.localeCompare(b.name))

  /* Down the aisles, not down one alphabetical list. Eighty-one products
     running from All Purpose Cleaner to Washing Powder is a data dump;
     nobody shops that way and nobody reads it that way. */
  const aisles = groupByAisle(rows)

  const bothObserved = rows.filter((r) => r.usd != null && r.zwg != null).length

  return (
    <div className="page page-narrow" style={{ paddingBottom: 44 }}>
      <PageHeader
        breadcrumb={[{ label: 'Shops', href: '/stores' }]}
        title={store.name}
        chips={
          <>
            <Chip icon="inventory_2">{rows.length} items</Chip>
            {rate != null && <Chip icon="currency_exchange">{rate.toFixed(2)} ZiG per US$</Chip>}
            <Chip icon="schedule">{relativeAge(store.latest)}</Chip>
          </>
        }
      />

      {aisles.map(({ aisle, items }) => (
        <section key={aisle.id} style={{ marginTop: 26 }}>
          <div className="liz-aisle__head">
            <Icon name={aisle.icon} size={18} style={{ color: 'var(--text-3)' }} />
            <span className="liz-aisle__name">{aisle.label}</span>
            <span className="liz-aisle__count">{items.length}</span>
          </div>

          <div className="liz-shelf">
            <div className="liz-shelf__head">
              <span>Item</span>
              <span className="liz-shelf__num">US$</span>
              <span className="liz-shelf__num">ZiG</span>
            </div>

            {items.map((r) => {
              const usd = r.usd ?? (r.zwg != null && rate ? r.zwg / rate : null)
              const zwg = r.zwg ?? (r.usd != null && rate ? r.usd * rate : null)
              return (
                <div key={r.itemId} className="liz-shelf__row">
                  <span className="liz-shelf__name">
                    {r.name}
                    {r.unit && <span className="liz-shelf__unit"> / {unitName(r.unit)}</span>}
                  </span>
                  <span className="liz-shelf__num num">
                    {usd == null ? '—' : `${r.usd == null ? '≈' : ''}${usd.toFixed(2)}`}
                  </span>
                  <span className="liz-shelf__num num">
                    {zwg == null ? '—' : `${r.zwg == null ? '≈' : ''}${zwg.toFixed(2)}`}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      ))}

      <Card variant="outlined" padding={16} style={{ marginTop: 18 }}>
        <div style={{ display: 'flex', gap: 10 }}>
          <Icon name="info" size={18} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 2 }} />
          <p className="t-sm" style={{ color: 'var(--text-2)' }}>
            {bothObserved > 0
              ? `${bothObserved} of these carry a price in both currencies. `
              : ''}
            A <strong>≈</strong> means we only saw one currency and converted the other
            {rateLabel ? ` at ${rateLabel}` : ''}, so it is what the shop should charge at that
            rate rather than what the label says. Prices last checked {relativeAge(store.latest)}.
          </p>
        </div>
      </Card>
    </div>
  )
}
