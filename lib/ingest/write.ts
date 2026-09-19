/**
 * The single write path for price observations.
 *
 * Every observation goes through validation, normalisation, confidence
 * scoring and dedupe here. Collectors cannot insert directly, so no
 * collector can bypass the quality layer.
 */
import { db, schema } from '../db'
import { eq } from 'drizzle-orm'
import {
  computeConfidence, dedupeHash, validate, ageDays,
  type Method, type QualityFlag, type SourceKind, type Volatility,
} from '../quality'
import { tryConvert } from '../currency'
import { normalise } from './items'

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

  const dup = await db.select({ id: schema.priceObservations.id })
    .from(schema.priceObservations)
    .where(eq(schema.priceObservations.dedupeHash, hash))
    .get()
  if (dup) return { written: false, reason: 'duplicate', flags }

  await db.insert(schema.priceObservations).values({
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
  }).run()

  return { written: true, flags }
}
