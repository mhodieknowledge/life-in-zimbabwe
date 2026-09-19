import { NextResponse } from 'next/server'
import { db, schema } from '@/lib/db'
import { desc, sql } from 'drizzle-orm'
import { availableProviders } from '@/lib/ai/providers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Health check.
 *
 * Reports not just "is the process up" but "is the data still true": stale
 * collection is a real failure mode for a platform whose whole claim is
 * that its figures are current and dated.
 */
export async function GET() {
  const checks: Record<string, unknown> = {}
  let healthy = true

  try {
    const obs = await db.select({ n: sql<number>`count(*)` }).from(schema.priceObservations).get()
    checks.database = { ok: true, observations: Number(obs?.n ?? 0) }
  } catch (e) {
    healthy = false
    checks.database = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  try {
    const runs = await db
      .select()
      .from(schema.ingestionRuns)
      .orderBy(desc(schema.ingestionRuns.startedAt))
      .limit(20)
      .all()

    const latestByCollector = new Map<string, (typeof runs)[number]>()
    for (const r of runs) if (!latestByCollector.has(r.collector)) latestByCollector.set(r.collector, r)

    const now = Math.floor(Date.now() / 1000)
    const collectors = [...latestByCollector.values()].map((r) => ({
      collector: r.collector,
      status: r.status,
      ageHours: Math.round((now - r.startedAt) / 3600),
      rows: r.observationsWritten,
    }))

    const failing = collectors.filter((c) => c.status === 'failed')
    checks.ingestion = { ok: failing.length === 0, collectors, failing: failing.map((c) => c.collector) }
    if (failing.length) healthy = false
  } catch (e) {
    healthy = false
    checks.ingestion = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  try {
    const latestRate = await db
      .select()
      .from(schema.exchangeRates)
      .orderBy(desc(schema.exchangeRates.observedAt))
      .limit(1)
      .get()

    const ageDays = latestRate
      ? (Date.now() - new Date(latestRate.observedAt).getTime()) / 86_400_000
      : Number.POSITIVE_INFINITY

    // Exchange rates move intraday; anything beyond a couple of days means
    // every converted figure on the site is drifting.
    const ok = ageDays <= 3
    checks.exchangeRates = { ok, latest: latestRate?.observedAt ?? null, ageDays: Math.round(ageDays) }
    if (!ok) healthy = false
  } catch (e) {
    checks.exchangeRates = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  const providers = availableProviders().map((p) => p.id)
  checks.assistant = {
    ok: true,
    providers,
    // The deterministic engine always answers, so the feature is never dark.
    fallback: 'deterministic',
  }

  return NextResponse.json(
    { status: healthy ? 'ok' : 'degraded', checks, timestamp: new Date().toISOString() },
    { status: healthy ? 200 : 503 },
  )
}
