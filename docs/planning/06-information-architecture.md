# Information Architecture & UX Specification

Derived from the brief's Discover / Understand / Build / Compare / Simulate / Trends / Contribute / Return journeys. Every page below has a single clear purpose; anything that failed that test was cut.

## Global furniture

- **Header**: wordmark, primary nav, **rate-basis selector**, currency toggle, search, AI entry point.
  The rate-basis selector is global and persistent because it changes every number on every page. Persisted per user (cookie), default `official` with an explicit first-visit explanation.
- **Footer**: methodology, data sources with freshness summary, accessibility statement, contribution entry.
- **Provenance stamp** appears beside every figure, site-wide.

## Pages

### `/` — Home (Discover)
Answers in one screen: what this is, what life costs now, what changed, where to go.
- Hero: the currency thesis stated plainly with today's live spread (official vs cash), because it is the most important thing a newcomer must understand.
- "What life costs now" — three household archetypes (single adult, family of four, student) with monthly totals, each expandable to the line items.
- Current inflation strip: ZWG / USD / weighted y/y side by side — deliberately three numbers, not one.
- Movers: categories with the largest recent change.
- Entry points to Build, Compare, Simulate, Ask.
- No account required, no modal, no cookie wall.

### `/cost-of-living` — Understand
The national picture. Category breakdown, what a typical household spends, how that differs by province using official provincial inflation, and the essential/discretionary split.

### `/cost-of-living/[category]` — Expense detail
Per-domain deep dive (food, housing, electricity, transport, communications, education, health…). Current representative prices with ranges and n, trend, drivers, sources, and the relevant calculator inline.

### `/cities` and `/cities/[slug]` — Place
City/province profile: what a household costs here, how it compares nationally, official provincial inflation in both currencies, and which figures are thin. Map of Zimbabwe as an interactive locator.

### `/build` — Build
The household profile builder. Progressive, mobile-first, no account needed, shareable by URL state.
Steps: location → household composition → housing → income & currency → transport → utilities → communications → education/health → lifestyle.
Output: monthly cost with every line traceable, an affordability verdict against ZIMSTAT poverty lines, and a one-click jump to Simulate. **Result explains where each number came from** (brief §6).

### `/compare` — Compare
Two or more of: cities, household situations, income levels, scenarios, time periods. Renders as an aligned ledger of differences, not two dashboards side by side.

### `/simulate` — Simulate
Baseline plus deltas (rent, fuel, electricity, household size, income, transport mode, rate basis). Shows line-by-line movement and the new affordability verdict. Scenarios are URL-encoded and savable when signed in.

### `/trends` — Trends
Time series with explicit currency-era breaks, category contribution attribution ("what is driving this"), and plain-language explanation of each official series.

### `/data` — Data & Statistics
The official statistics layer: CPI (three series), provincial inflation, poverty lines, PPI — each explained in plain language, with the distinction between official statistic, platform observation and estimate made explicit.

### `/data/sources` — Source catalogue
Every source, what we take from it, how, when last collected, coverage, confidence and freshness. Public, because trust is earned by showing this.

### `/calculators` — Calculators
Electricity (stepped tariff), fuel/vehicle running cost, mobile money fees, internet package comparison, currency conversion by basis. Each is the same engine the AI calls.

### `/ask` — AI assistant
Grounded assistant with visible tool calls, citations, assumptions and confidence. Suggested questions seeded from real data gaps and strengths.

### `/contribute` — Contribute
Low-friction submission: item, price, quantity/unit, retailer, location, date, optional photo. Anonymous allowed. Immediate feedback on how the submission will be validated and when it will appear.

### `/methodology` — Methodology
Renders `03-methodology.md` in plain language: how we score confidence, how we handle currency bases, how affordability is classified, what we refuse to do.

### `/about`
What this is, who it is for, the data ethics position (including why we do not scrape rental listings).

### `/admin/*`
Authenticated. Sources, ingestion runs, data quality queue, moderation, taxonomy, AI config, system health.

## Mobile-first specifics (brief §15)

- Bottom-anchored primary actions in Build/Simulate; thumb-reachable.
- Tables become labelled stacked rows below 640px, never horizontal scroll for primary data.
- Charts reduce tick density and enlarge touch targets; tap-to-inspect rather than hover.
- Rate-basis selector collapses to a compact pill but stays visible.
- Progressive enhancement: core content server-rendered and readable without JS; charts degrade to accessible tables.
- Budget: ≤ 100KB critical JS, system-adjacent font loading, no blocking third-party scripts — Zimbabwean mobile data is expensive and networks are uneven.

## Accessibility (brief §24)

Semantic HTML first; ARIA only where semantics are insufficient. Full keyboard operation including the chart inspector. Visible focus rings meeting 3:1. All colour pairings ≥ 4.5:1. Charts carry text alternatives and accessible data tables. Forms have real labels, inline errors tied by `aria-describedby`, and never rely on placeholder text. `prefers-reduced-motion` fully honoured.

## SEO (brief §23)

Server-rendered semantic pages; meaningful URLs (`/cities/bulawayo`, `/cost-of-living/electricity`); per-page metadata and Open Graph; `Dataset` and `FAQPage` structured data where genuine; XML sitemap; canonical URLs. City and category pages are the indexable long-tail surface and are statically generated with ISR.
