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

## Stage 5 — the screens, as read

The stages above fixed what the platform *knows*. This one fixes what a
reader *meets*: the homepage had eleven sections restating each other,
the comparison had no address, and the menu was a panel rather than a
menu. Each row is a change of shape, not of data.

| # | Was | Now | Where | Test |
|---|---|---|---|---|
| ✅ A | Four selects open on the homepage, to be filled in before the page would talk to you | One button, "Simulate your life in Zim", opening the same form — a `<details>`, so it works with no JavaScript | `components/home/BudgetStarter.tsx` | The selects are hidden on arrival and visible after one click |
| ✅ B | "What things cost" — a catalogue of categories with counts | "This month's essentials basket": real products at real prices, groceries and bathroom together, with a total | `lib/calc/staples.ts`, `components/home/EssentialsBasket.tsx` | Every line has a price from an observation; the total is their sum |
| ✅ C | Movers as a grid of cards | Vertical rows, picture left, words right | `components/home/PriceChange.tsx` | One row per mover at every width; fuel shows fuel, not a shopping basket |
| ✅ D | Electricity as one line in a list | A mid-page section: the month's bill, appliance by appliance, with hours and the share of the bill each one takes | `components/home/PowerBill.tsx` | Rows sum to the stated kWh; the tariff is stepped and the page says so |
| ✅ E | "Your month in Harare", a full phone screen and a half, with a city switcher | Two columns, one city, and a "Simulate a Life In Zim" button where "see full picture" was | `components/home/MonthlyPicture.tsx` | No city switcher on the front page; total and breakdown read side by side above 860px |
| ✅ F | `/compare`: the form at the top, the answer underneath | `/compare` asks, `/compare/[from]/[to]` answers, with a verdict, a grounded summary and a table | `app/(site)/compare/[from]/[to]/page.tsx` | Old query-string links redirect to the answer; the table has a row per category with its own chip |
| ✅ G | A wide drawer panel | A thin menu, icons aligned vertically in sections | `components/shell/AppShell.tsx` | The menu scrolls its body and pins its foot at 640px tall |

### On the AI in B and F

The brief asked for a model to pick the basket and to explain a
comparison, "maybe brave search so we get accurate real data". The
model does both jobs and supplies no number in either.

For the basket it is handed the ids and names of products we already
hold prices for, and returns ids. It never sees a price, and an id that
was not in the pool is dropped. Where the endpoint is slow or the reply
unusable, a rule picks instead and the note under the basket says which
happened.

For the comparison it is handed the figures this page already computed
and told to explain them, then every numeral it wrote is checked against
the numerals it was given. A draft carrying a number nobody calculated
is discarded rather than shown.

Web search is deliberately not the source of either. A cost-of-living
figure that arrived from a search engine cannot be traced to an
observation with a date and a source, which is the promise the rest of
the platform keeps. It would be untraceable *and* plausible — the
combination this codebase exists to avoid.

## Stage 6 — real data only

An audit of the database settled a question the product had been
avoiding:

- **12,508 of 12,569 price observations have no location at all.** Only
  61 are tied to a place. Every price on this site was collected
  nationally.
- **All 306 housing ranges are `editorial`** — compiled bands, not
  observations. There has never been a single collected or contributed
  rent figure.

So every city page, every city comparison and every rent line was a
national number wearing a local badge, or a number nobody had seen at
all. This stage removes them rather than dressing them up.

| # | Removed | Replaced with | Test |
|---|---|---|---|
| ✅ R1 | `cityId` and `suburbId` from the budget profile, the situation cookie, the levers and both cost engines | Housing is the reader's own figure or it is missing | `tests/engines.test.ts` pins that neither engine invents a rent |
| ✅ R2 | `/cities`, `/cities/[slug]`, `/compare`, `/compare/[from]/[to]`, `/credits` | Permanent redirects, so no link in the wild breaks | An e2e walk of all four redirects |
| ✅ R3 | The planner's `city` and `area` steps | It opens on "what do you pay for your home?" — nine questions, not eleven | A stale `step=city` link opens the first question instead of 500ing |
| ✅ R4 | Eleven homepage sections | Banner, Essentials, Today in Zimbabwe, Your month, Ask | The four blocks render in that order, and no city name or rent appears |
| ✅ R5 | A thirteen-tile grid and a five-column appliance table | A shelf that scrolls sideways; appliance tiles two up | The shelf scrolls and the page does not |
| ✅ R6 | The old hero and footer copy | "The intelligence layer for everyday life in Zimbabwe" | — |
| ✅ R7 | An about page that had become a dashboard | Prose about what this is and what it refuses to do | — |
| ✅ R8 | The source catalogue and the photo credits | ZIMSTAT, named once | — |
| ✅ R9 | Every (i) note explaining a section | Nothing; a section that needs explaining is the wrong section | — |

### The photographs

Removing the credits page had a consequence worth stating. Eleven of the
site's photographs were reused under CC BY or CC BY-SA, which require the
photographer to be named — the credits page was that attribution, not
decoration. A picture whose licence we cannot honour is not a picture we
can publish, so those files are deleted and the banner is a public-domain
image. Product photographs come from a retailer's own catalogue and are
unaffected.

### What the assistant says about rent now

`get_housing_estimate` still exists and still takes every rent question,
because the alternative is a model answering one from memory. It now
returns a refusal: we hold no rent figures, do not give one from any
other source, and the reader can enter what they pay. Verified live —
the assistant declines and offers the planner instead.

## Stage 7 — the front page as a product

The structure was right and the surface was not. Section headings were
11px grey capitals — a label for a form field, not a heading for part of
a product — and everything under them floated on the page background,
so a figure, its caption and the button beside it read as three
unrelated things that happened to be near each other.

| # | Was | Now |
|---|---|---|
| ✅ D1 | No trend indicators | Arrows drawn only from two observations we hold |
| ✅ D2 | Loose text on the page background | White cards on a cool off-white canvas, in a bento |
| ✅ D3 | Small grey capitals | 20–22px semibold card titles; 38–42px headline figures |
| ✅ D4 | A shelf that scrolled sideways | A receipt: every product visible, adding to the total above it |
| ✅ D5 | Thick accent bars under each appliance | A hairline meter in its own column beside the figure |
| ✅ D6 | Two link-cards with figures running off the phone | One Market overview widget, stats stacked as rows on a phone |
| ✅ D9 | One currency on the board | ZiG, ZAR and BWP — all three the rates feed already collected |
| ✅ D10 | Five figures stacked as rows, plus a cash group | Two rows of figures read across; cash lives on /data/currency |
| ✅ D11 | Basket one column, appliances six rows | Basket two across; appliances a rail with hours, units and cost each |
| ✅ D12 | US dollars only | A ZiG switch on each card, converting at the rate that card is actually paid at |
| ✅ D7 | A button on every card | One button, in the banner; cards carry text links |
| ✅ D8 | The search box at the foot of the page | Lifted onto the banner's lower edge, above the board |

### The arrows are the part worth being careful about

A trend indicator is a claim — this moved, this way, by this much — and
it is the easiest kind to fake, because a flat grey dash looks like data
and costs nothing to render. `Trend` takes the previous *observation*
rather than a percentage, so with nothing to compare against it renders
nothing.

That distinction is visible on the page. We hold 265 dated observations
of the official rate and exactly one of the cash rate, so the official
rate carries a direction and the cash rate beside it does not. An e2e
test pins that asymmetry.

### Three currencies, from a feed we were already collecting

The Reserve Bank's own site sits behind bot protection, so the official
rates come from a Cloudflare Worker that republishes them, carrying the
date the bank actually set each figure on. That feed has always carried
the rand and the pula alongside the ZiG — 263 daily observations each —
and the collector has always written all three. Only the ZiG was ever
shown, so two thirds of it sat in the database unread. All three are on
the board now, quoted per US dollar so they can be read against each
other, each with its own trend.

The cash rate is not on this card. It is the same currency at a
different rate rather than a fourth currency, and in a row with ZAR and
BWP it reads as one — so it sits with the other four bases on
/data/currency, which the card links to. The gap between official and
cash is still the reason a wage quoted in ZiG and a wage quoted in
dollars are not the same wage; that argument belongs on the page that
can make it properly.

The figures read across rather than down at every width. Stacked as
label-left/figure-right rows they were five rows of card on a phone for
numbers that fit on two lines. What gives way under pressure is the
trend chip, which drops beneath its figure rather than pushing the one
next to it off the edge — checked at nine widths from 320px up, with
nothing wrapped or clipped.

### Two rates, because there are two tills

A ZESA token is bought at the government's rate. A trolley is paid for
at a supermarket till, and a till runs on the shop's own rate — OK and
Sai Mart at 32, Pick n Pay at 31, against an official 26.65 on the day
this was written. Converting a grocery total at the official rate would
be describing a till that does not exist, about a fifth away from the
one the reader will meet.

So the two cards convert at different rates and each names the one it
used, which is also why the switch is per card rather than one control
over the page. The grocery rate is the mean of the supermarket till
rates we hold for that day, one reading per shop. An internet provider's
till rate is in the same table and is deliberately excluded: averaging
it into a grocery rate would be mixing a broadband bill into the price
of bread.

### A figure that had been wrong

Building the market card surfaced a real bug. `groceryItemsByIds` takes
the median across an item's *whole* history and labels it with the
newest date it saw. For a shelf of bread that is a reasonable middle of
the market; for fuel it meant a reading from March presented as today's
pump price — diesel at US$1.95 while the observations taken on the day
said US$2.08. The card now reads the latest observation, so the price
and the arrow beside it come from the same two numbers.

## Done in earlier passes (verified, not re-done)

- Compare Cities rebuilt as explicit A-vs-B with comparability verdicts
- Contribute gap list generated from real coverage
- Health endpoint separates "cannot serve" from "data has gone off"
- Admin distinguishes inactive / failing / silent / stale / flagged
- City pages moved onto the shared engine; rent no longer silently absent
- Currency page names its basis and surfaces source-inconsistency flags

## Verified after the work

- 225 unit tests, 17 files, all passing
- 182 end-to-end checks, desktop and mobile projects, all passing. The
  two that put a question to the assistant skip themselves when the free
  model endpoint does not answer inside the window, because a provider
  outage is not a product failure and should not read as one
- 216 distinct internal links across every public route: none broken
- No horizontal overflow and no clipped figure, 12 routes × 6 widths
  (320 / 390 / 768 / 1024 / 1280 / 1440), light and dark
- No unlabelled controls, missing alt text or duplicate h1 on any swept
  route; the only inputs without a label are hidden ones. First tab stop
  is the skip link
- Journeys A, B, C, D and F walked end to end on a 390px viewport

Three e2e assertions were widened in the last pass, and it is worth
saying why, because loosening a test usually deserves suspicion. Each
had been pinned to an accident rather than to the behaviour: two waited
90 seconds inside a 45-second budget and so failed on the clock however
well the assistant answered; one matched six phrasings of "we do not
know this" and failed on a seventh; one pinned the string `63.60` and
failed on `63.6`, which is the same number. None of them was failing
because the product was wrong.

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
