/**
 * Affordability.
 *
 * Benchmarked against ZIMSTAT's published poverty lines rather than an
 * invented threshold, so the verdict rests on government methodology and
 * can be checked against the source release.
 *
 * Every verdict states the currency and rate basis used, because in a
 * dual-currency economy with a ~50% spread between official and cash rates,
 * the same income produces genuinely different verdicts.
 */
import { db, schema } from '../db'
import { memo } from '../db/reference'
import { and, desc, eq } from 'drizzle-orm'
import { tryConvert, type RateBasis } from '../currency'
import type { CalcStep, SourceRef } from './types'
import { todayISO } from '../today'

export type PovertyLines = {
  fpl: number
  tcpl: number
  currency: string
  period: string
  documentUrl: string | null
}

export async function loadPovertyLines(): Promise<PovertyLines | null> {
  return memo('povertyLines', () => povertyLines())
}

async function povertyLines(): Promise<PovertyLines | null> {
  const rows = await db
    .select()
    .from(schema.officialStatistics)
    .where(and(eq(schema.officialStatistics.measure, 'level')))
    .orderBy(desc(schema.officialStatistics.period))
    .all()

  const fpl = rows.find((r) => r.series === 'poverty_fpl')
  const tcpl = rows.find((r) => r.series === 'poverty_tcpl')
  if (!fpl || !tcpl) return null

  return {
    fpl: fpl.value,
    tcpl: tcpl.value,
    currency: fpl.currency ?? 'ZWG',
    period: fpl.period,
    documentUrl: fpl.documentUrl,
  }
}

export type PovertyClass =
  | 'below_fpl'
  | 'below_tcpl'
  | 'above_constrained'
  | 'moderate'
  | 'comfortable'
  | 'unknown'

export const POVERTY_LABELS: Record<PovertyClass, string> = {
  below_fpl: 'Below the Food Poverty Line',
  below_tcpl: 'Below the Total Consumption Poverty Line',
  above_constrained: 'Above the poverty line, but constrained',
  moderate: 'Moderate headroom',
  comfortable: 'Comfortable headroom',
  unknown: 'Cannot be classified',
}

export type PressureBand = 'comfortable' | 'manageable' | 'tight' | 'critical' | 'deficit'

export function pressureBand(ratio: number): PressureBand {
  if (ratio > 1) return 'deficit'
  if (ratio >= 0.9) return 'critical'
  if (ratio >= 0.7) return 'tight'
  if (ratio >= 0.5) return 'manageable'
  return 'comfortable'
}

export function classifyPoverty(ratio: number): PovertyClass {
  // 0.69 is FPL/TCPL from the published lines, not a chosen number.
  if (!Number.isFinite(ratio) || ratio < 0) return 'unknown'
  if (ratio < 0.69) return 'below_fpl'
  if (ratio < 1.0) return 'below_tcpl'
  if (ratio < 1.5) return 'above_constrained'
  if (ratio < 2.5) return 'moderate'
  return 'comfortable'
}

export type AffordabilityResult = {
  netIncome: number
  currency: string
  basis: RateBasis
  essentialCost: number
  discretionaryCost: number
  totalCost: number
  surplus: number
  expensePressure: number
  essentialPressure: number
  pressure: PressureBand
  householdSize: number
  householdTcpl: number | null
  povertyRatio: number | null
  povertyClass: PovertyClass
  povertyLines: PovertyLines | null
  steps: CalcStep[]
  sources: SourceRef[]
  assumptions: string[]
  warnings: string[]
}

export async function computeAffordability(args: {
  netIncome: number
  currency: string
  basis: RateBasis
  essentialCost: number
  discretionaryCost: number
  adults: number
  children: number
  at?: string
}): Promise<AffordabilityResult> {
  const at = args.at ?? todayISO()
  const householdSize = args.adults + args.children
  const totalCost = args.essentialCost + args.discretionaryCost
  const surplus = args.netIncome - totalCost
  const expensePressure = args.netIncome > 0 ? totalCost / args.netIncome : Number.POSITIVE_INFINITY
  const essentialPressure = args.netIncome > 0 ? args.essentialCost / args.netIncome : Number.POSITIVE_INFINITY

  const lines = await loadPovertyLines()
  const warnings: string[] = []
  const assumptions: string[] = []
  const steps: CalcStep[] = [
    { label: 'Net income', detail: 'Entered by you', value: args.netIncome, unit: args.currency },
    { label: 'Essential costs', detail: 'Categories classified as essential', value: Number(args.essentialCost.toFixed(2)), unit: args.currency },
    { label: 'Discretionary costs', detail: 'Everything else', value: Number(args.discretionaryCost.toFixed(2)), unit: args.currency },
    { label: 'Total cost', detail: 'Essential plus discretionary', value: Number(totalCost.toFixed(2)), unit: args.currency },
    { label: 'Surplus', detail: `${args.netIncome.toFixed(2)} − ${totalCost.toFixed(2)}`, value: Number(surplus.toFixed(2)), unit: args.currency },
    { label: 'Expense pressure', detail: `${totalCost.toFixed(2)} ÷ ${args.netIncome.toFixed(2)}`, value: Number(expensePressure.toFixed(3)), unit: 'ratio' },
  ]

  const sources: SourceRef[] = []
  let householdTcpl: number | null = null
  let povertyRatio: number | null = null
  let povertyClass: PovertyClass = 'unknown'

  if (lines) {
    const zimstat = await db.select().from(schema.sources).where(eq(schema.sources.id, 'zimstat')).get()
    if (zimstat) {
      sources.push({ id: zimstat.id, name: zimstat.name, url: lines.documentUrl ?? zimstat.homepageUrl, asOf: lines.period, kind: 'official' })
    }

    // Express the poverty line in the user's currency at their chosen basis.
    let tcplPerPerson = lines.tcpl
    if (lines.currency !== args.currency) {
      const c = await tryConvert(lines.tcpl, lines.currency, args.currency, args.basis, at)
      if (c) {
        tcplPerPerson = c.value
        assumptions.push(
          `The poverty line is published in ${lines.currency}. It has been converted to ${args.currency} at the ${args.basis.replace(/_/g, ' ')} rate. A different rate basis would change this verdict.`,
        )
      } else {
        warnings.push(
          `The official poverty line is published in ${lines.currency} and no ${args.basis.replace(/_/g, ' ')} rate is available to convert it to ${args.currency}, so no poverty classification is shown.`,
        )
        tcplPerPerson = Number.NaN
      }
    }

    if (Number.isFinite(tcplPerPerson)) {
      householdTcpl = tcplPerPerson * householdSize
      povertyRatio = householdTcpl > 0 ? args.netIncome / householdTcpl : null
      povertyClass = povertyRatio != null ? classifyPoverty(povertyRatio) : 'unknown'

      steps.push(
        { label: `Poverty line (${lines.period})`, detail: `ZIMSTAT TCPL, ${tcplPerPerson.toFixed(2)} per person per month`, value: Number(tcplPerPerson.toFixed(2)), unit: args.currency },
        { label: 'Household poverty line', detail: `${tcplPerPerson.toFixed(2)} × ${householdSize} people`, value: Number(householdTcpl.toFixed(2)), unit: args.currency },
        { label: 'Income vs poverty line', detail: `${args.netIncome.toFixed(2)} ÷ ${householdTcpl.toFixed(2)}`, value: povertyRatio != null ? Number(povertyRatio.toFixed(3)) : undefined, unit: 'ratio' },
      )
      assumptions.push(
        'The poverty line is a per-person figure scaled linearly by household size, which is how ZIMSTAT presents it. It is not adjusted for economies of scale within a household.',
      )
    }
  } else {
    warnings.push('No official poverty line is currently held, so no poverty classification is shown. We do not substitute our own threshold.')
  }

  if (args.netIncome <= 0) {
    warnings.push('No income was entered, so affordability cannot be assessed.')
  }

  return {
    netIncome: args.netIncome,
    currency: args.currency,
    basis: args.basis,
    essentialCost: args.essentialCost,
    discretionaryCost: args.discretionaryCost,
    totalCost,
    surplus,
    expensePressure,
    essentialPressure,
    pressure: pressureBand(expensePressure),
    householdSize,
    householdTcpl,
    povertyRatio,
    povertyClass,
    povertyLines: lines,
    steps,
    sources,
    assumptions,
    warnings,
  }
}
