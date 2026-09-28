/**
 * Export the analysis extracts from a ZiMINDEX database.
 *
 * Usage:
 *   DATABASE_PATH=path/to/research.db npx tsx research/beyond-inflation/scripts/export.mts
 *
 * Writes CSV files to research/beyond-inflation/data/. Everything the
 * statistical analysis (analysis.py) reads comes from these files or from
 * the same SQLite database directly, so the extracts are the audit trail.
 *
 * Product classification into basket "kinds" (mealie-meal, sugar, ...) and
 * the basket pricing reuse the platform's own functions
 * (lib/calc/preset-baskets.ts) rather than re-implementing them, so the
 * paper prices baskets exactly as the published rules do.
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { db, schema } from '../../../lib/db'
import { eq } from 'drizzle-orm'
import { pooledProducts, type PooledProduct } from '../../../lib/db/queries'
import { PRESETS, pricePreset, kindsOf, lineWants, GROUPS } from '../../../lib/calc/preset-baskets'

const OUT = join(process.cwd(), 'research/beyond-inflation/data')
mkdirSync(OUT, { recursive: true })

function csv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return ''
  const cols = Object.keys(rows[0])
  const esc = (v: unknown) => {
    if (v == null) return ''
    const s = String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n') + '\n'
}
const write = (name: string, rows: Record<string, unknown>[]) => {
  writeFileSync(join(OUT, name), csv(rows))
  console.log(`${name}: ${rows.length} rows`)
}

const groupOf = (kind: string) => GROUPS.find((g) => g.kinds.includes(kind as never))?.id ?? ''

/* 1. Every price observation, with its item name and basket kinds. */
const obs = await db
  .select({
    id: schema.priceObservations.id,
    itemId: schema.priceObservations.itemId,
    name: schema.items.canonicalName,
    categoryId: schema.priceObservations.categoryId,
    retailerId: schema.priceObservations.retailerId,
    locationId: schema.priceObservations.locationId,
    sourceId: schema.priceObservations.sourceId,
    method: schema.priceObservations.method,
    currency: schema.priceObservations.currency,
    valueMin: schema.priceObservations.valueMin,
    valueMax: schema.priceObservations.valueMax,
    rawUnit: schema.priceObservations.rawUnit,
    rawQuantity: schema.priceObservations.rawQuantity,
    normValueMin: schema.priceObservations.normValueMin,
    normUnit: schema.priceObservations.normUnit,
    observedAt: schema.priceObservations.observedAt,
    confidence: schema.priceObservations.confidence,
    qualityFlags: schema.priceObservations.qualityFlags,
    note: schema.priceObservations.note,
  })
  .from(schema.priceObservations)
  .innerJoin(schema.items, eq(schema.items.id, schema.priceObservations.itemId))
  .all()

write(
  'observations.csv',
  obs.map((o) => ({
    ...o,
    kinds: kindsOf({ name: o.name, unit: o.normUnit }).join(';'),
    flagCodes: o.qualityFlags ? (JSON.parse(o.qualityFlags) as { code: string }[]).map((f) => f.code).join(';') : '',
    qualityFlags: undefined,
  })).map(({ qualityFlags: _q, ...r }) => r),
)

/* 2. The pooled shelf the baskets are priced from: one row per product in
   one pack, the middle price across shops. */
const { products } = await pooledProducts({ pageSize: 1_000_000 })
write(
  'shelf_pooled.csv',
  products.map((p: PooledProduct) => ({
    id: p.id,
    itemId: p.itemId,
    name: p.name,
    categoryId: p.categoryId,
    packKey: p.packKey,
    packQty: p.packQty,
    unit: p.unit,
    pack: p.pack,
    median: p.median,
    low: p.low,
    high: p.high,
    unitPrice: p.unitPrice,
    currency: p.currency,
    sources: p.sources,
    sourceIds: (p as unknown as { sourceIds?: string[] }).sourceIds?.join(';') ?? '',
    observedAt: p.observedAt,
    kinds: kindsOf({ name: p.name, unit: p.unit }).join(';'),
  })),
)

/* 3. Each basket line as the platform resolves it, with the spread of the
   comparison group (same kind, same pack) for sensitivity analysis. */
const lines: Record<string, unknown>[] = []
for (const preset of PRESETS) {
  const priced = await pricePreset(preset)
  priced.lines.forEach((l, i) => {
    const line = preset.lines[i]
    const p = l.product
    const group = p
      ? products.filter((q) => q.packKey === p.packKey && q.unit === p.unit && q.median > 0 && kindsOf({ name: q.name, unit: q.unit }).includes(l.kind))
      : []
    const prices = group.map((q) => q.median).sort((a, b) => a - b)
    const quant = (f: number) => (prices.length ? prices[Math.min(prices.length - 1, Math.floor(f * (prices.length - 1) + 0.5))] : null)
    lines.push({
      preset: preset.id,
      presetLabel: preset.label,
      peopleMin: preset.people[0],
      peopleMax: preset.people[1],
      kind: l.kind,
      group: groupOf(l.kind),
      label: l.label,
      wants: lineWants(line),
      wantQty: line.size?.qty ?? '',
      wantUnit: line.size?.unit ?? 'each',
      wantCount: line.count,
      productId: p?.id ?? '',
      productName: p?.name ?? '',
      pack: p?.pack ?? '',
      packQty: p?.packQty ?? '',
      unit: p?.unit ?? '',
      packs: l.packs,
      price: p?.median ?? '',
      lineCost: p ? Number((p.median * l.packs).toFixed(2)) : '',
      productSources: p?.sources ?? '',
      note: l.note ?? '',
      groupN: prices.length,
      groupMin: prices[0] ?? '',
      groupP25: quant(0.25) ?? '',
      groupMedian: quant(0.5) ?? '',
      groupP75: quant(0.75) ?? '',
      groupMax: prices[prices.length - 1] ?? '',
    })
  })
}
write('basket_lines.csv', lines)

/* 4. The small reference tables, verbatim. */
write('exchange_rates.csv', await db.select().from(schema.exchangeRates).all())
write('official_statistics.csv', await db.select().from(schema.officialStatistics).all())
write('tariffs.csv', await db.select().from(schema.tariffs).all())
write('tariff_bands.csv', await db.select().from(schema.tariffBands).all())
write('retailers.csv', await db.select().from(schema.retailers).all())
write('sources.csv', await db.select({ id: schema.sources.id, name: schema.sources.name, kind: schema.sources.kind }).from(schema.sources).all())
write('ingestion_runs.csv', await db.select().from(schema.ingestionRuns).all())
process.exit(0)
