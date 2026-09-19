/**
 * The Life in Zim mark.
 *
 * Balancing rocks — a Zimbabwean landmark, and the right idea for a site
 * about making a budget balance.
 *
 * Two earlier attempts stacked soft ellipses and both read, unmistakably,
 * as a head on a pair of shoulders. A generic avatar is worse than no
 * mark at all. The reading comes from the round shapes, so the stones are
 * angular slabs with flat facets, each tilted against the one below it.
 * Rocks are faceted; people are not.
 *
 * Solid shapes and no thin strokes, because this is drawn at 26px far
 * more often than large; `currentColor` so the header, drawer and footer
 * each colour it from their own text and neither theme needs its own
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
      {/* Base slab: wide and flat, the ground of the stack. */}
      <path d="M3.4 29H28.6L25.4 22.2H6.6L3.4 29Z" fill="currentColor" />
      {/* Middle slab: narrower, tilted left, meeting the base off-centre. */}
      <path d="M8.2 21.4L23.4 20.6L20.4 13.2L11.4 13.9L8.2 21.4Z" fill="currentColor" opacity="0.74" />
      {/* Cap: the smallest, thrown out to the left and tilted hard — the
          piece that makes it look balanced rather than built. */}
      <path d="M9.6 12.4L21.2 11.2L19.2 5.4L12.2 6.2L9.6 12.4Z" fill="currentColor" opacity="0.5" />
    </svg>
  )
}
