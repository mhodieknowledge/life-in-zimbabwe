import type { Metadata } from 'next'
import Link from 'next/link'
import { pooledProducts, aisleCounts, searchGroceryItems } from '@/lib/db/queries'
import { AISLES } from '@/lib/taxonomy/aisles'
import { fmtMoney, unitName, relativeAge } from '@/lib/format'
import { ageDays } from '@/lib/quality'
import { PageHeader, SectionHeader, Card, Icon, Button, EmptyState } from '@/components/ui'
import { ProductTile } from '@/components/shop/ProductTile'

/* Searched, filtered and paged from the query string, so there is no
   one render to cache. */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Products & prices',
  description: 'What things cost in Zimbabwe right now, product by product.',
}

/**
 * One shelf, not several.
 *
 * The page used to be a rack of shops: pick Pick n Pay, see Pick n Pay's
 * prices. That made the reader do the comparison, and made the answer
 * depend on which shop they happened to open. Worse, it put a shop's name
 * against every figure, as though we were quoting their till.
 *
 * Now there is one shelf. A product appears once, priced at the middle of
 * what the shops charge, with the spread underneath where they disagree.
 * No shop is named. What a single branch asked on a Tuesday is not the
 * answer to "what does this cost"; the middle of the market is.
 *
 * Two things that sentence hid, and this page now says out loud. The
 * middle of what the shops charge is often the middle of one shop —
 * a median of one, rendered identically to a median of nine. And a
 * search that finds nothing has two meanings that had become one: we do
 * not know that product, and we know it but hold no current price for
 * it. The second is an ask, not a dead end.
 */
export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const one = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))

  const aisle = (one('aisle') ?? 'all') as 'all' | (typeof AISLES)[number]['id']
  const query = (one('q') ?? '').trim()
  const page = Math.max(1, Number(one('p') ?? 1) || 1)

  const [result, counts] = await Promise.all([
    pooledProducts({ aisle, query, page }),
    aisleCounts(),
  ])

  const href = (next: { aisle?: string; q?: string; p?: number }) => {
    const p = new URLSearchParams()
    const a = next.aisle ?? aisle
    const q = next.q ?? query
    if (a && a !== 'all') p.set('aisle', a)
    if (q) p.set('q', q)
    if (next.p && next.p > 1) p.set('p', String(next.p))
    const s = p.toString()
    return s ? `/products?${s}` : '/products'
  }

  const shown = AISLES.filter((a) => (counts[a.id] ?? 0) > 0)
  const oneShop = result.products.filter((p) => p.sources <= 1).length

  return (
    <div className="page" style={{ paddingBottom: 44 }}>
      <PageHeader title="Products & prices" />

      {/* Search ------------------------------------------------------- */}
      <form action="/products" method="get" className="liz-prodsearch">
        {aisle !== 'all' && <input type="hidden" name="aisle" value={aisle} />}
        <Icon name="search" size={20} />
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search for a product"
          aria-label="Search for a product"
        />
        <button type="submit">Search</button>
      </form>

      {/* Aisles ------------------------------------------------------- */}
      <nav className="liz-aislebar" aria-label="Aisles">
        <Link href={href({ aisle: 'all', p: 1 })} className={`liz-aisletab${aisle === 'all' ? ' is-on' : ''}`}>
          <Icon name="grid_view" size={17} />
          Everything
        </Link>
        {shown.map((a) => (
          <Link
            key={a.id}
            href={href({ aisle: a.id, p: 1 })}
            className={`liz-aisletab${aisle === a.id ? ' is-on' : ''}`}
          >
            <Icon name={a.icon} size={17} />
            {a.label}
          </Link>
        ))}
      </nav>

      {/* What the number is ------------------------------------------ */}
      {result.products.length > 0 && (
        <Card variant="filled" padding={14} style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', gap: 10 }}>
            <Icon name="info" size={17} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 2 }} />
            <p className="t-xs" style={{ color: 'var(--text-2)' }}>
              Each price is the middle reading across the shops we hold for that product, in US
              dollars, for the whole country — not a quote from any one shop and not specific to
              your town. Where two figures appear, the second is the spread between the cheapest
              and dearest reading.{' '}
              {oneShop > 0 && (
                <>
                  <strong>
                    {oneShop === result.products.length
                      ? 'Every product on this page'
                      : `${oneShop} of the ${result.products.length} here`}{' '}
                    rests on a single shop&rsquo;s reading
                  </strong>
                  , so the middle of the market is, for now, the middle of one shelf.{' '}
                </>
              )}
              Under each price is what it rests on, and an old reading is marked.
            </p>
          </div>
        </Card>
      )}

      {result.products.length === 0 ? (
        <NoResults query={query} />
      ) : (
        <>
          <section style={{ marginTop: 18 }}>
            <div className="liz-grid-products">
              {result.products.map((p) => (
                <ProductTile
                  key={p.id}
                  name={p.name}
                  unit={p.unit ? unitName(p.unit) : null}
                  price={fmtMoney(p.median, 'USD')}
                  /* Where shops disagree, say so — a single figure would
                     claim a precision the market does not have. */
                  range={p.low !== p.high ? `${fmtMoney(p.low, 'USD')} – ${fmtMoney(p.high, 'USD')}` : null}
                  basis={basisOf(p.sources, p.observedAt)}
                />
              ))}
            </div>
          </section>

          {result.pages > 1 && (
            <nav className="liz-pager" aria-label="Pagination">
              {result.page > 1 ? (
                <Button href={href({ p: result.page - 1 })} variant="outlined" size="sm" icon="arrow_back">
                  Previous
                </Button>
              ) : <span />}
              <span className="t-sm num" style={{ color: 'var(--text-2)' }}>
                {result.page} / {result.pages}
              </span>
              {result.page < result.pages ? (
                <Button href={href({ p: result.page + 1 })} variant="outlined" size="sm" trailingIcon="arrow_forward">
                  Next
                </Button>
              ) : <span />}
            </nav>
          )}
        </>
      )}

      <section style={{ marginTop: 40 }}>
        <SectionHeader
          title="Know a different price?"
          subtitle="Prices move faster than any list. Tell us what you paid."
        />
        <Button href="/contribute" variant="filled" icon="add_circle">Add a price</Button>
      </section>
    </div>
  )
}

/**
 * What one shelf price rests on, in the fewest words that are true.
 *
 * "Weak" is not a judgement about the shop; it is the reader's cue that
 * the number in front of them is one reading rather than a market, or
 * old enough that the shelf has probably moved since.
 */
function basisOf(sources: number, observedAt: string | null): { label: string; weak: boolean } | null {
  const days = observedAt ? ageDays(observedAt) : Number.POSITIVE_INFINITY
  /* Groceries move fast. Ninety days is already two rounds of price
     rises in Zimbabwe, so it is where "current" stops. */
  const stale = days > 90

  const where = sources <= 1 ? 'One shop' : `${sources} shops`

  /* Only staleness is marked. A first pass marked one-shop prices too,
     and since almost every product here rests on one shop it lit up the
     entire page — a warning on everything is a warning on nothing. The
     count still shows on every tile, and the fact that most of them read
     "one shop" is said once, above, where it registers as the systemic
     thing it is rather than as ninety separate alarms. */
  return { label: `${where} · ${relativeAge(observedAt)}`, weak: stale }
}

/**
 * Nothing found, which is two different answers.
 *
 * A product we have never heard of and a product we know but cannot
 * currently price are not the same thing, and collapsing them into
 * "nothing matching" loses the one case the reader could actually fix.
 */
async function NoResults({ query }: { query: string }) {
  if (!query) {
    return <EmptyState icon="search" title="No products here yet" action="Clear" actionHref="/products" />
  }

  /* The shelf is built from observations, so anything here has a price by
     construction. The catalogue is not, so it can answer "do we know
     this at all". */
  const known = await searchGroceryItems(query, 6)

  if (!known.length) {
    return (
      <EmptyState
        icon="search"
        title={`Nothing matching \u201c${query}\u201d`}
        action="Clear"
        actionHref="/products"
      />
    )
  }

  return (
    <Card variant="filled" padding={20} style={{ marginTop: 20 }}>
      <p className="t-body" style={{ fontWeight: 650 }}>
        We know {known.length === 1 ? 'this' : 'these'}, but hold no current price
      </p>
      <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 6 }}>
        {known.map((k) => k.name).join(', ')}{' '}
        {known.length === 1 ? 'is' : 'are'} in the catalogue, and the last price we have{' '}
        {known.length === 1 ? 'is' : 'are'} either in a currency that no longer exists or too old to
        quote. That is a gap you can close in about thirty seconds.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        {known.slice(0, 3).map((k) => (
          <Button
            key={k.id}
            href={`/contribute?item=${encodeURIComponent(k.name)}`}
            variant="tonal"
            size="sm"
            icon="add_circle"
          >
            Add a price for {k.name}
          </Button>
        ))}
      </div>
    </Card>
  )
}
