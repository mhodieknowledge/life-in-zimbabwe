import { NextResponse } from 'next/server'
import { shelfPage } from '@/lib/calc/preset-baskets'
import { perUnitText } from '@/lib/format'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * The next page of the basket picker's shelf, for its infinite scroll.
 *
 * Read from the pooled shelf the collectors pre-compute, so a page costs
 * no database reads beyond the cached view; and cached at the edge for a
 * few minutes, because every reader scrolling the same search asks for
 * the same pages.
 */
const int = (v: string | null, fallback: number) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) ? n : fallback
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 60)
  const offset = Math.min(Math.max(int(url.searchParams.get('offset'), 0), 0), 20_000)
  const limit = Math.min(Math.max(int(url.searchParams.get('limit'), 24), 1), 48)

  const { items, more } = await shelfPage(q, offset, limit)
  return NextResponse.json(
    {
      items: items.map((p) => ({
        itemId: p.id,
        name: p.name,
        pack: p.pack,
        perUnit: perUnitText(p.unitPrice, p.unit, p.packQty),
        price: p.median,
      })),
      more,
    },
    { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600' } },
  )
}
