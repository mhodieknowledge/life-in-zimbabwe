/**
 * The hero illustration.
 *
 * The home page had no image at all — headline, search box, then straight
 * into metric tiles. This is a drawn landscape rather than a photograph,
 * because a stock photo of somewhere that might not be Zimbabwe is worse
 * than an honest drawing of somewhere that is.
 *
 * Silhouettes against a graded sky: a flat-crowned acacia, three ridges
 * receding into haze, a low skyline, and the balancing rocks that the
 * logo also uses. Depth comes from opacity rather than from detail, so it
 * survives being drawn small and never competes with the headline beside
 * it.
 *
 * Inline SVG so it costs no request and takes its colours from the theme
 * tokens — a flat image would glow in dark mode; this restates itself.
 */
export function HeroArt() {
  return (
    <svg
      className="liz-heroart"
      viewBox="0 0 520 300"
      fill="none"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id="liz-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.22" />
          <stop offset="55%" stopColor="var(--primary)" stopOpacity="0.07" />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.02" />
        </linearGradient>
        <clipPath id="liz-frame">
          <rect x="0" y="0" width="520" height="300" rx="20" />
        </clipPath>
      </defs>

      <g clipPath="url(#liz-frame)">
        <rect x="0" y="0" width="520" height="300" fill="url(#liz-sky)" />

        {/* Low sun, sitting just above the far ridge */}
        <circle cx="372" cy="112" r="34" fill="var(--primary)" opacity="0.26" />
        <circle cx="372" cy="112" r="21" fill="var(--primary)" opacity="0.3" />

        {/* Three ridges. Each one darker and lower than the last, which is
            the whole trick for depth in a flat drawing. */}
        <path d="M0 168 C70 142 118 176 178 158 C242 138 286 172 342 160 C404 146 462 174 520 158 L520 300 L0 300 Z"
              fill="var(--text)" opacity="0.06" />
        <path d="M0 196 C58 176 104 204 164 192 C232 178 282 208 348 196 C412 184 470 206 520 194 L520 300 L0 300 Z"
              fill="var(--text)" opacity="0.09" />

        {/* Skyline sits on the middle ridge — a Zimbabwean city centre is
            low, so these are blocks rather than towers. */}
        <g opacity="0.16" fill="var(--text)">
          <rect x="206" y="166" width="22" height="42" rx="2" />
          <rect x="232" y="150" width="17" height="58" rx="2" />
          <rect x="253" y="172" width="26" height="36" rx="2" />
          <rect x="283" y="158" width="15" height="50" rx="2" />
          <rect x="302" y="178" width="22" height="30" rx="2" />
        </g>

        {/* Nearest ridge, closing the foreground */}
        <path d="M0 228 C72 212 126 238 196 228 C268 218 320 242 390 232 C446 224 484 238 520 230 L520 300 L0 300 Z"
              fill="var(--text)" opacity="0.13" />

        {/* Balancing rocks. Concentric slabs read as a cone, so each
            stone is thrown to one side of the one below and none of the
            widths step down evenly — the zigzag is what makes it look
            balanced rather than built. */}
        <g fill="var(--primary)" opacity="0.72">
          <path d="M70 264 L156 260 L144 238 L80 241 Z" />
          <path d="M104 238 L152 235 L142 212 L112 215 Z" opacity="0.82" />
          <path d="M82 212 L124 209 L118 188 L90 191 Z" opacity="0.64" />
          <path d="M96 188 L120 186 L116 172 L100 174 Z" opacity="0.46" />
        </g>

        {/* Acacia: bare trunk, forked limbs, flat crown. The flat top is
            what makes the tree read as this continent and not another. */}
        <g fill="var(--text)" opacity="0.42">
          <path d="M446 262 L446 196 L442 196 L442 262 Z" />
          <path d="M444 210 L418 190 L414 194 L444 217 Z" />
          <path d="M444 210 L472 188 L476 192 L444 217 Z" />
        </g>
        <g fill="var(--text)" opacity="0.38">
          <ellipse cx="444" cy="182" rx="56" ry="15" />
          <ellipse cx="420" cy="172" rx="30" ry="11" />
          <ellipse cx="468" cy="174" rx="26" ry="10" />
        </g>

        {/* Two birds, small enough to be atmosphere rather than a motif */}
        <g stroke="var(--text)" strokeOpacity="0.3" strokeWidth="1.8" strokeLinecap="round" fill="none">
          <path d="M186 96 q6 -5 12 0" />
          <path d="M198 96 q6 -5 12 0" />
          <path d="M150 116 q5 -4 10 0" />
        </g>
      </g>
    </svg>
  )
}
