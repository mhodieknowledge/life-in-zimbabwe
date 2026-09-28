# ZiMINDEX — every feature, and how it works

A reference. One entry per feature: what it does, what it takes in, what it
does with it, what comes out. Written so someone can look up a single thing
without reading the rest.

For a reader's-eye account of using the platform, see `WALKTHROUGH.md`.
For the rule that governs all of it: **no figure is ever invented.** Every
number traces to a named source on a known date, and where nothing is held
the feature says so rather than estimating.

---

# 1. Public pages

| Path | Feature |
|---|---|
| `/` | Home |
| `/plan` | My costs — the planner |
| `/build` · `/simulate` | Redirects into `/plan` (see §1.3) |
| `/calculators` | Calculator index |
| `/calculators/electricity` | ZESA bill calculator |
| `/calculators/fuel` | Fuel and trip cost |
| `/products` | Products & prices (the shelf) |
| `/cost-of-living` | Explore prices by category |
| `/cost-of-living/[slug]` | One category (incl. the transport split) |
| `/cities` · `/cities/[slug]` | Cities and provinces |
| `/compare` | Which city is cheaper |
| `/trends` | Price history |
| `/data` | Markets and statistics: official exchange rates, fuel, ZIMSTAT's CPI, poverty lines and provinces |
| `/data/currency` | Exchange rates — ZiG, rand and pula; table or line graph; every basis held |
| `/statistics` | Permanent redirect to `/data` |
| `/baskets/[id]` | One of the five food baskets, by aisle, with a switcher between them |
| `/ask` | Grounded assistant (a full-screen chat, answers rendered as markdown) |
| `/contribute` | Report a price you paid |
| `/about` · `/credits` | What this is · photo credits |
| `/stores` | Permanent redirect to `/products` |

---

## 1.1 Home (`/`)

Eleven sections in a fixed order: hero → intent routing → **your life, your
numbers** → lives like yours → what a month is made of → the month's
shopping → what's changing → where to live → Ask prompts → where the data
comes from → contribute.

**Hero.** Three photographs cross-fading on a pure-CSS 27-second loop (no
timer, no state, no client JavaScript); only the first is preloaded, and
`prefers-reduced-motion` pins it. The primary action is *Tell us about your
life* → `/plan`. A question box sits under it as a secondary way in →
`/ask`.

**Your life. Your numbers.** The section the page exists to reach. It runs
`computeBudget()` — the same engine `/plan` runs — and renders the category
lines, the total as a band, and the engine's own confidence grade. It has
three states, and the distinction is load-bearing:

| Mode | When | Heading |
|---|---|---|
| `example` | nothing known about the reader | "An example · A month in *city*" |
| `yours` | a situation was remembered from `/plan` | "Your situation · Your month in *city*" |
| `whatif` | a remembered situation with a chip changed here | "A what-if · A month in *city*" |

Switching the city or household chip **never** promotes an example into
"your month" — tapping a demonstration says nothing about the reader. The
chips are links, so each state has its own URL and the section works with
scripting off. Switching away from the remembered city drops the remembered
suburb and rent from both the calculation and the link out of it, since
both belong to the city they were given for.

`completeness.missing` is printed under the figure, so a total never
quietly omits water, internet or rent.

**Personalisation** is one cookie, `liz-situation` — city, suburb,
household, lifestyle, rent — written client-side by `/plan`'s result screen
and read server-side here. No store, no context, no provider: the planner
already keeps the plan in the URL, and this only lets the front page recall
where the last visit got to. Parsing is total (`lib/situation.ts`); a
malformed cookie is treated as absent.

**The month's shopping** is `foodBasketCost + essentialsCost` for two adults
and two children, priced from current shop data, printing how many basket
items were actually priced (e.g. "16 of 19"), the most recent observation
date and the source.

**What's changing** filters `priceMovers()` to ≥1% moves that are either in
an essential category or recognised by the product classifier — the second
test alone dropped diesel and petrol, which are not groceries by any
heuristic and are very much a household cost. Movers whose effect on a
monthly shop can be derived are sorted first. Each card carries the current
price, the previous month's, the shop, the place, the date and the source;
where the item is a food-basket staple it also states what the move does to
that household's monthly spend (`basketImpact()`, §2). The section says in
as many words that single products moving is not inflation.

**Where to live** shows every major city we hold a photograph for, ordered
by size of city and never by cost, with the reader's current city first.
Each card carries the **rent band only** — the one line that genuinely
differs between Zimbabwean cities — explicitly labelled as compiled rather
than observed, plus how many prices we hold tied to that place. Food, fares
and the tariff are national figures and would read identically under every
photograph, so they are not repeated per card.

**Still no monthly cost-of-living total per city on the front page.** The
reason has not changed: rent is ~63% of any such total and all 306 rent
rows are compiled bands with zero observations. `/compare` has room to put
a total next to what it rests on; a card on a front page does not.

---

## 1.2 My costs (`/plan`)

One question per screen, state carried in the query string. Steps: `city`,
`area`, `who`, `food`, `power`, `travel`, `travelDetail`, `phone`,
`bundle`, then `result`, with `adjust` for the figures only the reader can
know (rent, home internet, income).

Each step writes its answer to the URL, so any state is linkable and the
back button works. Nothing is assumed for a step the user has not passed
through, and each step clears the answers it is about to ask for, so going
back and changing one does not leave the old value in a hidden field.

**`travelDetail` is asked only when it has something to ask.** A driver is
asked what they drive, because a Vitz and a Hilux are not the same fuel
bill; someone on kombis is asked the fare, because nobody publishes fares
and the reader is the only source there is; someone who walks is redirected
straight past it. The skip happens on arrival rather than when the travel
step renders, because that step cannot know the mode the reader is about to
choose on it.

**The basket step searches the whole catalogue.** The aisles carry the ~300
items `shoppableItems()` returns; anything else is reachable by name through
`searchGroceryItems()`. The search is its own `<form>` rendered outside the
step's (a form cannot nest), carrying every answer so far — including the
items already ticked — in hidden fields, so searching never empties the
basket. A hit with no current price is still offered and labelled *No price
held yet*; `pickedBasketCost()` names what it could not price rather than
dropping it.

**A chosen bundle is bought once per adult**, overridable with
`phoneCount`. It previously replaced the engine's one-per-adult default
with a single phone for the whole household, so answering the question made
a couple's bill go *down*. The result names the bundle it priced.

## 1.3 `/build` and `/simulate` → `/plan`

Both are redirects. There were two flows answering the same question on two
different engines — `/build` composed `computeHouseholdAffordability`, the
planner composes `computeBudget` — which is not a duplicate page but a
correctness problem: they could disagree about the same household.

Everything `/build` did that the planner could not do was ported across
first: catalogue search in the basket, the mode-specific travel question,
and saying how many phones the bundle is for.

`/simulate` answered "change one thing, see which lines move" and was
reachable from exactly one place, `/build`'s result. The planner's result
answers it with `computeLevers`, which produces priced alternatives that
each state the month they would produce.

Deep links are translated rather than dropped: `locationId` → `cityId`,
`mobileNetwork0` → `network`, `mobileBundle0` → `bundleItemId`, and the
builder's tiers (`lean`/`modest`/`comfortable`) into the planner's
(`essential`/`balanced`/`premium`). A builder step maps to the planner
question that asks the same thing. `/simulate`'s deltas have no planner
equivalent — the planner prices a household, it does not apply a change to
one — so they are dropped rather than silently reinterpreted as answers. A
bare `/build` or `/simulate` returns 308; one carrying answers returns 307,
because the translation differs per link.

**Neither engine was deleted.** `lib/calc/household.ts` still backs the
assistant's household tool and the city pages; `lib/calc/scenario.ts` still
backs the assistant's `simulate_change`, which is where arbitrary deltas
are still answerable, in the place a person would naturally ask for them.

---

## 1.5 ZESA bill calculator (`/calculators/electricity`)

**Input.** A grid of 13 appliances in three groups. Tick what you own. Each
ticked appliance gets an **Adjust** button opening a dialog (a bottom sheet
on phones) containing:

- Suggestion cards with clock labels ("Mornings only", "All night", "8pm–6am").
- For continuous appliances (`usageStyle: 'clock'` — fridge, lights, TV,
  router, fan, aircon, geyser): **From** and **To** selects on a 24-hour
  clock.
- For burst appliances (`'spells'` — kettle, stove, microwave, iron, washing
  machine, pump): a **total for the day** instead, because a kettle has no
  meaningful start and end.

**Processing.** `windowHours()` converts From/To to hours, crossing midnight
correctly (20→6 is 10, never −14). `applianceKwh()` computes
`watts ÷ 1000 × hours × duty × days`, where `duty` is the fraction of time
the appliance actually draws power (a fridge compressor ≈ 0.3).
`computeElectricity()` prices the kWh through ZESA's published stepped
tariff and adds the 6% REA levy. `tryConvert()` gives the ZiG equivalent at
the official rate.

**Household scaling.** `peopleFactor()` = √(adults + 0.6 × children), applied
**only to appliances whose hours the user has not stated**. A stated figure
is never scaled. (This was a real defect: a stated 2-hour geyser was billed
as 4 in a four-person home, turning a US$61.74 bill into US$141.06.)

**Output.** Nothing is computed until **Simulate**. Then: the monthly bill in
USD and ZiG, total units, average cost per unit, and the biggest single user.
A further tap shows per-appliance detail with two distinct measures:

- **Share** — that appliance's portion of total units. These sum to 100%.
- **Saving if switched off** — the bill with it minus the bill without it.
  These do **not** sum, because the tariff is stepped and every appliance can
  claim to be the one pushing you into the dearest band.

Works without JavaScript: the tiles and checkboxes submit as a GET form; only
the Adjust dialog needs JS.

## 1.6 Fuel and trip cost (`/calculators/fuel`)

Distance × consumption × current ZERA pump price, by vehicle category.
Exposed to the assistant as `compute_fuel_cost`.

---

## 1.7 Products & prices (`/products`)

**One shelf, not a rack of shops.** `pooledProducts()` takes the most recent
observation per retailer for each product and reports the median, with the
spread shown where retailers disagree. No retailer is named against a price.

Search, aisle filter and pagination are query-string state, so the page works
without JavaScript and any view is linkable. `aisleCounts()` drives the tab
counts.

## 1.8 Explore prices (`/cost-of-living`, `/cost-of-living/[slug]`)

Categories with facets, search and pagination (40 rows/page — government fees
alone runs to several hundred).

**Transport is split into two sides** via `?side=`:

- `no-car` — intercity bus fares (30 routes), ZUPCO fares by distance band.
- `car` — diesel and petrol, ZINARA tolls by vehicle class and road,
  licensing and inspection fees.

`transportSideFor(name)` decides which side an item belongs to. **Tolls are
tested first**, because a toll schedule names the vehicle it applies to — and
matching fare words first put ZINARA's bus toll under public transport, where
"Buses US$8.00" read as the price of a ticket.

## 1.9 Trends (`/trends`)

Monthly median series per item. ZWL-era and ZiG-era values are never plotted
on one continuous axis; `seriesEra()` tags each point and the chart breaks
across the April 2024 redenomination.

## 1.10 Cities, Compare (`/cities`, `/compare`)

`rankCitiesByCost()` runs the full budget engine per city for a fixed
reference household (2 adults, 2 children, `essential` tier) and ranks
cheapest first. Cities where rent cannot be priced are listed as unpriced
rather than silently dropped — ranking on a rentless total would put the
cities we know least about at the top.

## 1.11 Exchange rates (`/data/currency`)

Eight rate bases: `official`, `official_bid`, `official_ask`,
`interbank_max`, `informal_low`, `informal_high`, `cash`, `retailer`.
Retailer till rates are shown per retailer. `rateSpread()` reports the
official-to-cash gap, which is the difference between what a ZiG salary is
worth on paper and what it buys.

## 1.12 Official statistics (`/data`)

ZIMSTAT inflation (three series: ZiG, USD, weighted), provincial price
indices, poverty lines (FPL and TCPL). Stored in `official_statistics`,
never in the price observations table, and never mixed with collected prices.

## 1.13 Contribute (`/contribute`)

A form writing to `contributions`, held separately from scraped observations
and never presented as official. Exists because rent and some staples cannot
be collected automatically.

---

# 2. The calculation engine

`lib/calc/` — every figure on the site and every figure the assistant quotes
comes through here, so the two cannot disagree.

| Module | Responsibility |
|---|---|
| `prices.ts` | `getPrice()`, `getSeries()`, the live-price floor, unit normalisation |
| `basket.ts` | The food basket (`foodBasketCost`) |
| `essentials.ts` | Soap, washing powder, toothpaste |
| `basket-pick.ts` | Cost of a user-chosen item list |
| `household.ts` | Household affordability, `FOOD_BASKET` definition |
| `budget.ts` | The full monthly budget by category, lifestyle presets |
| `electricity.ts` | Stepped-tariff pricing, `adviseElectricity()` |
| `appliances.ts` | Appliance model, clock windows, usage suggestions |
| `vehicle.ts` | Fuel consumption and trip cost |
| `mobile.ts` | Bundle selection by network and usage |
| `housing.ts` | Rent estimation, `resolveCity()`, suburb lists |
| `transport.ts` | Fare and commute modelling |
| `cities.ts` | Per-city ranking |
| `scenario.ts` | "Change one thing" deltas |
| `affordability.ts` | Poverty lines, expense pressure |
| `range.ts` | Ranges and confidence grading |
| `levers.ts` | The biggest available savings for a household |
| `profile.ts` | Household archetypes |
| `basket-impact.ts` | What a price movement costs one household's monthly shop |

**The live-price floor.** Only observations from the current year count
toward a current price. Older readings are kept — they are real records and
drive `/trends` — but never answer "what does this cost today". A category
with nothing current shows *"No current prices"* rather than a five-year-old
figure.

**Pooling.** `genericPrice(key, unit)` answers "what does bread cost" by
pooling every product the classifier maps to `bread` and returning the
median, with the **middle half** as the range. Extremes are returned
separately as `cheapest`/`dearest` — quoting min/max as a range would say
bread costs between US$0.16 and US$30, which is true and useless.

**Fallback order for a basket line.** Specific branded slug → pooled shelf
price **in the same unit** → reported as missing. Same unit only: a
per-packet price multiplied by a quantity in kilograms is not a cheaper
basket, it is a wrong one.

**Lifestyle presets** (`budget.ts`): `essential` (0.8× food, no extra
appliances, 1GB, $15/adult discretionary), `balanced` (1.0×, geyser, 5GB,
$30), `premium` (1.35×, geyser + aircon, 10GB, $60, car).

**What a price movement means** (`basket-impact.ts`). A percentage is a fact
about a product, not about a month. Where the moved item is one of the
`FOOD_BASKET` staples, the basket already says how much of it a household of
a given size gets through, and the mover carries the old and new price in
the same normalised unit — so the monthly effect is arithmetic on figures
already computed elsewhere. It returns `null`, and the card says nothing,
when the item is not in the basket, when the price unit and the basket unit
differ (a per-packet price times a quantity in kilograms is a wrong number,
not a cheap one), or when the effect rounds below a cent.

**What is remembered about the reader** (`lib/situation.ts`, outside
`lib/calc/`). City, suburb, adults, children, lifestyle and rent, in one
pipe-separated cookie. `parseSituation()` is total — every field is
range-checked and anything malformed returns `null` rather than throwing
inside a render or producing a household nobody described.
`budgetProfileFor()` feeds it straight back into `computeBudget()`, so the
front page and the planner cannot disagree.

---

# 3. The assistant (`/ask`, `POST /api/ask`)

## 3.1 The guarantee

The model has no knowledge of Zimbabwean prices and may not recall, estimate
or infer one. It can only call tools, and then **every numeral in its answer
is checked against what those tools returned** (`lib/ai/grounding.ts`). An
ungrounded figure means the answer is rejected and regenerated under a
stricter prompt; failing twice, the deterministic engine answers.

The validator ignores dates written any way a person writes them ("20
September 2026", "Sept 20 2026", ISO), because the prompt *requires* every
figure to be dated and it was rejecting correct answers for obeying that.

## 3.2 Tools

| Tool | Returns |
|---|---|
| `search_items` | Catalogue matches, each flagged whether it has a current price |
| `get_price` | Median/min/max for one item, with sources and confidence |
| `get_shop_price` | Pooled shelf price for an everyday grocery |
| `get_price_history` | Monthly series |
| `get_exchange_rates` | All bases plus the official-to-cash spread |
| `convert_currency` | Conversion on a named basis |
| `get_housing_estimate` | Rent range; resolves a city by name |
| `list_suburbs` | Suburbs held for a city |
| `compute_electricity` | Bill for a given usage |
| `get_tariff` | The tariff structure, band by band |
| `compute_fuel_cost` | Trip or monthly fuel cost |
| `compute_household_cost` | Full household total and affordability |
| `simulate_change` | Effect of one change |
| `get_official_statistics` | Inflation, poverty lines |
| `search_web` | Live web results — **not our data** (see below) |
| `get_data_coverage` | What is held, and the gaps — computed, not asserted |

## 3.3 Web search

`lib/ai/search.ts`. **Brave** where `BRAVE_API_KEY` is set (country `zw`,
freshness `py`); DuckDuckGo HTML as an opportunistic fallback — it is not a
foundation, having answered about a dozen queries from one host before
serving a bot challenge to everything.

Results are returned **outside** the wrapper used for our own measured
figures, each carrying its URL, with an explicit instruction that any figure
must be attributed to the page and date and never folded into a ZiMINDEX
total. Direct scraping of Brave's web UI was tested and returns HTTP 429 on
the first request.

## 3.4 Providers

`availableProviders()` tries in `AI_PROVIDER_ORDER` (default
`grey,anthropic,openai`).

**Grey** needs no key and rotates ~19 models, led by `gemini-3.8-flash`.
It is OpenAI-shaped but has **no tool calling**, so tools are described in
the prompt and the model replies with one JSON object (`{"tool":…}` or
`{"answer":…}`) which `parseProtocol()` converts back into the standard
shape. Everything above the provider is unaware.

Rotation treats **HTTP error, timeout, and `200 OK` with empty content** all
as failure — the last is the most common way these models fail.

**Timing.** A first call carrying the full prompt and tool list takes 5–15
seconds; a grounded answer needs at least two. Budgets: 18s per model
(`GREY_MODEL_TIMEOUT_MS`), 42s per rotation (`GREY_BUDGET_MS`), 4 tool
rounds (`AI_TOOL_ROUNDS`) — all overridable. **The host must allow the
time**: on a deployment capping requests at 10 seconds, every model call is
killed and the deterministic engine answers instead.

End to end this is both slow and *erratic*. The same question, asked three
times in a row against the same build, returned in 14.9s, 45.0s and 26.2s.
Nothing is wrong when that happens; it is what rotating between free models
costs. Section 3.5 is how the interface copes with it.

A provider may report a retry through `ChatOpts.onNotice`. Grey calls it the
first time it drops a model, which surfaces as a step (below) — otherwise a
stalled model holds one caption for twenty-four seconds and the page reads
as hung.

## 3.5 Streaming (`POST /api/ask?stream=1`)

Because the wait is long and unpredictable, the route can narrate it.
`?stream=1` returns newline-delimited JSON instead of one object:

| Event | When |
|---|---|
| `{type:"step",label}` | each piece of work as it begins — "Finding the suburbs", "Looking up rent", "Searching the web" |
| `{type:"chunk",text}` | the answer, sentence by sentence |
| `{type:"done",…}` | provider, grounded, sources, assumptions, tools |
| `{type:"error",error}` | the answer could not be produced |

First event lands in **0.08s**, against fifteen to forty-five seconds of
blank bubble before.

**Model tokens are deliberately not streamed.** The grounding check
(§3.1) runs on the finished text. Streaming tokens as the model writes
would put an invented figure on screen a second before the check could
reject it — trading the platform's one guarantee for the appearance of
speed. The words are held until the check passes, then released in
sentences; what streams live is the *work*, which is what removes the
silence.

Tool names never reach the reader. `labelForTool()` maps each to a plain
phrase, and an unknown tool falls back to "Looking that up".

The non-streaming JSON response is unchanged, so anything calling the API
directly is unaffected.

`Chat.tsx` reads the stream with a buffer carried across reads (a JSON line
can split across two chunks), caps history at the twelve messages the route
accepts, and offers Retry on the bubble rather than losing the question.

## 3.6 Deterministic engine

`lib/ai/deterministic.ts` — not a degraded fallback. Eight intents match by
pattern, call the same tools, and render from templates: `rent`,
`exchange_rate`, `electricity`, `fuel`, `household_cost`, `inflation`,
`item_price`, `coverage`.

Answers **lead with the answer**: "Yes — US$1,500 a month covers this
comfortably", then the figures, then what is missing in plain words. No
percentages of income, no poverty-line multiples, no internal category names.

Runs when no provider is configured, when every provider fails, and whenever
grounding rejects a generated answer twice.

## 3.7 Rate limiting

`lib/ratelimit.ts` — per-IP hourly (`AI_RATE_LIMIT_ANON`, default 40) and a
global daily ceiling (`AI_DAILY_CEILING`, default 2000). Both read through
`envPositiveInt()`, which treats a **blank** variable as absent: a
present-but-empty `AI_DAILY_CEILING` once resolved to `0` and refused every
request with "daily capacity reached" on a counter that had never counted.

---

# 4. Data collection

`scripts/ingest.ts` runs collectors in GitHub Actions, never in the web
process, so a slow government PDF cannot hold up a page render.

| Collector | Source | What |
|---|---|---|
| `exchange-rates` | RBZ (via Cloudflare Worker), aggregators | All rate bases |
| `zesa-tariff` | ZESA | Stepped tariff bands |
| `tm-picknpay` | tmpnponline.co.zw | Full grocery catalogue (~10k rows) |
| `greens` | Greens | Grocery catalogue |
| `spar` | SPAR | Rotating slice of the catalogue |
| `fuel-history` | ZERA | Pump prices |
| `gov-bills` | ZINARA | Toll schedule, both currencies |
| `fares` | ZimPriceCheck | Intercity bus fares, ZUPCO distance bands |
| `zimstat` | ZIMSTAT | Inflation, poverty lines, provincial indices (latest release) |
| `zimstat-history` | ZIMSTAT | Every monthly CPI (ZWG, USD, weighted) and PDL release since May 2024; skips months held |
| `fx-archive` | ZimPriceCheck, via the Internet Archive | Informal, business-max and cash ZiG rates from archived copies of the rates page, filed under the page's own date |
| `zpc-prices` · `zpc-tables` | ZimPriceCheck | Statutory fees, historical tables |

**Schedule.** Rates and tariff every 6 hours; shops daily in their own slot;
statistics, fuel, fees, tolls and fares daily. Two runs never overlap, because
writing an observation checks for a duplicate then inserts, and concurrent
runs would race that gap.

**Budget.** `COLLECTOR_BUDGET_MS` caps a single collector (45 min in CI).
This matters: the 8-minute default was chosen against a local file database,
and in production every row is a network write to Turso — TM Pick n Pay was
abandoned mid-crawl on every production run, quietly keeping what it had.

**Maintenance** (`workflow_dispatch` only, never scheduled):
`prune-junk.ts` removes items that were never items (a product named `-`, a
wrapped heading "and above", a tariff band "201-300") and the aggregator's
unlabelled copy of the ZINARA toll table. `merge-items.ts` folds duplicate
names into one item, preserving their observations.

## 4.1 Ingestion machinery

**`politeFetch()`** — cached fetches with a max-age, a real user agent, and
a `fetches` row recording every retrieval.

**`resolveItem(name, category, unit)`** — canonicalises a name to an item.
Refuses a name with no letters or fewer than two alphanumerics, so scraping
fragments never become catalogue entries. `ITEM_ALIASES` converges names that
mean the same thing (Blend Petrol → Petrol, Diesel 50 → Diesel — Zimbabwe
sells two road fuels; the sources used five names for them).

**`writeObservation()`** — normalises units, computes a dedupe hash, applies
quality flags, and records confidence. Carries `observedUnit`,
`quantityIsCanonical` and the raw name so nothing is lost.

---

# 5. Data model

`lib/db/schema.ts` (SQLite/libSQL via Drizzle; Turso in production).

| Table | Holds |
|---|---|
| `items` | The catalogue: canonical name, slug, category, unit |
| `price_observations` | Every price ever collected, with source and date |
| `categories` · `retailers` · `sources` | Reference data |
| `locations` | Country → city → suburb |
| `fetches` | Every HTTP retrieval, for provenance |
| `exchange_rates` | Every rate on every basis |
| `official_statistics` | ZIMSTAT output, kept apart from prices |
| `tariffs` · `tariff_bands` | Published utility tariffs |
| `housing_ranges` | Rent bands — **all editorial, zero observations** |
| `estimates` · `scenarios` | Derived and saved calculations |
| `contributions` | User-reported prices, held separately |
| `currency_eras` | ZWL / ZiG boundaries |
| `ingestion_runs` | What ran, when, and what it wrote |
| `ai_queries` | Question hash, tools used, provider, latency, grounded |
| `users` · `sessions` | Admin auth |

---

# 6. Admin (`/admin`)

Password-protected. `quality` (flagged observations), `moderation`
(contribution review), `sources` (collector health and last-run status).

---

# 7. Platform behaviour

**Rendering.** Next.js App Router. Most pages are server-rendered per request
against the database; some are cached with a short revalidate. Interface
state lives in the query string, so pages work without JavaScript and any
view is linkable.

**Navigation feedback.** A floating "Loading" spinner appears at the top
during a route change, held back 120ms so an instant page does not flash it.
The same component closes the menu on navigation — the menu is a CSS
checkbox so it works without JavaScript, and a checkbox cannot know the route
changed.

**Icons** are inline SVG on a 24px grid, never an icon font — a font is a
blocking remote dependency that renders the word `shopping_basket` while it
loads.

**Testing.** ~205 unit tests (`vitest`) plus Playwright end-to-end suites at
desktop and mobile viewports, covering every public route for render errors
and horizontal overflow.

---

# 8. Known gaps

Computed from the data, not asserted — a hand-written list was once still
claiming we had no staple prices while the shelf held 104 loaves of bread.

- **Rent** is a compiled reference band. 306 rows, all editorial, zero
  observed listings; property portals block automated collection. It is
  labelled as an estimate everywhere it appears.
- **Kombi, taxi and inDrive fares** are set trip by trip and nobody
  publishes them. Intercity bus fares and ZUPCO distance bands *are*
  published and are held.
- **Coverage skews to Harare**, so city comparison is weaker than it looks.
