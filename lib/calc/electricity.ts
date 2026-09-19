/**
 * Stepped electricity tariff.
 *
 * ZETDC charges more per unit the more you use in a month, so the cost of
 * electricity is an integral over bands, not a rate times a quantity.
 * Averaging the bands would misstate every bill.
 */
import { db, schema } from '../db'
import { memo } from '../db/reference'
import { and, desc, eq, isNull, or, lte } from 'drizzle-orm'
import type { CalcResult, CalcStep, SourceRef } from './types'

export type TariffWithBands = {
  id: string
  name: string
  currency: string
  levyPct: number
  levyName: string | null
  validFrom: string
  confidence: number
  notes: string | null
  sourceId: string
  bands: { seq: number; fromUnits: number; toUnits: number | null; unitPrice: number }[]
}

export async function loadElectricityTariff(at?: string): Promise<TariffWithBands | null> {
  const date = at ?? new Date().toISOString().slice(0, 10)
  return memo(`tariff:electricity:${date}`, () => tariffFor(date))
}

async function tariffFor(date: string): Promise<TariffWithBands | null> {
  const t = await db
    .select()
    .from(schema.tariffs)
    .where(
      and(
        eq(schema.tariffs.service, 'electricity'),
        lte(schema.tariffs.validFrom, date),
        or(isNull(schema.tariffs.validTo), /* still open */ isNull(schema.tariffs.validTo)),
      ),
    )
    .orderBy(desc(schema.tariffs.validFrom))
    .limit(1)
    .get()

  if (!t) return null
  const bands = await db
    .select()
    .from(schema.tariffBands)
    .where(eq(schema.tariffBands.tariffId, t.id))
    .orderBy(schema.tariffBands.seq)
    .all()

  if (!bands.length) return null
  return {
    id: t.id, name: t.name, currency: t.currency, levyPct: t.levyPct, levyName: t.levyName,
    validFrom: t.validFrom, confidence: t.confidence, notes: t.notes, sourceId: t.sourceId,
    bands: bands.map((b) => ({ seq: b.seq, fromUnits: b.fromUnits, toUnits: b.toUnits, unitPrice: b.unitPrice })),
  }
}

/**
 * Integrate consumption across the tariff bands.
 *
 * Band widths are inclusive of both bounds: a "1-50 units" band is 50 units
 * wide, so the width is `to - from + 1`.
 */
export function stepCost(
  kwh: number,
  bands: TariffWithBands['bands'],
): { subtotal: number; steps: CalcStep[] } {
  const steps: CalcStep[] = []
  let remaining = Math.max(0, kwh)
  let subtotal = 0

  for (const b of bands) {
    if (remaining <= 0) break
    const width = b.toUnits == null ? Number.POSITIVE_INFINITY : b.toUnits - b.fromUnits + 1
    const used = Math.min(remaining, width)
    if (used <= 0) continue
    const cost = used * b.unitPrice
    subtotal += cost
    steps.push({
      label: b.toUnits == null ? `${b.fromUnits}+ units` : `${b.fromUnits}–${b.toUnits} units`,
      detail: `${used.toFixed(0)} units × ${b.unitPrice.toFixed(4)}`,
      value: Number(cost.toFixed(4)),
      unit: 'USD',
    })
    remaining -= used
  }

  return { subtotal, steps }
}

export async function computeElectricity(kwh: number, at?: string): Promise<CalcResult> {
  const tariff = await loadElectricityTariff(at)
  if (!tariff) {
    return {
      value: 0, unit: 'month', currency: 'USD', asOf: null, confidence: 0,
      sources: [], steps: [], assumptions: [],
      warnings: ['No electricity tariff is currently held, so this cost cannot be calculated. We do not estimate a tariff.'],
    }
  }

  const { subtotal, steps } = stepCost(kwh, tariff.bands)
  const levy = subtotal * tariff.levyPct
  const total = subtotal + levy

  const allSteps: CalcStep[] = [...steps]
  allSteps.push({ label: 'Subtotal', detail: `${kwh} units across ${steps.length} band(s)`, value: Number(subtotal.toFixed(4)), unit: 'USD' })
  if (tariff.levyPct > 0) {
    allSteps.push({
      label: `${tariff.levyName ?? 'Levy'} ${(tariff.levyPct * 100).toFixed(0)}%`,
      detail: `${subtotal.toFixed(2)} × ${tariff.levyPct}`,
      value: Number(levy.toFixed(4)), unit: 'USD',
    })
  }
  allSteps.push({ label: 'Total', detail: 'Subtotal plus levy', value: Number(total.toFixed(2)), unit: 'USD' })

  const source = await db.select().from(schema.sources).where(eq(schema.sources.id, tariff.sourceId)).get()
  const sources: SourceRef[] = source
    ? [{ id: source.id, name: source.name, url: source.homepageUrl, asOf: tariff.validFrom, kind: source.kind }]
    : []

  return {
    value: Number(total.toFixed(2)),
    unit: 'month',
    currency: tariff.currency,
    asOf: tariff.validFrom,
    confidence: tariff.confidence,
    sources,
    steps: allSteps,
    assumptions: [
      'Assumes a single monthly purchase. Buying in several smaller amounts within one month does not reset the bands.',
      tariff.notes ?? '',
    ].filter(Boolean),
    warnings: [],
  }
}
