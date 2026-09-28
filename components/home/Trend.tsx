/**
 * The change since the previous reading, as a signed percentage: "+0.8%"
 * in green when it went up, "−1.6%" in red when it went down.
 *
 * Only where there is an earlier reading to compare with. An arrow or a
 * percentage is a claim, and a flat grey dash in the same place would
 * look like one; where we hold a single reading, the cell says so with
 * a plain dash rather than a zero.
 */
export function changePct(now: number, previous: { value: number } | null): number | null {
  if (!previous || previous.value === 0) return null
  return ((now - previous.value) / previous.value) * 100
}

export function Change({ now, previous }: { now: number; previous: { value: number; observedAt?: string } | null }) {
  const pct = changePct(now, previous)
  if (pct == null) return <span className="liz-change" data-dir="none" aria-label="No earlier reading">—</span>
  if (Math.abs(pct) < 0.05) return <span className="liz-change num" data-dir="flat">0.0%</span>
  const up = pct > 0
  return (
    <span className="liz-change num" data-dir={up ? 'up' : 'down'}>
      {up ? '+' : '−'}
      {Math.abs(pct).toFixed(1)}%
    </span>
  )
}
