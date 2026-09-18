# Life in Zim — Visual Design Language

Brief §11 makes visual quality a hard requirement and bans the generic AI-website aesthetic. This document defines a deliberate design language and the rules that keep it coherent.

## Design thesis

The product is about **money under uncertainty in a dual-currency economy**. The design language should therefore feel like *considered financial journalism* — the authority of a statistical publication with the legibility of a well-set newspaper — rather than a SaaS dashboard.

Three governing ideas:

1. **The ledger, not the card.** Data belongs in aligned columns, rules and tabular figures. Cards are used only where an object is genuinely discrete and clickable. This is the single strongest defence against the "wall of rounded rectangles" look.
2. **Certainty is visible.** Confidence and freshness are rendered as first-class visual properties — weight, rule style and an explicit stamp — not footnotes.
3. **Zimbabwean, not decorative.** Colour and imagery derive from the actual place; no flag-palette pastiche, no generic African-sunset stock photography.

## Colour

Derived from Zimbabwean granite kopjes, msasa woodland in spring (which flushes red-bronze before green), and the raw green stone the country is named for.

```
--stone-950  #14100C   near-black ink, primary text
--stone-900  #1D1813
--stone-700  #4A4036
--stone-500  #7A6E60   secondary text
--stone-300  #B8AB9A
--stone-150  #E4DCD0
--stone-100  #EFE9DF   page ground (warm, never #FFF)
--stone-50   #F7F3EC

--msasa-700  #8A3417   deep msasa red — primary accent, increases
--msasa-500  #C4521F
--msasa-300  #E8A87C

--verdite-800 #1F4A3D  Zimbabwe verdite green — decreases, affordable
--verdite-600 #2E7A5F
--verdite-300 #8FC4AE

--gold-600   #A8791C   highlight, official statistics
--gold-300   #E0BE73

--ink-blue-700 #1B3A5C  official/statutory layer
```

**Semantic assignment is deliberate and inverted from convention where honesty demands it.** Msasa red marks *cost increase*; verdite green marks *decrease*. But affordability verdicts never use red/green alone — they pair colour with text and an icon, because a colour-blind user must get the same verdict, and because "red = bad" is too blunt for a poverty classification.

**Dark mode** inverts to `--stone-950` ground with warm off-white ink, keeping the same accents at raised luminance. All pairings verified ≥ 4.5:1.

## Typography

Two families, both open-licence, loaded as variable fonts with `font-display: swap`.

- **Display / headings — "Fraunces"**, a soft-serif with optical sizing. Set tight (`-0.02em`) at large sizes. Gives editorial authority that a geometric sans cannot.
- **Text & data — "Inter"**, with `font-variant-numeric: tabular-nums` mandatory on every numeric cell so columns align and digits do not jitter when values animate.

Scale (fluid, `clamp()`): 12 / 14 / 16 / 18 / 21 / 27 / 36 / 48 / 64.
Body 16–18px, line-height 1.6. Measure capped at 68ch for prose.

**Numerals are the brand.** Large figures are set in Fraunces with tabular numerals; currency codes and rate-basis labels are set small, uppercase, letter-spaced `0.08em`, in `--stone-500`. A number without its currency is never rendered.

## Layout

- 12-column fluid grid, 72rem max width for data pages, 44rem for prose.
- Spacing scale: 4/8/12/16/24/32/48/64/96 — strictly adhered to.
- **Hairline rules (1px `--stone-150`) instead of card borders** for tabular data. Section separation by rule and space, not by box.
- Asymmetry is used deliberately: data tables sit full-bleed to the grid while commentary sits in a narrower column beside them, producing an editorial rhythm rather than a uniform stack.

## Component rules

- **No card unless the thing is a discrete navigable object.** Metrics live in a "stat row": a horizontal rule, a label in small caps, a large tabular figure, a delta, and a provenance stamp.
- **Provenance stamp** — a persistent micro-component: source name, "as of" date, confidence dot (filled/half/hollow), linking to the source. Appears wherever a number appears. This is the most-repeated component in the system and must be beautiful at 11px.
- **Rate-basis selector** — a persistent, always-visible control in the header. Changing it re-computes the whole page. It is not buried in settings, because it is the product.
- **Freshness chip** — `live` / `ageing` / `stale` / `historical`, with `stale` and `historical` visually assertive.

## Data visualisation

Bespoke SVG built on `d3-scale` / `d3-shape`. **No charting library**, to avoid the default-library look and to keep full control of the era-break and uncertainty rendering that off-the-shelf charts cannot express.

Rules:
- Direct-label series; legends only when >4 series.
- Y-axis starts at zero for magnitudes; may be truncated for indices, and says so.
- **Currency-era breaks render as an explicit gap with a labelled vertical rule** — never a continuous line across the ZWL→ZiG boundary.
- **Uncertainty is drawn**: ranges as bands, thin data as dashed/hollow marks, estimates as hatched fills. A chart must be able to say "we are not sure".
- Every chart is readable as a table; `<title>`/`<desc>` and an accessible data table are provided for screen readers.
- Mobile: charts reflow to fewer ticks and larger touch targets, never horizontal-scroll by default.

## Motion

Purposeful only (brief §14). Durations 120–320ms, `cubic-bezier(0.2, 0, 0, 1)`.

Permitted: number transitions when a scenario changes (so the user *sees* which lines moved), chart path interpolation on filter change, AI response streaming, scroll-reveal on the homepage narrative (once, subtle), state feedback on contribution submit.
Forbidden: decorative parallax, animated gradients, floating blobs, bouncing anything.
`prefers-reduced-motion: reduce` disables all non-essential motion and all number tweening.

## Imagery

Real Zimbabwean context only — markets, kombis, tills, meters, suburbs, infrastructure. Imagery is used where it carries meaning (a hero establishing place, a category header grounding an abstraction), never to fill space. Where authentic licensed photography is not available, we use **generated geometric/cartographic compositions** (province maps, isoline treatments of price surfaces) rather than generic stock, because an honest abstraction beats a dishonest photograph.

## Anti-pattern checklist (enforced in visual QA, brief §29)

A page fails review if it shows: a uniform grid of equal cards; a purple/blue gradient hero; decorative blobs; centre-aligned body prose; icon-plus-heading-plus-lorem feature triplets; more than one shadow depth; default component-library chrome; any number without currency and provenance.
