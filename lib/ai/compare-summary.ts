/**
 * A comparison, explained in words.
 *
 * The numbers are the engine's. This writes the sentence around them
 * and is structurally prevented from doing anything else.
 *
 * The temptation with a feature like this is to let the model look the
 * answer up — search the web, find a cost-of-living figure for two
 * Zimbabwean cities, and write a confident paragraph. That would be a
 * different product: every figure on this platform can be traced to an
 * observation with a date and a source, and a number that arrived from
 * a search engine cannot. Worse, it would be untraceable *and*
 * plausible, which is the combination this whole codebase is built to
 * avoid.
 *
 * So the model is handed the comparison that `compareCities` already
 * computed — the same figures the table above the summary renders — and
 * told to explain them. Then every numeral it wrote is checked against
 * the numerals it was given, using the same `checkGrounding` the
 * assistant uses. A summary containing a number nobody computed is
 * discarded rather than shown.
 */
import { availableProviders } from './providers'
import { checkGrounding } from './grounding'
import type { CityComparison } from '../calc/compare'
import { COMPARABILITY_LABEL } from '../calc/comparability'
import { roundSensibly, type Range } from '../calc/range'

const SYSTEM = `You explain cost-of-living comparisons for a Zimbabwean audience.

You will be given a completed comparison of two cities: a line for each spending category, the difference between them, and how comparable the evidence is.

Write two or three short sentences, in plain British English, that help somebody decide. Say what actually differs and what does not, and be honest about what the evidence will not support.

Rules, all of them absolute:
- Use ONLY the figures given to you. Never introduce a number of your own, never estimate, never round to a figure that was not provided.
- Where a line is marked "one national figure", say that it is the same on both sides because that is how the data is held, not because the cities charge alike.
- Where the comparison is marked not comparable or too close to call, say so plainly instead of picking a winner.
- No headings, no bullet points, no preamble. Just the sentences.`

/**
 * Rounded exactly as the page rounds it.
 *
 * `Math.abs(Math.round(-155.5))` is 155 and `Math.round(Math.abs(-155.5))`
 * is 156, so the summary said US$155 while the table beside it said
 * US$156 — a one-dollar disagreement between two numbers derived from
 * the same figure, which is precisely the kind of thing that makes a
 * careful reader stop trusting both.
 */
const magnitude = (v: number) => Math.round(Math.abs(v))

/**
 * A total as the page prints it.
 *
 * Handed the typical figure, the model wrote "Mutare at US$840 compared
 * to Harare at US$1,000" — both true, and neither anywhere on the page,
 * which shows bands. A summary quoting numbers the reader cannot find
 * above it is worse than one that says less. So it gets the band ends,
 * rounded the way `formatRange` rounds them, and nothing else.
 */
const band = (r: Range) => `US$${roundSensibly(r.low)} to US$${roundSensibly(r.high)}`

/** The comparison as the model sees it: figures, and nothing else. */
function brief(cmp: CityComparison): string {
  const lines = cmp.lines.map((l) => {
    const a = l.a && !l.a.missing ? band(l.a.range) : null
    const b = l.b && !l.b.missing ? band(l.b.range) : null
    const scope =
      l.scope === 'national' ? 'one national figure' : l.scope === 'yours' ? 'the reader’s own figure' : 'priced per city'
    const diff =
      l.difference == null
        ? 'no difference shown'
        : Math.round(l.difference) === 0
          ? 'identical'
          : `US$${magnitude(l.difference)} ${l.difference < 0 ? 'cheaper' : 'dearer'} in ${cmp.b.name}`
    return `- ${l.label}: ${cmp.a.name} ${a ?? 'not held'}, ${cmp.b.name} ${
      b ?? 'not held'
    }, ${diff} (${scope}, ${COMPARABILITY_LABEL[l.verdict].toLowerCase()})`
  })

  return [
    `Comparing ${cmp.a.name} with ${cmp.b.name}.`,
    `Household: ${cmp.household.adults} adults, ${cmp.household.children} children, ${cmp.household.lifestyle} lifestyle.`,
    `${cmp.a.name} monthly total ${band(cmp.a.budget.total)}. ${cmp.b.name} monthly total ${band(cmp.b.budget.total)}. These are bands, not single figures — quote them as bands.`,
    /* Written as a direction and a magnitude rather than a signed
       number: handed "US$-155" a model writes "the difference of
       US$-155", which is not how anybody says it. */
    cmp.totalDifference == null
      ? 'No overall difference can be given: a major category is missing on one side.'
      : magnitude(cmp.totalDifference) === 0
        ? `Overall the two totals come out identical, so there is nothing to choose between them on what we hold.`
        : `Overall, ${cmp.b.name} is US$${magnitude(cmp.totalDifference)} a month ${
            cmp.totalDifference < 0 ? 'cheaper' : 'dearer'
          } than ${cmp.a.name}${
            cmp.decisive ? '.' : ', which is inside the uncertainty in the bands, so it is too close to call.'
          }`,
    `Overall comparability: ${COMPARABILITY_LABEL[cmp.verdict].toLowerCase()}.`,
    cmp.national.length ? `Held as one national figure: ${cmp.national.join(', ')}.` : '',
    cmp.local.length ? `Priced city by city: ${cmp.local.join(', ')}.` : '',
    cmp.excluded.length ? `Not held at all: ${cmp.excluded.join(', ')}.` : '',
    '',
    'Lines:',
    ...lines,
  ]
    .filter(Boolean)
    .join('\n')
}

/** Every figure the model was given, for the grounding check. */
function allowedNumbers(cmp: CityComparison): number[] {
  const out: number[] = [
    cmp.household.adults,
    cmp.household.children,
    /* Band ends, because that is what the model was given and what the
       page shows. The typicals are deliberately absent: a figure the
       reader cannot find above the summary should not appear in it. */
    roundSensibly(cmp.a.budget.total.low),
    roundSensibly(cmp.a.budget.total.high),
    roundSensibly(cmp.b.budget.total.low),
    roundSensibly(cmp.b.budget.total.high),
  ]
  if (cmp.totalDifference != null) {
    out.push(Math.round(cmp.totalDifference), magnitude(cmp.totalDifference))
  }
  for (const l of cmp.lines) {
    if (l.a && !l.a.missing) out.push(roundSensibly(l.a.range.low), roundSensibly(l.a.range.high))
    if (l.b && !l.b.missing) out.push(roundSensibly(l.b.range.low), roundSensibly(l.b.range.high))
    if (l.difference != null) out.push(Math.round(l.difference), magnitude(l.difference))
  }
  return out
}

export type CompareSummary = {
  text: string
  /** Which model wrote it, for the line that says so. */
  provider: string
}

/**
 * Explain a comparison, or return null.
 *
 * Null is an ordinary outcome — no provider, a slow endpoint, or a
 * draft that failed the grounding check. The page renders its table
 * either way; the summary is an addition to the evidence, never a
 * substitute for it.
 */
export async function compareSummary(cmp: CityComparison): Promise<CompareSummary | null> {
  const providers = availableProviders()
  if (!providers.length) return null

  const allowed = allowedNumbers(cmp)

  for (const provider of providers) {
    try {
      const res = await Promise.race([
        provider.chat(
          [
            { role: 'system', content: SYSTEM },
            { role: 'user', content: brief(cmp) },
          ],
          [],
          { maxTokens: 400 },
        ),
        /* Generous, because this renders inside a Suspense boundary:
           the table is already on screen and the summary arrives when
           it arrives. Twelve seconds was not enough for the free
           endpoint on a brief this long and the panel simply never
           appeared. */
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('summary timed out')), 28_000),
        ),
      ])

      const text = res.text.trim()
      if (text.length < 40) continue

      /* The same check the assistant runs on its own answers. A
         sentence carrying a figure nobody computed is thrown away,
         because a wrong number in a confident summary is worse than no
         summary at all. */
      const report = checkGrounding(text, allowed)
      if (!report.grounded) continue

      return { text, provider: provider.id }
    } catch {
      /* Next provider. */
    }
  }
  return null
}
