import { NextResponse } from 'next/server'
import { db, schema } from '@/lib/db'
import { desc, eq, sql } from 'drizzle-orm'
import { availableProviders } from '@/lib/ai/providers'
import { searchWeb, searchProviders } from '@/lib/ai/search'
import { SUBURBS } from '@/data/housing'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Health check.
 *
 * Reports not just "is the process up" but "is the data still true": stale
 * collection is a real failure mode for a platform whose whole claim is
 * that its figures are current and dated.
 *
 * Two kinds of wrong, kept apart.
 *
 * `down` means this deployment cannot serve correct pages: the database
 * is unreachable, or the reference data it renders from is missing. That
 * is the only case that answers 503, because 503 is an instruction —
 * platforms and uptime checks read it as "take this out of rotation".
 *
 * `degraded` means the site works and some of its data has gone off: a
 * collector failed last night, the exchange rate is three days old, the
 * grocery prices are ageing. Every one of those used to answer 503 too,
 * which meant a failed overnight fuel scrape could pull a perfectly
 * healthy site out of rotation, and meant nobody could tell the two
 * situations apart from the status code. Degraded answers 200 and says
 * so in the body; `status` and `severity` are both there so an existing
 * check that only looked at `status` still sees something other than
 * "ok".
 */
type Severity = 'ok' | 'degraded' | 'down'

export async function GET() {
  const checks: Record<string, unknown> = {}

  /* Raised by the checks the site cannot serve without. */
  let fatal = false
  /* Raised by the checks that mean the data has gone off. */
  let degraded = false

  /* Which commit is actually serving this.
     Worth a line because "is my fix live yet" was guesswork, and guessing
     wrong is expensive in both directions: twice this platform was
     diagnosed against a build that did not contain the fix being tested,
     and the conclusions drawn from it were wrong. The deployment knows
     its own SHA; it should say so. */
  checks.commit = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT_SHA ?? 'local'

  try {
    const obs = await db.select({ n: sql<number>`count(*)` }).from(schema.priceObservations).get()
    checks.database = { ok: true, observations: Number(obs?.n ?? 0) }
  } catch (e) {
    fatal = true
    checks.database = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  /* Reference data the app cannot function without.
     Suburbs were absent from production for weeks because the seeder that
     writes them was never wired into the one that runs, and nothing
     noticed: pages rendered, the build passed, the picker was just empty.
     Silence is the failure mode worth checking for. */
  try {
    const suburbs = await db
      .select({ n: sql<number>`count(*)` })
      .from(schema.locations)
      .where(eq(schema.locations.kind, 'suburb'))
      .get()
    const housing = await db.select({ n: sql<number>`count(*)` }).from(schema.housingRanges).get()

    const held = Number(suburbs?.n ?? 0)
    const bands = Number(housing?.n ?? 0)
    const expected = SUBURBS.length
    const ok = held >= expected && bands > 0

    checks.referenceData = {
      ok,
      suburbs: { held, expected },
      housingRanges: bands,
      ...(ok ? {} : { fix: 'Run the "Set up the database" workflow — the seed is missing or incomplete.' }),
    }
    if (!ok) fatal = true
  } catch (e) {
    fatal = true
    checks.referenceData = { ok: false, error: e instanceof Error ? e.message : String(e) }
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
    if (failing.length) degraded = true
  } catch (e) {
    degraded = true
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
    if (!ok) degraded = true
  } catch (e) {
    degraded = true
    checks.exchangeRates = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  /* Are the prices themselves still current?
   *
   * Every other check here asks whether a mechanism is running. This one
   * asks whether the output is any good, which is the question the site's
   * claim actually rests on: a collector that runs nightly and writes
   * nothing leaves every check green and every figure a year old.
   *
   * Reported as the age of the median observation rather than the newest.
   * The newest is always today — one collector is enough for that — and
   * it tells you nothing about the nine hundred prices behind it. */
  try {
    const rows = await db
      .select({ observedAt: schema.priceObservations.observedAt })
      .from(schema.priceObservations)
      .where(sql`${schema.priceObservations.currency} != 'ZWL'`)
      .all()

    const days = rows
      .map((r) => (Date.now() - new Date(r.observedAt).getTime()) / 86_400_000)
      .filter((d) => Number.isFinite(d))
      .sort((a, b) => a - b)

    if (!days.length) {
      degraded = true
      checks.prices = { ok: false, held: 0, note: 'No observations in a current currency.' }
    } else {
      const median = Math.round(days[Math.floor(days.length / 2)])
      const freshShare = days.filter((d) => d <= 90).length / days.length
      /* Half the shelf inside ninety days is the floor. Below that the
         site is quoting a market that has moved on. */
      const ok = freshShare >= 0.5
      checks.prices = {
        ok,
        held: days.length,
        medianAgeDays: median,
        withinNinetyDays: Number((freshShare * 100).toFixed(1)),
        ...(ok ? {} : { note: 'Most held prices are older than ninety days. Figures will read low.' }),
      }
      if (!ok) degraded = true
    }
  } catch (e) {
    degraded = true
    checks.prices = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  /* A configured key that cannot actually reach its model looks exactly
     like no key at all from the outside — the assistant just answers
     deterministically. So this does not report that a provider is
     configured, it reports whether it works. */
  const configured = availableProviders()
  const reachability = await Promise.all(
    configured.map(async (p) => {
      const started = Date.now()
      try {
        const r = await p.chat([{ role: 'user', content: 'Reply with exactly: OK' }], [], { maxTokens: 20 })
        return { id: p.id, ok: r.text.trim().length > 0, ms: Date.now() - started }
      } catch (e) {
        return {
          id: p.id,
          ok: false,
          ms: Date.now() - started,
          error: (e instanceof Error ? e.message : String(e)).slice(0, 200),
        }
      }
    }),
  )

  /* The same reasoning for web search. A key that is set but not reaching
     Brave looks exactly like no key from the outside: the assistant says
     it cannot look things up, and the tool result that explains why never
     leaves the server. So this probes it and reports the reason. */
  const searchStarted = Date.now()
  try {
    const probe = await searchWeb('Zimbabwe', 2)
    checks.search = 'error' in probe
      ? {
          ok: false,
          providers: searchProviders(),
          braveKey: process.env.BRAVE_API_KEY?.trim() ? 'set' : 'missing',
          ms: Date.now() - searchStarted,
          error: probe.error.slice(0, 300),
        }
      : {
          ok: true,
          via: probe.provider,
          providers: searchProviders(),
          results: probe.results.length,
          ms: Date.now() - searchStarted,
        }
  } catch (e) {
    checks.search = {
      ok: false,
      braveKey: process.env.BRAVE_API_KEY?.trim() ? 'set' : 'missing',
      error: (e instanceof Error ? e.message : String(e)).slice(0, 300),
    }
  }

  checks.assistant = {
    // The deterministic engine always answers, so the feature is never
    // dark — a broken provider degrades the phrasing, not the numbers.
    ok: true,
    configured: configured.map((p) => p.id),
    reachable: reachability,
    fallback: 'deterministic',
  }

  const severity: Severity = fatal ? 'down' : degraded ? 'degraded' : 'ok'

  return NextResponse.json(
    {
      status: severity === 'ok' ? 'ok' : 'degraded',
      severity,
      /* What a reader of this endpoint most wants to know, in one line,
         without reading five nested objects. */
      summary: SUMMARY[severity],
      checks,
      timestamp: new Date().toISOString(),
    },
    { status: fatal ? 503 : 200 },
  )
}

const SUMMARY: Record<Severity, string> = {
  ok: 'Serving, and the data behind it is current.',
  degraded: 'Serving normally. Some data has gone off — see the checks that report ok: false.',
  down: 'Cannot serve correct pages: the database or its reference data is unavailable.',
}
