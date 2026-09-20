import type { Metadata } from 'next'
import Link from 'next/link'
import { pooledProducts, aisleCounts } from '@/lib/db/queries'
import { AISLES } from '@/lib/taxonomy/aisles'
import { fmtMoney, unitName } from '@/lib/format'
import { PageHeader, SectionHeader, Icon, Button, EmptyState } from '@/components/ui'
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

      {result.products.length === 0 ? (
        <EmptyState
          icon="search"
          title={query ? `Nothing matching “${query}”` : 'No products here yet'}
          action="Clear"
          actionHref="/products"
        />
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
