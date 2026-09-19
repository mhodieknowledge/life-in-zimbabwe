import type { Metadata } from 'next'
import Link from 'next/link'
import { storesWithPrices, latestRates } from '@/lib/db/queries'
import { relativeAge } from '@/lib/format'
import { PageHeader, Card, Icon, SectionHeader } from '@/components/ui'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Shop prices',
  description: 'Browse what the big supermarkets charge, in US dollars and ZiG.',
}

/**
 * Pick a shop, see its shelf.
 *
 * The supermarkets' own sites cannot supply this. SPAR's terms forbid
 * automated access outright, and TM Pick n Pay, OK Mart and Bon Marche
 * refuse the connection from anything that is not a domestic browser. So
 * these prices come from the same collection that feeds the rest of the
 * site, per retailer, and the page is honest about how old they are
 * rather than implying a live feed.
 */
export default async function StoresPage() {
  const stores = await storesWithPrices()
  const rates = await latestRates()
  const tillRates = rates.filter((r) => r.retailerId)

  return (
    <div className="page page-narrow" style={{ paddingBottom: 44 }}>
      <PageHeader eyebrow="Shops" title="What the shops charge" />
      <p className="t-body" style={{ color: 'var(--text-2)', marginTop: 10 }}>
        Pick a shop to see its prices in US dollars and ZiG.
      </p>

      {stores.length === 0 ? (
        <Card variant="outlined" padding={20} style={{ marginTop: 20 }}>
          <p className="t-body">We have no current shop prices right now.</p>
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 20 }}>
          {stores.map((s) => {
            const till = tillRates.find((r) => r.retailerId === s.id)
            return (
              <Link key={s.id} href={`/stores/${s.id}`} className="liz-storecard">
                <span className="liz-storecard__icon" aria-hidden="true">
                  <Icon name="storefront" size={22} />
                </span>
                <span className="liz-storecard__body">
                  <span className="liz-storecard__name">{s.name}</span>
                  <span className="liz-storecard__meta">
                    {s.items} item{s.items === 1 ? '' : 's'}
                    {' · '}
                    {s.currencies.includes('USD') && s.currencies.includes('ZWG')
                      ? 'US$ and ZiG'
                      : s.currencies.includes('ZWG')
                        ? 'ZiG'
                        : 'US$'}
                    {till && ` · till rate ${till.rate.toFixed(2)}`}
                  </span>
                </span>
                <Icon name="chevron_right" size={18} style={{ color: 'var(--text-3)' }} />
              </Link>
            )
          })}
        </div>
      )}

      {stores.length > 0 && (
        <p className="t-sm" style={{ color: 'var(--text-3)', marginTop: 18 }}>
          Prices last checked {relativeAge(stores[0].latest)}. Shops change them often, so use
          these to compare shops rather than as today&rsquo;s shelf price.
        </p>
      )}

      {tillRates.length > 0 && (
        <section style={{ marginTop: 40 }}>
          <SectionHeader title="Till rates" subtitle="What each shop gives you for a US dollar." />
          <div className="liz-citylist">
            {tillRates.map((r) => (
              <div key={`${r.retailerId}`} className="liz-cityrow liz-cityrow--plain">
                <span className="liz-cityrow__name">{r.retailerName ?? r.retailerId}</span>
                <span className="liz-cityrow__cost num">{r.rate.toFixed(2)} ZiG</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
