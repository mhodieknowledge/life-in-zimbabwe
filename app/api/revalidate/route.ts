import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { refreshData } from '@/lib/refresh'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Tell the site that the data changed.
 *
 * The collector scheduler calls this after every run, so pages are built
 * once per collection rather than once per visitor, and a new price is on
 * the site the minute it is written rather than whenever a timer lapses.
 *
 * Guarded by REVALIDATE_SECRET. Unset, the endpoint does not exist — a
 * public way to empty every cache is a public way to make every page slow.
 */
export async function POST(req: Request) {
  const secret = process.env.REVALIDATE_SECRET?.trim()
  if (!secret) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const a = Buffer.from(given)
  const b = Buffer.from(secret)
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  refreshData()
  return NextResponse.json({ revalidated: true, at: new Date().toISOString() })
}
