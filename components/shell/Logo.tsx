/**
 * The Life in Zim mark.
 *
 * Balancing rocks: a Zimbabwean landmark familiar enough to be read at a
 * glance, and the right idea for a site about making a budget balance.
 * Three solid stones, no thin strokes and no interior detail, because the
 * mark is drawn at 26px in the app bar far more often than it is drawn
 * large.
 *
 * It paints in `currentColor` so the header, the drawer and the footer
 * each colour it from their own text, and light and dark need no separate
 * artwork.
 */
export function Logo({ size = 26, title }: { size?: number; title?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      style={{ display: 'block', flexShrink: 0 }}
    >
      {title && <title>{title}</title>}
      {/* Bottom stone — the widest, carrying everything above it. */}
      <ellipse cx="16" cy="24.6" rx="11" ry="5.6" fill="currentColor" />
      {/* Middle stone, offset a touch so the stack looks balanced rather
          than merely centred. */}
      <ellipse cx="15.1" cy="15.4" rx="7.4" ry="4.5" fill="currentColor" opacity="0.78" />
      {/* Top stone — the small one that makes it a balancing act. */}
      <circle cx="17.2" cy="6.6" r="4.1" fill="currentColor" opacity="0.56" />
    </svg>
  )
}
