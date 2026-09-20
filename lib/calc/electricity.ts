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
import { applianceKwh, APPLIANCE_MAP, USAGE_PATTERNS, type ApplianceId } from './appliances'
import { tryConvert } from '../currency'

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

/* ------------------------------------------------------------------ */
/* The advisor: appliances in, a bill and advice out                   */
/* ------------------------------------------------------------------ */

export type ApplianceLine = {
  id: ApplianceId
  label: string
  patternLabel: string
  kwhPerMonth: number
  /** What the bill would drop by if this one were switched off, in USD. */
  savingIfOff: number
  /** Share of the units used. These do sum to 100. */
  sharePct: number
}

export type ElectricityAdvice = {
  kwh: number
  usd: number
  /** The same bill at the official rate, for anyone paying in local money. */
  zwg: number | null
  zwgRate: number | null
  lines: ApplianceLine[]
  /** What is worth doing something about, in order. */
  tips: string[]
  bandSteps: CalcStep[]
  asOf: string | null
  warnings: string[]
}

/**
 * Price a home from what it runs and when.
 *
 * Two different questions get two different numbers, because on a stepped
 * tariff they genuinely differ.
 *
 * "How much of my usage is this?" is a share of units, and shares of
 * units sum to a hundred.
 *
 * "What would I save by switching it off?" is the bill with it minus the
 * bill without it — and because every appliance can claim to be the one
 * pushing you into the top band, those savings sum to far more than the
 * bill. That is not a bug in the arithmetic, it is what marginal means:
 * each is true on its own, none of them are true together. So the saving
 * is reported as a saving and never as a share.
 */
export async function adviseElectricity(
  usage: { id: ApplianceId; hoursPerDay: number }[],
  adults = 1,
  children = 0,
): Promise<ElectricityAdvice> {
  const on = usage.filter((u) => u.hoursPerDay > 0)
  const overrides = Object.fromEntries(on.map((u) => [u.id, u.hoursPerDay])) as Partial<Record<ApplianceId, number>>
  const all = applianceKwh(on.map((u) => u.id), adults, children, overrides)

  const total = await computeElectricity(Math.round(all.kwhPerMonth))
  const zwg = await tryConvert(total.value, 'USD', 'ZWG', 'official', new Date().toISOString().slice(0, 10))

  /* Marginal cost per appliance: what the bill would drop by if this one
     were switched off, which is what a reader can actually act on. */
  const lines: ApplianceLine[] = []
  for (const u of on) {
    const rest = on.filter((x) => x.id !== u.id)
    const without = applianceKwh(
      rest.map((x) => x.id),
      adults,
      children,
      Object.fromEntries(rest.map((x) => [x.id, x.hoursPerDay])) as Partial<Record<ApplianceId, number>>,
    )
    const cheaper = await computeElectricity(Math.round(without.kwhPerMonth))
    const mine = all.breakdown.find((b) => b.id === u.id)
    const kwh = mine?.kwhPerMonth ?? 0
    lines.push({
      id: u.id,
      label: APPLIANCE_MAP.get(u.id)?.label ?? u.id,
      patternLabel: USAGE_PATTERNS.find((p) => Math.abs(p.hoursPerDay - u.hoursPerDay) < 0.01)?.label ?? `${u.hoursPerDay} h a day`,
      kwhPerMonth: kwh,
      savingIfOff: Number(Math.max(0, total.value - cheaper.value).toFixed(2)),
      sharePct: all.kwhPerMonth > 0 ? (kwh / all.kwhPerMonth) * 100 : 0,
    })
  }
  lines.sort((a, b) => b.sharePct - a.sharePct)

  /* Advice, only where there is something worth saying. A tip that saves
     forty cents is noise. */
  const tips: string[] = []
  const worst = lines[0]
  if (worst && worst.sharePct >= 25) {
    tips.push(`Your ${worst.label.toLowerCase()} uses ${Math.round(worst.sharePct)}% of your units. Switching it off entirely would take about ${fmtUsd(worst.savingIfOff)} off the bill.`)
  }
  const geyser = lines.find((l) => l.id === 'geyser')
  if (geyser && geyser.savingIfOff >= 3) {
    const half = await halfOf(on, 'geyser', adults, children, total.value)
    if (half >= 1) tips.push(`Heating water an hour less a day would save about ${fmtUsd(half)} a month.`)
  }
  if (!on.some((u) => u.id === 'geyser') && on.some((u) => u.id === 'kettle')) {
    tips.push('No geyser on this list. If you heat water with one, add it — it is usually the biggest single line on a Zimbabwean bill.')
  }
  if (total.value > 0 && all.kwhPerMonth > 0) {
    tips.push(`At this usage you would need about ${Math.round(all.kwhPerMonth)} units a month.`)
  }

  return {
    kwh: Math.round(all.kwhPerMonth),
    usd: Number(total.value.toFixed(2)),
    zwg: zwg ? Number(zwg.value.toFixed(2)) : null,
    zwgRate: zwg ? Number((zwg.value / total.value).toFixed(4)) : null,
    lines,
    tips,
    bandSteps: total.steps,
    asOf: total.asOf,
    warnings: total.warnings,
  }
}

function fmtUsd(v: number): string {
  return `US$${v.toFixed(2)}`
}

/** What halving one appliance's hours would save. */
async function halfOf(
  on: { id: ApplianceId; hoursPerDay: number }[],
  id: ApplianceId,
  adults: number,
  children: number,
  currentUsd: number,
): Promise<number> {
  const next = on.map((u) => (u.id === id ? { ...u, hoursPerDay: Math.max(0, u.hoursPerDay - 1) } : u))
  const usage = applianceKwh(
    next.map((u) => u.id),
    adults,
    children,
    Object.fromEntries(next.map((u) => [u.id, u.hoursPerDay])) as Partial<Record<ApplianceId, number>>,
  )
  const r = await computeElectricity(Math.round(usage.kwhPerMonth))
  return Number((currentUsd - r.value).toFixed(2))
}
