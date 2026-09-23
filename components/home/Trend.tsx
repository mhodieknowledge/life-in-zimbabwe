import { Icon } from '@/components/ui'

/**
 * A direction, drawn only where two observations support one.
 *
 * An arrow on a dashboard is a claim — this moved, this way, by this
 * much — and it is the easiest kind of claim to fake, because a flat
 * grey dash looks like data and costs nothing to render. So this takes
 * the previous reading rather than a percentage: given nothing to
 * compare against it returns nothing, and the space stays empty.
 *
 * The cash rate is the case that matters. We hold exactly one
 * observation of it, so it gets no arrow while the official rate beside
 * it does, and the difference between the two is visible rather than
 * smoothed over.
 */
export function Trend({
  now,
  previous,
  /** Rising prices are bad news; a rising exchange rate is not news at all. */
  tone = 'cost',
}: {
  now: number
  previous: { value: number; observedAt: string } | null
  tone?: 'cost' | 'neutral'
}) {
  if (!previous || previous.value === 0) return null

  const pct = ((now - previous.value) / previous.value) * 100
  if (Math.abs(pct) < 0.05) return null

  const up = pct > 0
  const dir = tone === 'neutral' ? 'flat' : up ? 'up' : 'down'

  return (
    <span className="liz-trend" data-dir={dir}>
      <Icon name={up ? 'arrow_upward' : 'arrow_downward'} size={13} aria-hidden />
      <span className="num">{Math.abs(pct).toFixed(1)}%</span>
    </span>
  )
}
