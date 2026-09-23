/**
 * The ZiMINDEX mark.
 *
 * A Z drawn as a line, with one point marked on it.
 *
 * An index is a line that moves, and the thing a reader comes here for
 * is where that line is now — so the mark is the letter traced as a
 * single stroke, and the amber dot sits on its highest corner as the
 * latest reading would sit on a chart. It is also the dot of the "i" in
 * ZiM, which is why it is the one warm colour in a blue mark.
 *
 * Bold strokes and nothing thin, because this is drawn at 26px far more
 * often than large. The tile takes `currentColor`, so the header, drawer
 * and footer each set it from their own palette; the Z stays white on it
 * in either theme, and the ring around the dot is the tile colour again,
 * which is what separates the point from the line at small sizes.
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
      <rect x="1" y="1" width="30" height="30" rx="8.5" fill="currentColor" />
      <path
        d="M8.8 11H20.6L9.6 22H23.2"
        stroke="#fff"
        strokeWidth="3.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="22.4" cy="10" r="4.1" fill="currentColor" />
      <circle cx="22.4" cy="10" r="2.9" style={{ fill: 'var(--accent, #ffb000)' }} />
    </svg>
  )
}

/**
 * The name, set as two weights of one word.
 *
 * "ZiM" in the text colour and "INDEX" in the brand's, so the place and
 * the thing it measures read apart without a space between them.
 */
export function Wordmark({ size = 17 }: { size?: number }) {
  return (
    <span className="liz-wordmark" style={{ fontSize: size }}>
      ZiM<span className="liz-wordmark__index">INDEX</span>
    </span>
  )
}
