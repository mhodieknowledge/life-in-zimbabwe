/**
 * Row and round-trip benchmark.
 *
 * Counts what crosses the driver boundary per query and per page. On a local
 * SQLite file this is free; against a remote database every row is bytes on
 * the wire and every statement is a round trip, so these two numbers decide
 * whether a page is fast or unusable.
 *
 * Run before and after any query change:  npx tsx scripts/bench-rows.mts
 */
process.env.BENCH_QUERIES = '1'

const { client, queryStats } = await import('../lib/db')

/*
 * Statements come from drizzle's own logger — a supported hook, and immune
 * to how the driver dispatches internally. Rows are counted by wrapping the
 * live client, which is the only place the result set is visible.
 */
let rows = 0
const origExecute = client.execute.bind(client)
;(client as { execute: unknown }).execute = async (...a: unknown[]) => {
  const r = await origExecute(...(a as [never]))
  rows += r.rows?.length ?? 0
  return r
}

const stmtsNow = () => queryStats.statements
let stmtBase = 0

const q = await import('../lib/db/queries')
const calc = await import('../lib/calc/household')
const prof = await import('../lib/calc/profile')

const report = (label: string) => { console.log(String(rows).padStart(7), String(stmtsNow() - stmtBase).padStart(5), ' ', label); rows = 0; stmtBase = stmtsNow() }

console.log('   rows stmts  call')
rows = 0; stmtBase = stmtsNow()
await q.latestRates(); report('latestRates()')
await q.headlineInflation(); report('headlineInflation()')
await q.categorySummaries(); report('categorySummaries()')
await q.dataCoverage(); report('dataCoverage()')
await q.priceMovers(6); report('priceMovers(6)                   << homepage')
await q.itemsInCategory('food-produce', 40); report('itemsInCategory(food-produce)    << category page')
await q.itemsInCategory('government-fees', 40); report('itemsInCategory(government-fees)')
await q.itemsAtLocation(['harare-city','mbare-musika'], 18); report('itemsAtLocation()                << /cities/[slug]')
await q.sourceCatalogue(); report('sourceCatalogue()')
await q.locations('city'); report("locations('city')")
const p = prof.archetypeProfile('family', { locationId: 'harare-city' })
await calc.computeHouseholdAffordability(p, 'USD'); report('computeHouseholdAffordability()  << /build result')

console.log('\n--- whole-page totals ---')
const cur = await import('../lib/currency')
const prices = await import('../lib/calc/prices')
const tax = await import('../lib/taxonomy')

rows = 0; stmtBase = stmtsNow()
await q.rateSpread(); q.headlineInflation(); q.priceMovers(6); q.dataCoverage()
await q.provincialInflation('ZWG'); prices.getPrice('petrol', { currency: 'USD', currentEraOnly: true })
await q.countForCategories(['food-produce', 'food'])
for (const g of tax.EXPLORE_GROUPS) await q.countForCategories(g.categories)
report('/  homepage')

rows = 0; stmtBase = stmtsNow()
await q.categoryBySlug('food-produce'); q.itemsInCategory('food-produce', 40); q.dataCoverage()
report('/cost-of-living/food-produce')

rows = 0; stmtBase = stmtsNow()
await calc.computeHouseholdAffordability(prof.archetypeProfile('family', { locationId: 'harare-city' }), 'USD')
report('/build?step=result')

rows = 0; stmtBase = stmtsNow()
for (const a of prof.ARCHETYPES) await calc.computeHouseholdAffordability(prof.archetypeProfile(a.id, { locationId: 'harare-city' }), 'USD')
await q.itemsAtLocation(['harare-city', 'mbare-musika'], 18); q.provincialInflation('ZWG'); q.provincialInflation('USD')
report('/cities/harare-city  (4 archetypes)')

rows = 0; stmtBase = stmtsNow()
const bases = cur.RATE_BASES.filter((b) => b !== 'retailer')
for (const b of bases) await calc.computeHouseholdAffordability(prof.archetypeProfile('family', { rateBasis: b as any }), 'USD')
report('/compare?mode=basis  (5 columns)')
