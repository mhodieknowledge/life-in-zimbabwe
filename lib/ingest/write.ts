/**
 * The single write path for price observations.
 *
 * Every observation goes through validation, normalisation, confidence
 * scoring and dedupe here. Collectors cannot insert directly, so no
 * collector can bypass the quality layer.
 */
import { db, schema } from '../db'
import { eq, inArray } from 'drizzle-orm'
import {
  computeConfidence, dedupeHash, validate, ageDays,
  type Method, type QualityFlag, type SourceKind, type Volatility,
} from '../quality'
import { tryConvert } from '../currency'
import { flushNewItems, normalise, queueNewItems } from './items'

export type ObservationInput = {
  itemId: string
  categoryId: string
  retailerId?: string | null
  locationId?: string | null
  valueMin: number
  valueMax: number
  currency: string
  rawUnit: string
  rawQuantity?: number
  canonicalUnit?: string
  /** True when rawQuantity is already expressed in the canonical unit. */
  quantityIsCanonical?: boolean
  /**
   * Unit the source actually sold in. This wins over the item's stored
   * canonical unit: an item first seen in a countable table may later be
   * observed sold by weight, and the observation knows better than the
   * catalogue entry.
   */
  observedUnit?: 'kg' | 'l' | 'count'
  observedAt: string
  sourceId: string
  sourceKind: SourceKind
  volatility: Volatility
  method: Method
  /** Category domain, used to select the plausibility envelope. */
  domain?: string | null
  fetchId?: number | null
  note?: string | null
  extraFlags?: QualityFlag[]
}

export type WriteResult = { written: boolean; reason?: string; flags: QualityFlag[] }

/* ------------------------------------------------------------------ */
/* Bulk mode, for collection runs                                      */
/* ------------------------------------------------------------------ */

/**
 * One observation at a time is two round trips to the database — look for
 * a duplicate, then insert — and a collection writes thousands. Against a
 * hosted database that was most of a thirty-minute shop crawl, and GitHub
 * gives a private repository two thousand minutes a month for everything.
 *
 * In bulk mode (scripts/ingest.ts turns it on for each collector) rows are
 * queued. Every few hundred, one indexed query finds which of the queued
 * hashes already exist — anywhere, whatever the source, exactly as the
 * single-row check does — and the rest go in as one multi-row insert.
 * The website's own writes, a moderator approving a contribution, stay
 * one at a time and immediate.
 */
type Pending = { hash: string; values: typeof schema.priceObservations.$inferInsert }
type Bulk = { pending: Pending[]; queued: number; written: number; duplicates: number; repaired: number; failed: number; error?: string }

let bulk: Bulk | null = null
const FLUSH_AT = 400

export function beginBulkWrites(): void {
  bulk = { pending: [], queued: 0, written: 0, duplicates: 0, repaired: 0, failed: 0 }
  queueNewItems(true)
}

/** Write what is queued and leave bulk mode. Returns what actually happened. */
export async function endBulkWrites(): Promise<Omit<Bulk, 'pending'> | null> {
  if (!bulk) return null
  await flushObservations()
  try {
    /* Items met without an observation to write, a duplicate price say. */
    await flushNewItems()
  } catch (e) {
    bulk.error ??= e instanceof Error ? e.message : String(e)
  }
  queueNewItems(false)
  const { pending: _pending, ...stats } = bulk
  bulk = null
  return stats
}

async function flushObservations(): Promise<void> {
  const b = bulk
  if (!b || !b.pending.length) return
  const batch = b.pending.splice(0)

  try {
    /* The items these rows name go in first, so no row is ever saved
       naming an item that is not there. */
    await flushNewItems()

    const po = schema.priceObservations
    const existing = new Map<string, { id: number; rawUnit: string; rawQuantity: number | null; normValueMin: number | null; normUnit: string | null }>()
    const hashes = [...new Set(batch.map((p) => p.hash))]
    for (let i = 0; i < hashes.length; i += 400) {
      const rows = await db
        .select({ id: po.id, hash: po.dedupeHash, rawUnit: po.rawUnit, rawQuantity: po.rawQuantity, normValueMin: po.normValueMin, normUnit: po.normUnit })
        .from(po)
        .where(inArray(po.dedupeHash, hashes.slice(i, i + 400)))
        .all()
      for (const r of rows) if (r.hash) existing.set(r.hash, r)
    }

    const fresh: Pending['values'][] = []
    for (const p of batch) {
      const had = existing.get(p.hash)
      if (had) {
        b.duplicates++
        /* The same reading, but read better: the pack parser learned
           something ("4s" is four rolls, not one). The stored row takes
           the new pack and unit price rather than keeping the old
           mistake alongside the correction. */
        const v = p.values
        if (had.id > 0 && (had.rawUnit !== v.rawUnit || had.rawQuantity !== v.rawQuantity || had.normUnit !== (v.normUnit ?? null) || !sameValue(had.normValueMin, v.normValueMin ?? null))) {
          await db
            .update(po)
            .set({ rawUnit: v.rawUnit, rawQuantity: v.rawQuantity, normValueMin: v.normValueMin, normValueMax: v.normValueMax, normUnit: v.normUnit })
            .where(eq(po.id, had.id))
            .run()
          b.repaired++
          had.id = -1
        }
        continue
      }
      /* Twice in one batch is a duplicate too. */
      existing.set(p.hash, { id: -1, rawUnit: p.values.rawUnit, rawQuantity: p.values.rawQuantity ?? null, normValueMin: p.values.normValueMin ?? null, normUnit: p.values.normUnit ?? null })
      fresh.push(p.values)
    }

    for (let i = 0; i < fresh.length; i += 100) {
      await db.insert(schema.priceObservations).values(fresh.slice(i, i + 100)).run()
      b.written += Math.min(100, fresh.length - i)
    }
  } catch (e) {
    b.failed += batch.length
    b.error = e instanceof Error ? e.message : String(e)
  }
}

function sameValue(a: number | null, b: number | null): boolean {
  if (a == null || b == null) return a === b
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a))
}

export async function writeObservation(o: ObservationInput): Promise<WriteResult> {
  const rawQuantity = o.rawQuantity ?? 1

  // Normalise to the canonical unit where we can.
  let normValueMin: number | null = null
  let normValueMax: number | null = null
  let normUnit: string | null = null
  const targetUnit = o.observedUnit ?? o.canonicalUnit
  if (targetUnit) {
    const nMin = normalise(o.valueMin, o.rawUnit, rawQuantity, targetUnit, o.quantityIsCanonical)
    const nMax = normalise(o.valueMax, o.rawUnit, rawQuantity, targetUnit, o.quantityIsCanonical)
    if (nMin && nMax) {
      normValueMin = nMin.value
      normValueMax = nMax.value
      normUnit = nMin.unit
    }
  }

  // USD equivalent, used only to judge plausibility against unit envelopes.
  let usdEquivalentMin: number | null = null
  if (normValueMin != null) {
    if (o.currency === 'USD') usdEquivalentMin = normValueMin
    else {
      const c = await tryConvert(normValueMin, o.currency, 'USD', 'official', o.observedAt)
      usdEquivalentMin = c?.value ?? null
    }
  }

  const flags: QualityFlag[] = [
    ...validate({
      valueMin: o.valueMin, valueMax: o.valueMax, currency: o.currency,
      normValueMin, normValueMax, normUnit, observedAt: o.observedAt, usdEquivalentMin,
      domain: o.domain,
    }),
    ...(o.extraFlags ?? []),
  ]

  // A severe flag never blocks the write — the record is the evidence — but
  // it does suppress the row from aggregates via its confidence penalty.
  const confidence = computeConfidence({
    sourceKind: o.sourceKind,
    ageDays: ageDays(o.observedAt),
    volatility: o.volatility,
    method: o.method,
    nAgreeing: 1,
    flags,
  })

  const hash = dedupeHash({
    itemId: o.itemId, retailerId: o.retailerId, locationId: o.locationId,
    observedAt: o.observedAt, value: o.valueMin, currency: o.currency,
  })

  const values: Pending['values'] = {
    itemId: o.itemId,
    categoryId: o.categoryId,
    retailerId: o.retailerId ?? null,
    locationId: o.locationId ?? null,
    valueMin: o.valueMin,
    valueMax: o.valueMax,
    currency: o.currency,
    rawUnit: o.rawUnit,
    rawQuantity,
    normValueMin,
    normValueMax,
    normUnit,
    observedAt: o.observedAt,
    sourceId: o.sourceId,
    fetchId: o.fetchId ?? null,
    method: o.method,
    confidence,
    qualityFlags: flags.length ? JSON.stringify(flags) : null,
    dedupeHash: hash,
    note: o.note ?? null,
  }

  if (bulk) {
    /* Queued. Whether it was new is settled at the flush, which is what
       the run records; the collector's own count is provisional. */
    bulk.pending.push({ hash, values })
    bulk.queued++
    if (bulk.pending.length >= FLUSH_AT) await flushObservations()
    return { written: true, reason: 'queued', flags }
  }

  const dup = await db.select({ id: schema.priceObservations.id })
    .from(schema.priceObservations)
    .where(eq(schema.priceObservations.dedupeHash, hash))
    .get()
  if (dup) return { written: false, reason: 'duplicate', flags }

  await db.insert(schema.priceObservations).values(values).run()

  return { written: true, flags }
}
