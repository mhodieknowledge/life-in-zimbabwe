import Link from 'next/link'
import type { Budget, BudgetCategory } from '@/lib/calc/budget'
import { CONFIDENCE_LABEL, formatRange, roundSensibly, type Range } from '@/lib/calc/range'
import { Button, Icon } from '@/components/ui'
import { ForgetSituation } from './RememberSituation'

/**
 * The month, worked out.
 *
 * This is the section the whole page exists to reach: a household, a
 * city, and what that costs — produced by the same engine the planner
 * runs, never by copy.
 *
 * Three rules it does not bend.
 *
 * It says whose month it is. When the reader has told us nothing it is
 * labelled an example and named as such in the heading, not slipped in
 * as though it were theirs.
 *
 * It shows what is missing. `completeness` already knows which
 * categories could not be priced; a total that quietly omits rent is the
 * failure this product exists to avoid, so missing major lines are
 * listed under the figure rather than rounded away.
 *
 * It grades itself. The confidence is the engine's own — earned from
 * observation count, recency, agreement and locality — not a percentage
 * invented to look precise.
 */

const money = (v: number) => `US$${Math.round(v).toLocaleString()}`
const bare = (v: number) => Math.round(v).toLocaleString()

/** The lines worth showing on a front page, in the order a month is lived. */
const SHOWN = ['housing', 'food', 'transport', 'electricity', 'mobile', 'other'] as const

/**
 * What each line rests on, said plainly.
 *
 * The engine knows the difference between a published tariff, a price
 * seen in a shop and a compiled reference band. The reader deserves to
 * know it too — particularly for rent, which is the largest line and the
 * weakest evidence.
 */
function basisNote(c: BudgetCategory): string | null {
  if (c.assumptions.length) return c.assumptions[0]
  return null
}

/**
 * Whose month is on screen.
 *
 * The distinction matters more than it looks. Tapping "Bulawayo" on the
 * demonstration does not tell us anything about the reader, so the
 * result must not start calling itself theirs — that would be the page
 * asserting something it does not know, which is the one thing this
 * product is not allowed to do.
 *
 *   example — nothing known about the reader; a real household, labelled.
 *   yours   — the situation they gave the planner, priced.
 *   whatif  — their situation with one answer changed on this page.
 */
export type PictureMode = 'example' | 'yours' | 'whatif'

const EYEBROW: Record<PictureMode, string> = {
  example: 'An example',
  yours: 'Your situation',
  whatif: 'A what-if',
}

const TOTAL_LABEL: Record<PictureMode, string> = {
  example: 'Estimated monthly picture',
  yours: 'Your estimated month',
  whatif: 'Estimated monthly picture',
}

export function MonthlyPicture({
  budget,
  heading,
  household,
  place,
  mode,
  baseline,
  planHref,
  switcher,
}: {
  budget: Budget
  heading: string
  household: string
  place: string
  mode: PictureMode
  /**
   * The month the reader actually told us about, when this one is a
   * what-if against it.
   *
   * A what-if that shows a second standalone total makes the reader
   * hold the first in their head and subtract — which is the one piece
   * of arithmetic the page exists to do for them.
   */
  baseline?: { total: Range; label: string }
  planHref: string
  switcher?: React.ReactNode
}) {
  const lines = SHOWN
    .map((id) => budget.categories.find((c) => c.id === id))
    .filter((c): c is BudgetCategory => c != null && !c.missing && c.range.typical > 0)

  /* Rounded before it is compared, so the sentence can never disagree
     with the two figures the reader can see above it. */
  const difference = (() => {
    if (!baseline) return null
    const now = roundSensibly(budget.total.typical)
    const was = roundSensibly(baseline.total.typical)
    const delta = now - was
    if (Math.abs(delta) < 1) {
      return { dir: 'flat', text: `About the same as ${baseline.label}.` }
    }
    return {
      dir: delta < 0 ? 'down' : 'up',
      text: `${money(Math.abs(delta))} a month ${delta < 0 ? 'less' : 'more'} than ${baseline.label}.`,
    }
  })()

  const majorMissing = budget.completeness.missing.filter((m) => m.major)
  const minorMissing = budget.completeness.missing.filter((m) => !m.major)

  return (
    <div className="liz-picture">
      <div className="liz-picture__head">
        <div style={{ minWidth: 0 }}>
          <span className="liz-picture__eyebrow">{EYEBROW[mode]}</span>
          <h2 className="t-h2" style={{ marginTop: 6 }}>{heading}</h2>
          <p className="liz-picture__who">
            {household} · {place}
            {mode !== 'example' && <ForgetSituation label="Not you?" />}
          </p>
        </div>
      </div>

      {switcher}

      <div className="liz-picture__lines">
        {lines.map((c) => (
          <div key={c.id} className="liz-picture__line">
            <span className="liz-picture__label">
              {c.label}
              {basisNote(c) && <span className="liz-picture__basis">{basisNote(c)}</span>}
            </span>
            <span className="liz-picture__value num">{formatRange(c.range, money, bare)}</span>
          </div>
        ))}
      </div>

      <div className="liz-picture__total">
        <span className="t-label">{TOTAL_LABEL[mode]}</span>
        <p className="liz-picture__figure num">{formatRange(budget.total, money, bare)}</p>
        {difference && (
          <p className="liz-picture__delta" data-dir={difference.dir}>
            {difference.text}
          </p>
        )}
        <p className="liz-picture__grade">
          <Icon name="verified" size={15} />
          {CONFIDENCE_LABEL[budget.confidence]} — graded from how much current evidence each line rests on.
        </p>
      </div>

      {/* What the figure does not cover. Stated, never absorbed. */}
      {(majorMissing.length > 0 || minorMissing.length > 0) && (
        <div className="liz-picture__gaps">
          {majorMissing.length > 0 && (
            <p className="t-sm">
              <strong>Not in this figure:</strong>{' '}
              {majorMissing.map((m) => m.label.toLowerCase()).join(', ')} — so a real month costs more.
            </p>
          )}
          {minorMissing.length > 0 && (
            <p className="t-sm" style={{ color: 'var(--text-3)' }}>
              {minorMissing.map((m) => m.label).join(' and ')}{' '}
              {minorMissing.length === 1 ? 'is' : 'are'} not collected yet. Add{' '}
              {minorMissing.length === 1 ? 'yours' : 'them'} in the full picture.
            </p>
          )}
        </div>
      )}

      <div className="liz-picture__actions">
        <Button href={planHref} variant="filled" trailingIcon="arrow_forward">
          {mode === 'yours' ? 'See your full picture' : mode === 'whatif' ? 'Plan this one properly' : 'Work out mine'}
        </Button>
        {mode === 'example' && (
          <Link href="/compare" className="liz-picture__alt">
            or compare cities
          </Link>
        )}
      </div>
    </div>
  )
}

/**
 * Change one thing and watch the month change.
 *
 * Links rather than a form, so it works with JavaScript off and each
 * state has its own shareable URL. Deliberately two questions and no
 * more: this is a demonstration that the engine responds, not a second
 * planner competing with the real one.
 */
export function PictureSwitcher({
  cities,
  cityId,
  households,
  household,
  hrefFor,
}: {
  cities: { id: string; name: string }[]
  cityId: string
  households: { value: string; label: string }[]
  household: string
  hrefFor: (next: { city?: string; household?: string }) => string
}) {
  return (
    <div className="liz-switcher">
      <fieldset className="liz-switcher__group">
        <legend className="t-label">City</legend>
        <div className="liz-switcher__row">
          {cities.map((c) => (
            <Link
              key={c.id}
              href={hrefFor({ city: c.id })}
              className="liz-switcher__chip"
              aria-current={c.id === cityId ? 'true' : undefined}
              data-on={c.id === cityId ? '' : undefined}
              scroll={false}
            >
              {c.name}
            </Link>
          ))}
        </div>
      </fieldset>

      <fieldset className="liz-switcher__group">
        <legend className="t-label">Household</legend>
        <div className="liz-switcher__row">
          {households.map((h) => (
            <Link
              key={h.value}
              href={hrefFor({ household: h.value })}
              className="liz-switcher__chip"
              aria-current={h.value === household ? 'true' : undefined}
              data-on={h.value === household ? '' : undefined}
              scroll={false}
            >
              {h.label}
            </Link>
          ))}
        </div>
      </fieldset>
    </div>
  )
}
