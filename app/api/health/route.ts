import { NextResponse } from 'next/server'
import { db, schema } from '@/lib/db'
import { desc, sql } from 'drizzle-orm'
import { availableProviders } from '@/lib/ai/providers'
import { searchWeb, searchProviders } from '@/lib/ai/search'
import { CATEGORIES, CURRENCY_ERAS, SOURCES } from '@/data/reference'
import { describeError } from '@/lib/errors'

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
 *
 * Cheap by default, because uptime monitors call it every minute or two.
 * It used to read every price observation twice per call and send a real
 * question to the AI provider and a real query to Brave — against a
 * hosted database that bills per row scanned, a monitor polling this was
 * one of the things eating the monthly read quota. The provider and
 * search probes now run only with `?deep=1`, and the database checks are
 * aggregates that return a handful of rows.
 */
type Severity = 'ok' | 'degraded' | 'down'

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams

  /* Liveness only: is the process answering. For container health checks
     and the scheduler's wait-for-start, which must not be failed by a
     stale collector or an empty database on first boot. */
  if (params.get('live') === '1') return NextResponse.json({ status: 'alive' })

  const deep = params.get('deep') === '1'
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

  const freshCutoff = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10)
  let counts: { total: number; current: number; fresh: number } | null = null
  try {
    const row = await db
      .select({
        total: sql<number>`count(*)`,
        current: sql<number>`coalesce(sum(case when ${schema.priceObservations.currency} != 'ZWL' then 1 else 0 end), 0)`,
        fresh: sql<number>`coalesce(sum(case when ${schema.priceObservations.currency} != 'ZWL' and ${schema.priceObservations.observedAt} >= ${freshCutoff} then 1 else 0 end), 0)`,
      })
      .from(schema.priceObservations)
      .get()
    counts = { total: Number(row?.total ?? 0), current: Number(row?.current ?? 0), fresh: Number(row?.fresh ?? 0) }
    checks.database = { ok: true, observations: counts.total }
  } catch (e) {
    fatal = true
    checks.database = { ok: false, error: describeError(e) }
  }

  /* Reference data the app cannot function without.
     A seeder that is never wired into the one that runs leaves pages that
     render, a build that passes and a picker that is simply empty, so
     silence is the failure mode worth checking for. This counts what
     scripts/seed.ts writes today: the categories every price is filed
     under, the sources it is credited to, and the currency eras that
     decide whether a figure is current. (It used to demand suburbs and
     rent bands, which the seed stopped writing when compiled rents were
     removed — so on any fresh database it reported the site down.) */
  try {
    const [cats, srcs, eras] = await Promise.all([
      db.select({ n: sql<number>`count(*)` }).from(schema.categories).get(),
      db.select({ n: sql<number>`count(*)` }).from(schema.sources).get(),
      db.select({ n: sql<number>`count(*)` }).from(schema.currencyEras).get(),
    ])
    const held = {
      categories: Number(cats?.n ?? 0),
      sources: Number(srcs?.n ?? 0),
      currencyEras: Number(eras?.n ?? 0),
    }
    const expected = { categories: CATEGORIES.length, sources: SOURCES.length, currencyEras: CURRENCY_ERAS.length }
    const ok = held.categories >= expected.categories && held.sources >= expected.sources && held.currencyEras >= expected.currencyEras

    checks.referenceData = {
      ok,
      held,
      expected,
      ...(ok ? {} : { fix: 'Run the migrations and seed (npm run db:migrate && npm run db:seed) — the seed is missing or incomplete.' }),
    }
    if (!ok) fatal = true
  } catch (e) {
    fatal = true
    checks.referenceData = { ok: false, error: describeError(e) }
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
    checks.ingestion = { ok: false, error: describeError(e) }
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
    checks.exchangeRates = { ok: false, error: describeError(e) }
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
    if (!counts) throw new Error('database unavailable')
    if (!counts.current) {
      degraded = true
      checks.prices = { ok: false, held: 0, note: 'No observations in a current currency.' }
    } else {
      /* The middle reading by date, fetched as one row rather than by
         loading every date and sorting them here. */
      const middle = await db
        .select({ observedAt: schema.priceObservations.observedAt })
        .from(schema.priceObservations)
        .where(sql`${schema.priceObservations.currency} != 'ZWL'`)
        .orderBy(desc(schema.priceObservations.observedAt))
        .limit(1)
        .offset(Math.floor(counts.current / 2))
        .get()

      const median = middle
        ? Math.round((Date.now() - new Date(middle.observedAt).getTime()) / 86_400_000)
        : null
      const freshShare = counts.fresh / counts.current
      /* Half the shelf inside ninety days is the floor. Below that the
         site is quoting a market that has moved on. */
      const ok = freshShare >= 0.5
      checks.prices = {
        ok,
        held: counts.current,
        medianAgeDays: median,
        withinNinetyDays: Number((freshShare * 100).toFixed(1)),
        ...(ok ? {} : { note: 'Most held prices are older than ninety days. Figures will read low.' }),
      }
      if (!ok) degraded = true
    }
  } catch (e) {
    degraded = true
    checks.prices = { ok: false, error: describeError(e) }
  }

  /* A configured key that cannot actually reach its model looks exactly
     like no key at all from the outside — the assistant just answers
     deterministically. So the deep check does not report that a provider
     is configured, it reports whether it works. */
  const configured = availableProviders()
  if (deep) {
    const reachability = await Promise.all(
      configured.map(async (p) => {
        const started = Date.now()
        try {
          const r = await p.chat([{ role: 'user', content: 'Reply with exactly: OK' }], [], { maxTokens: 20 })
          return { id: p.id, ok: r.text.trim().length > 0, ms: Date.now() - started }
        } catch (e) {
          return { id: p.id, ok: false, ms: Date.now() - started, error: describeError(e, 200) }
        }
      }),
    )

    /* The same reasoning for web search. A key that is set but not
       reaching Brave looks exactly like no key from the outside. */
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
        error: describeError(e, 300),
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
  } else {
    checks.assistant = {
      ok: true,
      configured: configured.map((p) => p.id),
      fallback: 'deterministic',
      note: 'Add ?deep=1 to probe the providers and web search.',
    }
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
