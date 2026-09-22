# Life in Zim — refactor checklist

Audited against the running code, not the route names. Each row is
existing behaviour → the actual problem → the change → the acceptance
test. Ticked only when the test passes.

## Findings that drive the work

Three structural gaps account for most of what the platform fails to do.

**1. The budget engine has no vocabulary for how a person actually
lives.** `BudgetProfile` has `housingMonthly`, `propertyType` and
`bedrooms` but no *tenure* — so someone who owns their home, or lives
with family and pays no rent, has no way to say so and is priced as a
tenant. `waterCategory()` returns "not collected" unconditionally with
no input to override it, and there is no field at all for school fees,
healthcare or any other household expense. The result is a budget that
cannot describe most households and calls itself a cost of living.

**2. There is no basket outside the planner.** `/products` renders a
shelf and nothing else: no quantities, no basket, no route into a
budget. Journey C in the brief — find a price, add a quantity, carry the
total into My Budget — does not exist. The pick-and-price code lives
inside one step of `/plan` and is unreachable from anywhere else.

**3. The homepage is eleven sections that repeat each other.** Intent
cards (§2) and scenario cards (§4) route to the same planner steps. A
month's composition (§5) and the month's shopping (§6) answer the same
question twice. Nothing on the page lets a visitor *start* — the budget
shown is a demonstration to switch between, not a form to fill in.

## Stage 2 — shared foundation

| # | Existing | Problem | Change | Files | Test |
|---|---|---|---|---|---|
| ✅ F1 | `housingCategory` assumes rent | Owners and people living with family are priced as tenants | `tenure` on `BudgetProfile`; own → bond/upkeep as user input, family → explicit zero with a stated reason | `lib/calc/budget.ts` | A `family` tenure budget has housing 0, `missing: false`, and says why |
| ✅ F2 | `waterCategory()` always empty | No municipal tariff is collected and no way to enter one | `waterMonthly` input; category becomes `yours` when supplied | `lib/calc/budget.ts` | Supplying water moves it out of `completeness.missing` |
| ✅ F3 | No school/health/other fields | Budget silently excludes the largest real expenses for families | `schoolMonthly`, `healthMonthly`, `otherMonthly` as user-entered categories | `lib/calc/budget.ts` | Each appears as a `yours` line and is named in the total |
| ✅ F4 | Basket logic locked in `/plan` | `/products` cannot build or hand off a basket | Shared basket state in the URL, read by both | `lib/basket.ts` | A basket URL renders the same items on both routes |

## Stage 3 — core experiences

| # | Existing | Problem | Change | Files | Test |
|---|---|---|---|---|---|
| ✅ C1 | 11 homepage sections | Intent and scenario cards duplicate; two shopping sections; no way to begin | Restructure to hero / start / first interaction / prices / changes / evidence | `app/(site)/page.tsx` | Homepage has a working inline budget starter |
| ✅ C2 | 9-step planner | No housing situation; no other expenses | Add `home` and `other` steps | `app/(site)/plan/page.tsx` | Both steps submit and change the total |
| ✅ C3 | `/products` shelf only | No basket, no handoff | Basket with quantities, subtotal, unpriced named, "add to my budget" | `app/(site)/products/page.tsx` | Journey C completes end to end |
| ✅ C4 | `/compare` household only | Housing assumptions not carried | Carry rent and tenure into both sides | `app/(site)/compare/page.tsx` | Entered rent applies to both cities |

## Stage 4 — remaining platform

| # | Change | Test |
|---|---|---|
| ✅ D1 | `/trends` separates product movements, inflation and FX | Each has its own section and its own basis |
| ✅ D2 | Navigation leads with My Budget / Compare / Prices / Ask | Primary nav matches; no dead links |
| ✅ D3 | Calculators hand results to the budget | Electricity and fuel results carry into `/plan` |
| D4 | `/cost-of-living` and `/products` stop duplicating | Explore routes to the right surface per category |

## Done in earlier passes (verified, not re-done)

- Compare Cities rebuilt as explicit A-vs-B with comparability verdicts
- Contribute gap list generated from real coverage
- Health endpoint separates "cannot serve" from "data has gone off"
- Admin distinguishes inactive / failing / silent / stale / flagged
- City pages moved onto the shared engine; rent no longer silently absent
- Currency page names its basis and surfaces source-inconsistency flags

## Verified after the work

- 230 unit tests, 17 files, all passing
- 153 distinct internal links across every public route: none broken
- No horizontal overflow, 21 routes × 4 widths (320 / 390 / 768 / 1280)
- No unlabelled controls, missing alt text, duplicate h1 or nameless
  links on the eight busiest routes; first tab stop is the skip link
- Journeys A, B, C, D and F walked end to end on a 390px viewport

## Deliberately not done

**Reader accounts and saved scenarios.** The brief's saved-scenario
experience needs accounts, and `lib/auth.ts` states that browsing is
never gated — accounts exist for moderation only. That is a new feature
against the stated architecture rather than a refactor, so the
`scenarios` table stays unused. The in-architecture half of it, baseline
against what-if, already exists on the homepage and states its
difference.

**D4, the /cost-of-living and /products overlap.** Narrowed rather than
closed: Prices is now a primary destination and the basket lives there,
while `/cost-of-living` is "Explore by category" in the menu. The two
still describe overlapping ground and a fuller merge needs a decision
about which one owns a category page.
