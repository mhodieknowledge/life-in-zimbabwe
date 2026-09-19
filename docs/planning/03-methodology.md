# Cost-of-Living, Affordability and Data-Quality Methodology

This document is the authority for every number the platform computes. The calculation engine implements exactly what is written here, and the methodology page in the app renders from it.

---

# Part A — Data quality

## A1. Confidence scoring

Every observation carries a confidence in [0,1], computed deterministically:

```
confidence = base(source.kind)
           x freshness_factor(age, category.volatility)
           x method_factor(method)
           x corroboration_factor(n_independent_agreeing)
           x validation_penalty(quality_flags)
```

**Base by source kind**

| kind | base | rationale |
|---|---|---|
| `official` | 0.95 | gazetted / national statistics office |
| `retailer` | 0.85 | the seller's own published price |
| `aggregator` | 0.75 | second-hand, but curated and dated |
| `community` | 0.45 | single unverified report |
| `editorial` | 0.40 | our own labelled estimate |

**Freshness** decays by category volatility, since a fuel price and a passport fee age at very different rates:

| volatility | half-life | examples |
|---|---|---|
| high | 14 days | fresh produce, informal FX |
| medium | 60 days | groceries, fuel, mobile bundles |
| low | 180 days | electricity tariffs, internet packages |
| static | 730 days | government fees, licence costs |

`freshness_factor = 0.5 ^ (age_days / half_life)`, floored at 0.05. A figure never silently rots into apparent certainty.

**Corroboration**: `min(1, 0.6 + 0.2 x n_independent_sources_agreeing)`. Two independent sources within tolerance materially raise confidence; a lone community report does not.

**Validation penalty**: 0.5 per severe flag, 0.85 per warning, multiplicative.

## A2. Validation rules

Applied at ingest, before anything is written:

1. **Range sanity** — value within [0.01, 1e9]; `value_min <= value_max`.
2. **Unit plausibility** — normalised price per canonical unit must fall inside a per-category envelope. A loaf of bread at USD 400/kg is rejected.
3. **Label consistency** — detects the actual defect found in the source data: *informal_low (33.00) > informal_high (30.00)*. Flagged `severe`, ingested but quarantined, surfaced in admin. **We do not silently "fix" a source.**
4. **Era coherence** — an observation dated before April 2024 may not carry currency ZWG; after the redenomination it may not carry ZWL.
5. **Outliers** — modified z-score on the median absolute deviation across contemporaneous observations of the same item; `|Mz| > 3.5` flags rather than deletes.
6. **Duplicates** — `dedupe_hash = sha256(item, retailer, location, observed_at_day, normalised_value)`. Exact matches collapse; near-matches (within 2%) are linked as corroboration.
7. **Temporal monotonicity** — a >60% single-period jump in a low-volatility category is flagged for review.

Flagged data is **never deleted**. It is stored with its flags, excluded from aggregates by default, and visible in admin. Deleting inconvenient data is how a dataset becomes a fiction.

## A3. Freshness states (user-visible)

| state | meaning | UI |
|---|---|---|
| `live` | within 1 half-life | normal |
| `ageing` | 1–2 half-lives | muted "as of" stamp |
| `stale` | 2–4 half-lives | amber notice |
| `historical` | beyond 4 | excluded from "current", charts only |

The Techzim fuel `CURRENT` block (observed 18 Mar 2026, collected 18 Sep 2026) is `historical` under this rule at 6 months against a 60-day half-life, and the platform says so rather than presenting it as today's price.

## A4. Aggregation

The representative price for an item is the **median of the most recent observation per distinct (retailer, location)** within the freshness window, never a mean — Zimbabwe's price distributions are right-skewed and a single outlier retailer would drag a mean badly. We publish the median with its interquartile range and the observation count. `n < 3` is labelled "thin data" and carries reduced confidence.

---

# Part B — Currency and rate basis

The defining mechanic of the platform.

## B1. Rate bases

| basis | meaning | typical user |
|---|---|---|
| `official` | RBZ published rate | formal-sector, bank transfers |
| `interbank_max` | maximum businesses may legally charge | formal retail |
| `informal_low` / `informal_high` | street rates | most households |
| `cash` | USD cash premium rate | informal traders, USD cash earners |
| `retailer` | a named retailer's till rate | shoppers at that retailer |

## B2. Conversion rule

```
convert(value, from_ccy, to_ccy, basis, at_date) =
    value x rate(from_ccy -> to_ccy, basis, nearest_on_or_before(at_date))
```

Rules enforced in code:
- Conversion **always** names its basis; there is no default that hides the choice.
- The rate used is the one in force on the observation's `observed_at`, never today's rate applied to an old price.
- If no rate exists for that basis on that date, the conversion **fails loudly** rather than falling back silently.
- Cross-era conversion (ZWL↔ZiG) applies the documented redenomination factor and marks the result `era_crossed`.

## B3. Why this matters numerically

The same ZiG 1,000 monthly expense, converted on 18 Sep 2026:

| basis | rate | USD equivalent |
|---|---|---|
| official | 26.6478 | USD 37.53 |
| interbank max | 27.3140 | USD 36.61 |
| informal | 30.00–33.00 | USD 30.30–33.33 |
| cash | 40.00 | USD 25.00 |

A **33% swing** in the real value of the same salary. Any platform reporting one number is reporting one household's experience and calling it the country's.

---

# Part C — Cost-of-living model

## C1. Household definition

A household profile is:
`{ location, adults, children, housing_type, tenure, income[], vehicle?, electricity_kwh, internet_package?, mobile_plan?, education[], health_cover?, lifestyle_level, rate_basis }`

## C2. Basket construction

Monthly cost is the sum of category lines. Each line is:

```
line_cost = Σ (item_quantity_per_month x representative_unit_price)
```

Quantities come from **consumption profiles**, not invention. Where ZIMSTAT publishes expenditure weights we use them; otherwise quantities are explicit, editable assumptions with a stated basis, shown to the user and overridable. The user always sees the quantity, not just the total.

**Equivalence scaling.** Household cost is not linear in headcount. We use the OECD-modified scale — first adult 1.0, each additional adult 0.5, each child 0.3 — for non-food shared costs (housing, electricity standing load, internet). Food scales closer to linear (adult 1.0, child 0.6) since calories do not share. The scale used is stated on screen.

## C3. Category models

- **Food** — basket of staples priced from `price_observations`, quantities from consumption profile, scaled by household composition.
- **Housing** — rent from community observations + labelled estimates by location and housing type (see research §6); owner-occupier modelled as rates + maintenance, not rent.
- **Electricity** — stepped tariff integration (Part D).
- **Water** — municipal tariff where available, else labelled estimate.
- **Transport** — either vehicle running cost (Part D) or kombi fare x trips/month.
- **Communications** — internet package + mobile bundle, from published tariffs.
- **Education / Health** — per-child / per-person fees where published, else labelled estimate.
- **Household, personal care, clothing** — basket lines, low frequency.

Every line renders with its source, confidence and freshness. Lines resting on estimates are visually distinct from lines resting on observations.

---

# Part D — Deterministic calculations

All formulas below are implemented in `lib/calc/` as pure functions, unit-tested against worked examples, and exposed to the AI as tools. **The LLM never performs arithmetic.**

## D1. Stepped electricity tariff

```
cost(kWh) = Σ_bands min(max(kWh - band.from + 1, 0), band.width) x band.unit_price
total     = cost(kWh) x (1 + levy_pct)
```

Worked example against the verified ZESA tariff (REA levy 6%), for 350 kWh:

| band | units used | rate | cost |
|---|---|---|---|
| 1–50 | 50 | 0.0800 | 4.00 |
| 51–100 | 50 | 0.0900 | 4.50 |
| 101–200 | 100 | 0.1600 | 16.00 |
| 201–300 | 100 | 0.2300 | 23.00 |
| 301–400 | 50 | 0.2500 | 12.50 |
| **subtotal** | **350** | | **60.00** |
| REA levy 6% | | | 3.60 |
| **total** | | | **USD 63.60** |

This is a regression test fixture, not an illustration.

## D2. Vehicle running cost

```
fuel_cost   = (distance_km / consumption_kmpl) x fuel_price_per_litre
running     = fuel_cost + maintenance + insurance + licence + tolls
cost_per_km = running / distance_km
```
Consumption defaults from verified Techzim categories (saver 15, hybrid 23, SUV/diesel 10 km/L), user-overridable. Licence and toll figures come from the ZINARA pages.

## D3. Internet / mobile

Package cost is a lookup, not a computation, plus optional overage:
`total = package_price + max(0, usage_gb - package_gb) x overage_rate`.

## D4. Affordability

Grounded in **official ZIMSTAT poverty lines** rather than an invented threshold:

```
essential_cost     = Σ lines where category.is_essential
discretionary_cost = Σ lines where not is_essential
total_cost         = essential + discretionary
surplus            = net_income - total_cost
expense_pressure   = total_cost / net_income
essential_pressure = essential_cost / net_income
```

**Poverty benchmarking** (ZIMSTAT, Aug 2026, per person per month): FPL ZWG 923.07, TCPL ZWG 1,347.45.

```
household_tcpl = TCPL_per_person x household_size
poverty_ratio  = net_income / household_tcpl
```

| ratio | classification |
|---|---|
| < 0.69 | below Food Poverty Line |
| 0.69–1.0 | below Total Consumption Poverty Line |
| 1.0–1.5 | above poverty line, constrained |
| 1.5–2.5 | moderate headroom |
| > 2.5 | comfortable headroom |

Thresholds are stated on screen, derived from the published lines (0.69 = FPL/TCPL), and the classification always shows the underlying figures. **All poverty-line comparisons state the currency and rate basis used**, because the verdict genuinely changes with basis.

**Expense pressure bands**: <0.5 comfortable, 0.5–0.7 manageable, 0.7–0.9 tight, 0.9–1.0 critical, >1.0 deficit.

## D5. Scenario simulation

A scenario is a diff against a baseline profile. The engine recomputes from primitives — it never scales a previous total — and returns a line-by-line delta so the user sees *which* categories moved and by how much. Supported deltas: rent, fuel price, electricity usage, household size, income, transport mode, vehicle usage, currency basis.

## D6. Trend attribution

For a period, the contribution of category *c* to total change:

```
contribution_c = (cost_c(t1) - cost_c(t0)) / (total(t1) - total(t0))
```

This answers "what is driving the increase" with arithmetic rather than narrative. Where a series crosses the ZWL→ZiG boundary, attribution is computed **within** eras only and the break is rendered explicitly.

---

# Part E — What we will not do

- Not present an estimate as an observation.
- Not convert currency without naming the basis.
- Not plot across a currency era without a visible break.
- Not average away a bimodal price distribution.
- Not let the LLM produce a number.
- Not scrape a source whose `robots.txt` disallows it (residential rental listings — see research §6).
