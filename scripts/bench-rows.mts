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
import Database from 'better-sqlite3'

let rows = 0, stmts = 0
const proto = (Database as any).prototype
const origPrepare = proto.prepare
proto.prepare = function (sql: string) {
  const st = origPrepare.call(this, sql)
  const all = st.all.bind(st), get = st.get.bind(st)
  st.all = (...a: any[]) => { stmts++; const r = all(...a); rows += Array.isArray(r) ? r.length : 0; return r }
  st.get = (...a: any[]) => { stmts++; const r = get(...a); if (r) rows++; return r }
  return st
}

const q = await import('../lib/db/queries')
const calc = await import('../lib/calc/household')
const prof = await import('../lib/calc/profile')

const report = (label: string) => { console.log(String(rows).padStart(7), String(stmts).padStart(5), ' ', label); rows = 0; stmts = 0 }

console.log('   rows stmts  call')
rows = 0; stmts = 0
q.latestRates(); report('latestRates()')
q.headlineInflation(); report('headlineInflation()')
q.categorySummaries(); report('categorySummaries()')
q.dataCoverage(); report('dataCoverage()')
q.priceMovers(6); report('priceMovers(6)                   << homepage')
q.itemsInCategory('food-produce', 40); report('itemsInCategory(food-produce)    << category page')
q.itemsInCategory('government-fees', 40); report('itemsInCategory(government-fees)')
q.itemsAtLocation(['harare-city','mbare-musika'], 18); report('itemsAtLocation()                << /cities/[slug]')
q.sourceCatalogue(); report('sourceCatalogue()')
q.locations('city'); report("locations('city')")
const p = prof.archetypeProfile('family', { locationId: 'harare-city' })
calc.computeHouseholdAffordability(p, 'USD'); report('computeHouseholdAffordability()  << /build result')

console.log('\n--- whole-page totals ---')
const cur = await import('../lib/currency')
const prices = await import('../lib/calc/prices')
const tax = await import('../lib/taxonomy')

rows = 0; stmts = 0
q.rateSpread(); q.headlineInflation(); q.priceMovers(6); q.dataCoverage()
q.provincialInflation('ZWG'); prices.getPrice('petrol', { currency: 'USD', currentEraOnly: true })
q.countForCategories(['food-produce', 'food'])
for (const g of tax.EXPLORE_GROUPS) q.countForCategories(g.categories)
report('/  homepage')

rows = 0; stmts = 0
q.categoryBySlug('food-produce'); q.itemsInCategory('food-produce', 40); q.dataCoverage()
report('/cost-of-living/food-produce')

rows = 0; stmts = 0
calc.computeHouseholdAffordability(prof.archetypeProfile('family', { locationId: 'harare-city' }), 'USD')
report('/build?step=result')

rows = 0; stmts = 0
for (const a of prof.ARCHETYPES) calc.computeHouseholdAffordability(prof.archetypeProfile(a.id, { locationId: 'harare-city' }), 'USD')
q.itemsAtLocation(['harare-city', 'mbare-musika'], 18); q.provincialInflation('ZWG'); q.provincialInflation('USD')
report('/cities/harare-city  (4 archetypes)')

rows = 0; stmts = 0
const bases = cur.RATE_BASES.filter((b) => b !== 'retailer')
for (const b of bases) calc.computeHouseholdAffordability(prof.archetypeProfile('family', { rateBasis: b as any }), 'USD')
report('/compare?mode=basis  (5 columns)')
