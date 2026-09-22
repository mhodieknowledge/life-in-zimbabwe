/**
 * Whether two places can honestly be compared on a line.
 *
 * The platform already knows, per category, how good its evidence is —
 * `confidence` grades it and `missing` says when there is none. What it
 * did not have was a word for the middle case: both cities priced, but
 * one of them on a compiled band and the other on observed prices. A
 * comparison like that is not wrong, it is weaker than it looks, and
 * showing it in the same typeface as a solid one is how a reader comes
 * to trust the wrong number.
 *
 * So there are three answers, and the UI is expected to render them
 * differently:
 *
 *   comparable   — both sides rest on evidence of the same kind, and it
 *                  is evidence rather than a reference band.
 *   partial      — both sides have a figure, but one is materially
 *                  weaker, or both rest on compiled rather than
 *                  observed data. Show it; caveat it.
 *   incomparable — at least one side has nothing. Do not subtract two
 *                  numbers when one of them does not exist.
 *
 * This is deliberately not a score. A percentage would invite exactly
 * the false precision the rest of the engine refuses.
 */
import type { BudgetCategory } from './budget'
import type { Confidence } from './range'

export type Comparability = 'comparable' | 'partial' | 'incomparable'

export const COMPARABILITY_LABEL: Record<Comparability, string> = {
  comparable: 'Comparable',
  partial: 'Partly comparable',
  incomparable: 'Not comparable',
}

/** Ranked weakest to strongest, so two grades can be ordered. */
const ORDER: Confidence[] = ['none', 'low', 'moderate', 'high']

const rank = (c: Confidence) => ORDER.indexOf(c)

/**
 * Judge one category across two places.
 *
 * `low` on both sides is the rent case: every Zimbabwean rent figure on
 * this platform is a compiled band, so two of them can be set beside each
 * other but the difference between them is not a measurement. That is
 * `partial`, never `comparable`.
 */
export function comparabilityOf(a: BudgetCategory | undefined, b: BudgetCategory | undefined): Comparability {
  if (!a || !b || a.missing || b.missing) return 'incomparable'

  const weakest = Math.min(rank(a.confidence), rank(b.confidence))
  const gap = Math.abs(rank(a.confidence) - rank(b.confidence))

  if (weakest <= rank('low')) return 'partial'
  if (gap >= 2) return 'partial'
  return 'comparable'
}

/** Why it reads the way it does, in a sentence a reader can act on. */
export function comparabilityReason(
  verdict: Comparability,
  label: string,
  a: BudgetCategory | undefined,
  b: BudgetCategory | undefined,
  places: [string, string],
): string {
  if (verdict === 'incomparable') {
    const aGone = !a || a.missing
    const bGone = !b || b.missing
    const why = (aGone ? a?.warnings[0] : b?.warnings[0]) ?? 'Nothing is held for it.'
    /* Usually neither city has it — water and home internet are absent
       everywhere — and naming only the first one implies the second has
       a figure we are withholding. */
    const where = aGone && bGone ? 'either city' : aGone ? places[0] : places[1]
    return `${label} is not held for ${where}. ${why}`
  }
  if (verdict === 'partial') {
    if (a && b && a.confidence === 'low' && b.confidence === 'low') {
      return `Both figures are compiled rather than observed, so the gap between them is weaker evidence than the numbers suggest.`
    }
    const weaker = a && b && rank(a.confidence) < rank(b.confidence) ? places[0] : places[1]
    return `The evidence for ${label.toLowerCase()} is thinner in ${weaker}, so treat the difference as indicative.`
  }
  return `Both cities have comparable evidence for ${label.toLowerCase()}.`
}

/**
 * The verdict for a whole comparison.
 *
 * Weighted, not simply weakest. An early version took the weakest line
 * and so declared Harare and Bulawayo flatly incomparable because
 * municipal water tariffs are not collected — which is true of water and
 * false of the comparison, and telling a reader that two cities cannot be
 * compared at all, when housing, food, transport and power all compare
 * fine, is its own kind of dishonesty.
 *
 * So the majors decide the headline and the minors can only soften it:
 *
 *   a major line with a hole      -> incomparable (a total with housing
 *                                    missing on one side is not a total)
 *   a weak major, or a minor hole -> partial
 *   otherwise                     -> comparable
 */
export function overallComparability(
  lines: { verdict: Comparability; major: boolean }[],
): Comparability {
  const present = lines.filter((l) => l.verdict !== undefined)
  if (!present.length) return 'incomparable'

  const majors = present.filter((l) => l.major)
  if (majors.some((l) => l.verdict === 'incomparable')) return 'incomparable'
  /* Nothing major to lean on at all — whatever is left cannot carry a
     comparison between two places. */
  if (!majors.length) return 'partial'
  if (majors.some((l) => l.verdict === 'partial')) return 'partial'
  if (present.some((l) => l.verdict !== 'comparable')) return 'partial'
  return 'comparable'
}
