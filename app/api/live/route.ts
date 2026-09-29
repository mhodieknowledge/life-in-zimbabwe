import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Liveness only: the process is up and answering.
 *
 * For the host's health check and for the uptime monitor that keeps a
 * free Render instance from sleeping. Both call it every few minutes,
 * so it touches nothing: no database, no data. /api/health is the
 * check that says whether the data is sound.
 */
export function GET() {
  return NextResponse.json({ status: 'alive' }, { headers: { 'Cache-Control': 'no-store' } })
}
