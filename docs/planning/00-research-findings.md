# Research Findings

**Research conducted:** 18 September 2026
**Method:** direct HTTP probing of every candidate source, REST API discovery, PDF extraction, robots.txt and content-signal review.

This document records what was *actually verified*, not what was assumed. Every claim below was confirmed by a live request. Where a source was unreachable, that is recorded as a negative finding with the fallback chosen.

---

## 1. Source reachability matrix

| Source | Status | Access method | Verified |
|---|---|---|---|
| zimpricecheck.com | **200 OK** | WordPress REST API (`/wp-json`) | Yes |
| pricelyst.com | **200 OK** | HTML (client-rendered) | Yes |
| tools.techzim.co.zw/fuel-prices | **200 OK** | JS constants in HTML | Yes |
| zimstat.co.zw | **200 OK** | WordPress REST API + PDF releases | Yes |
| rbz.co.zw | **BLOCKED** | Radware bot manager interstitial | Yes |
| zera.co.zw | **TIMEOUT** | no response in 12s | Yes |
| zetdc.co.zw | **200 OK** | HTML | Yes |
| propertybook.co.zw | **200 OK but `Disallow: /residential/`** | robots-restricted | Yes |
| property.co.zw | **403** | blocked | Yes |
| classifieds.co.zw | **403** | blocked | Yes |
| open.er-api.com | **200 OK** | free JSON API, no key | Yes |

---

## 2. ZimPriceCheck — the richest single source

Self-described as "Zimbabwe's Consumer Data & Market Intelligence Network". Runs WordPress with custom REST namespaces (`zpc/v1`, `zpc-tools/v1`, `zimprice`).

**Content inventory (verified counts from `X-WP-Total` headers):**

| Endpoint | Count | Nature |
|---|---|---|
| `/wp/v2/zpc_table` | 319 | Structured historical price tables |
| `/wp/v2/price_updates` | 66 | Live, continuously-refreshed price pages |
| `/wp/v2/price_update_categories` | 10 | Taxonomy |
| `/wp/v2/posts` | 2,136 | Editorial articles |

**The `zpc/v1/table/{id}` endpoint returns clean JSON** with a `columns` schema and typed `rows`. Example (table 19378, "Supermarket Grocery Prices 5 December 2020") returns item names against four retailer columns (OK, Pick N Pay, Choppies, FoodWorld). This gives a genuine **item x retailer x date** panel — the basis for real historical trend analysis rather than a single price list.

**Category coverage** maps almost exactly onto the cost-of-living domains required by the brief:
banking-fees (4), electricity-utilities (3), exchange-rates-economy (5), fuel-gas (2),
government-documents (7), groceries-household (13), insurance-healthcare (3),
mobile-airtime-internet (8), money-transfer-mobile-money (10), transport-vehicles (10).

**Freshness is excellent** — several pages were modified on 15 September 2026, three days before this research, and pages self-report "prices last confirmed 10 minutes ago".

**Robots posture:** `robots.txt` contains only the Cloudflare content-signals *explanatory comment block* and **no actual directives** — no `Disallow`, and no `Content-Signal` value set. Per the text's own terms, the operator "neither grants nor restricts permission via content signal". Crawling is therefore not disallowed. We nonetheless treat this as a source to be used politely and with visible attribution (see §7).

### Verified high-value datasets

**ZESA / ZETDC domestic stepped electricity tariff** (page 9870, updated 15 Sep 2026) — a complete six-band tariff with the 6% Rural Electrification Authority levy:

| Band | USD/kWh | incl. 6% REA |
|---|---|---|
| 1–50 units | 0.0800 | 0.0848 |
| 51–100 | 0.0900 | 0.0954 |
| 101–200 | 0.1600 | 0.1696 |
| 201–300 | 0.2300 | 0.2438 |
| 301–400 | 0.2500 | 0.2650 |
| 401+ | 0.2600 | 0.2756 |

This is fully deterministic and directly modelable — a household's electricity cost is an exact function of monthly kWh. Domestic customers are billed in ZiG at the prevailing rate; only exporters and large industrial users are billed in USD.

**Mbare Musika fresh produce** (page 5281, ground survey 14 Sep 2026) — 63 items with explicit units (Sandak 30kg, Pocket 10kg, Bundle 6.5kg, Head, Crate) and **price ranges** in both USD and ZiG. Mbare Musika is the national benchmark market that other greengrocers price off. The unit vocabulary here is local and irregular — it must be modelled explicitly, not normalised away.

Notably, the page documents its own correction history ("corrected the Sugarcane listing, which is sold per cane (roughly 2kg) rather than the 20kg bulk estimate shown in an earlier version"). A source that publishes corrections is a source worth tracking versions of.

---

## 3. The currency finding — this defines the product

The exchange-rate page (5325, live as of 18 Sep 2026) returns **five materially different rates for the same currency pair on the same day**:

| Rate | ZiG per USD |
|---|---|
| Official (RBZ) | 26.6478 |
| Maximum businesses may legally use | 27.3140 |
| Informal sector | 30.00 – 33.00 |
| **Cash rate** | **40.00** |

And retailers publish their own tills rates: OK Supermarket 32.00, Pick N Pay 31.00, Sai Mart 32.00, Liquid Home 26.50.

**The spread between the official rate (26.65) and the cash rate (40.00) is ~50%.**

This is the single most important finding of the research. It means:

> **There is no such thing as "the" cost of living in Zimbabwe. The same basket costs dramatically different amounts depending on which currency you earn in and which rate you are charged at.**

A household earning USD cash and a household earning ZiG salary face *different real prices for identical goods*. No existing Zimbabwean platform models this. It is the core intelligence Life in Zim must deliver, and it is why this product cannot be a price-comparison website — a single price column would be actively misleading.

It is corroborated independently: `open.er-api.com` reported USD→ZWG 26.6691 on 18 Sep 2026, matching the official rate to within 0.02, which confirms public FX APIs track the *official* rate only and are blind to the informal and cash rates that households actually face.

**Data-quality note:** the source lists "lowest informal-sector rate 33.00" and "highest informal-sector rate 30.00" — the labels are inverted relative to the values. Our ingestion layer must flag such inconsistencies rather than absorb them silently. This is a concrete reason the validation layer described in `08-data-quality-methodology.md` exists.

---

## 4. ZIMSTAT — official statistics

WordPress-backed (`/wp-json/wp/v2/`), with releases published as PDF attachments discoverable via the media endpoint. The August 2026 release (`FinalPresentationPricesStatistics_08_2026.pdf`, 16 pages) extracted cleanly.

**Zimbabwe publishes three parallel CPI series** — this is unusual and central to explaining inflation honestly:

| Series | Aug 2026 m/m | Aug 2026 y/y | Jul 2026 y/y |
|---|---|---|---|
| ZWG CPI | 0.1% | 2.9% | 3.2% |
| USD CPI | 0.0% | 3.1% | 3.1% |
| Weighted CPI | 0.0% | 3.2% | 3.2% |

**Provincial inflation is published for all ten provinces** in both ZWG and USD — this is official, authoritative evidence for geographic cost differences, far better than inferring them from scraped prices:

| Province | ZWG m/m | ZWG y/y | USD m/m | USD y/y |
|---|---|---|---|---|
| Bulawayo | 0.1 | 1.2 | -0.1 | 2.6 |
| Manicaland | 0.0 | 1.6 | 0.0 | 3.3 |
| Mash Central | 0.2 | 4.0 | -0.1 | 2.6 |
| Mash East | 0.2 | 4.4 | 0.0 | 3.1 |
| Mash West | 0.3 | 0.6 | 0.3 | 2.9 |
| Mat North | -0.1 | 2.6 | 0.1 | 2.5 |
| Mat South | -0.3 | 5.7 | -0.1 | 3.5 |
| Midlands | -0.1 | 3.6 | 0.0 | 3.5 |
| Masvingo | 0.7 | 3.2 | 0.0 | 3.8 |
| Harare | 0.0 | 3.2 | -0.1 | 3.1 |

Note Mat South: **5.7% ZWG y/y vs 3.5% USD y/y** — the same province, the same month, two very different inflation experiences depending on currency. This reinforces §3.

**Official poverty lines (August 2026), per person per month:**
- Food Poverty Line (FPL): **ZWG 923.07** — the cost of a daily 2,100-calorie minimum energy intake
- Total Consumption Poverty Line (TCPL): **ZWG 1,347.45** — FPL plus non-food consumption for a person deemed extremely poor

These are the authoritative anchor for the affordability model. They let us say "this household is below/above the official poverty line" using government methodology rather than an invented threshold.

Producer Price Indices (ZWG PPI non-agric 231.31, agric 283.12; USD 114.84 / 125.39; weighted 167.75 / 158.31, all July 2026) provide upstream cost-pressure context — useful for explaining *why* consumer prices move.

---

## 5. Techzim fuel — good data, stale

The fuel calculator embeds its data as JavaScript constants (`CURRENT`, `HISTORY`, `CARS`, `CAR_CATS`), extractable by brace-matching the object literals.

- `CURRENT`: dated **18 March 2026** — petrol E5 USD 2.17 / ZiG 55.13, diesel 50ppm USD 2.05 / ZiG 52.19
- `HISTORY`: **27 monthly observations**, Jan 2024 → Mar 2026, petrol and diesel
- `CAR_CATS`: fuel-saver 15 km/L, hybrid 23 km/L, SUV/truck 10 km/L — usable consumption defaults
- Tax structure documented: taxes/levies ~40% of pump price, ~USD 0.86/L on petrol (excise 0.30, strategic reserve levy 0.127, carbon tax)

**The `CURRENT` block is six months out of date as of today.** This is precisely the freshness problem the brief requires us to surface rather than hide. Live fuel prices will be taken from ZimPriceCheck (page 5321, refreshed 23 Aug 2026) with Techzim used for the **historical series**, and every figure carrying a visible "as of" date and staleness state.

---

## 6. Housing — the honest negative finding

Rent is typically the largest single household expense, and it is the hardest to source legitimately.

- **propertybook.co.zw** `robots.txt` contains `Disallow: /residential/` — the residential listings path is explicitly off-limits to crawlers.
- **property.co.zw** returns 403.
- **classifieds.co.zw** returns 403.

**Decision: Life in Zim will not scrape residential rental listings.** Respecting an explicit `Disallow` is not optional, and the 403s indicate the other operators do not want automated access either.

Housing is therefore modelled from three legitimate inputs, each labelled distinctly:
1. **Community contributions** — users reporting what they actually pay. This is the primary source of rent *levels*, and is a major reason the contribution system is a first-class feature rather than an afterthought.
2. **ZIMSTAT housing division CPI** — official, authoritative for rent *change over time* even without levels.
3. **Clearly-marked editorial reference ranges** — labelled `assumption`, never presented as observed prices, and always shown with their basis.

Housing will consequently carry a **lower confidence score** than fuel or electricity, and the UI must show that difference rather than flatten it. This is a feature: a platform that claims equal certainty about a ZERA-gazetted fuel price and a guessed rent figure is lying to its users.

---

## 7. Collection posture

Every collector will:
- fetch and parse `robots.txt` before each run and **honour `Disallow` dynamically**, so if any source later restricts access, collection stops automatically without a code change;
- rate-limit to at most 1 request/second per host with exponential backoff;
- send an honest, identifiable User-Agent with a contact URL;
- cache aggressively and use conditional requests, so re-runs cost the source almost nothing;
- record source URL, HTTP status, fetch timestamp, content hash and parser version for every observation;
- attribute every figure visibly in the UI and link back to the source.

Prefer official/primary sources (ZIMSTAT, gazetted tariffs) over aggregators wherever both exist.

---

## 8. What this research changes about the product

1. **Currency is not a display preference — it is the product.** Every price must carry a currency and a rate basis. "How much does bread cost?" is an incomplete question in Zimbabwe.
2. **Official statistics are richer than expected** and should be a first-class layer, not decoration. Provincial inflation and poverty lines are directly usable.
3. **Confidence must be per-observation and visible.** We hold ZERA-gazetted tariffs and community rent reports in the same system; they must never look alike.
4. **Historical depth is real but uneven** — 27 months of fuel, 319 dated grocery tables from the ZWL era, monthly CPI. Currency-era breaks (ZWL to ZiG, Apr 2024) must be modelled explicitly or every long-run chart will be nonsense.
5. **Community contribution is load-bearing**, because the single largest household expense cannot be legitimately scraped.
