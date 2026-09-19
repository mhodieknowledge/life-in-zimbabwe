# Data Model

Implemented with Drizzle ORM on SQLite (see `07-technical-architecture.md` for the Postgres migration path).

## Design principles

1. **Observations are immutable and append-only.** A price is never updated; a new observation supersedes it. History is therefore free and auditable.
2. **Provenance is a first-class column set**, not a metadata blob.
3. **Currency and rate basis travel with every monetary value.** There is no "price" column without them.
4. **Estimates, official statistics and observations are separate tables**, so they can never be accidentally unioned into one undifferentiated number.

---

## Core reference tables

### `sources`
The catalogue of where data comes from.

| column | type | notes |
|---|---|---|
| `id` | text PK | slug, e.g. `zimpricecheck`, `zimstat`, `techzim`, `community` |
| `name` | text | display name |
| `kind` | text | `official` \| `aggregator` \| `retailer` \| `community` \| `editorial` |
| `homepage_url` | text | attribution link |
| `licence_note` | text | what we verified about permission to use |
| `robots_policy` | text | last observed robots posture |
| `default_confidence` | real | 0–1 baseline before per-observation adjustment |
| `is_active` | integer | collectors skip inactive sources |

`kind` drives UI treatment: `official` renders with the statute/seal styling, `community` with the contributor styling. They can never be confused.

### `currencies` and `currency_eras`
Zimbabwe has changed currency within the data window. ZWL prices from 2020 and ZiG prices from 2026 are **not comparable** and must never be plotted on one continuous axis.

`currency_eras`: `code`, `name`, `valid_from`, `valid_to`, `redenomination_factor`, `note`.
Records the ZWL→ZiG break (April 2024). Any query spanning an era boundary must either convert through a documented factor or render a visible discontinuity. The chart layer enforces this.

### `exchange_rates`
| column | notes |
|---|---|
| `id`, `base` (USD), `quote` (ZWG) | |
| `basis` | **`official` \| `interbank_max` \| `informal_low` \| `informal_high` \| `cash` \| `retailer`** |
| `retailer_id` | set when `basis = retailer` |
| `rate` | real |
| `observed_at`, `source_id`, `fetch_id` | provenance |

The `basis` enum is the mechanism that makes the §3 research finding a product feature. Every monetary conversion in the platform names the basis it used.

### `locations`
`id`, `name`, `kind` (`city` \| `town` \| `province` \| `suburb` \| `market`), `parent_id`, `province`, `lat`, `lon`, `population`.
Seeded with Zimbabwe's 10 provinces and major urban centres.

### `categories`
Hierarchical, extensible (brief §7 requires adding categories without redesign).
`id`, `parent_id`, `name`, `slug`, `domain` (`food` \| `housing` \| `energy` \| `transport` \| `communications` \| `education` \| `health` \| `household` \| `personal` \| `financial` \| `other`), `is_essential`, `coicop_code`.

`is_essential` drives the essential-vs-discretionary split in the affordability model. `coicop_code` aligns our taxonomy to the international classification ZIMSTAT uses, so our categories can be mapped onto official CPI divisions.

### `items`
`id`, `category_id`, `canonical_name`, `slug`, `unit_kind` (`mass` \| `volume` \| `count` \| `duration` \| `energy` \| `distance` \| `service`), `canonical_unit`, `canonical_quantity`, `notes`.

Mbare Musika sells by *Sandak (30kg)*, *Pocket (10kg)*, *Bundle (6.5kg)*, *Head*, *Crate*. These local units are preserved on the observation and normalised to `canonical_unit` via `unit_conversions`, keeping both the raw and normalised value so nothing is lost.

### `retailers`
`id`, `name`, `kind` (`supermarket` \| `market` \| `isp` \| `mno` \| `utility` \| `government` \| `informal`), `location_id`.

---

## Observation layer

### `fetches`
One row per HTTP request made by a collector. This is the audit trail.

`id`, `source_id`, `url`, `http_status`, `requested_at`, `duration_ms`, `content_hash`, `bytes`, `robots_allowed`, `collector_version`, `error`.

`content_hash` lets re-runs detect "nothing changed" cheaply and lets us prove what a source said at a point in time.

### `price_observations`
The central fact table. Append-only.

| column | notes |
|---|---|
| `id` | |
| `item_id`, `category_id` | |
| `retailer_id`, `location_id` | nullable |
| `value_min`, `value_max` | **ranges are native** — Mbare Musika quotes "US$5.00 – US$10.00". Collapsing to a midpoint destroys information |
| `currency` | ZWG \| USD \| ZWL |
| `rate_basis` | which basis applied if converted |
| `raw_unit`, `raw_quantity` | exactly as published |
| `norm_value_min`, `norm_value_max`, `norm_unit` | normalised to canonical unit |
| `observed_at` | when the price was true |
| `collected_at` | when we saw it |
| `source_id`, `fetch_id` | provenance |
| `method` | `api` \| `scrape` \| `pdf` \| `survey` \| `community` \| `manual` |
| `confidence` | 0–1, computed (see `04-data-quality-methodology.md`) |
| `quality_flags` | JSON array of validation findings |
| `superseded_by` | nullable FK — corrections chain rather than overwrite |

Separating `observed_at` from `collected_at` is essential: the Techzim fuel `CURRENT` block was collected on 18 Sep 2026 but observed 18 Mar 2026. Conflating them would make six-month-old data look fresh.

### `tariffs` and `tariff_bands`
Stepped utility pricing is structural, not a single price.

`tariffs`: `id`, `provider_id`, `service` (`electricity` \| `water` \| `internet` \| `mobile`), `name`, `currency`, `valid_from`, `valid_to`, `source_id`, `notes`.
`tariff_bands`: `tariff_id`, `seq`, `from_units`, `to_units`, `unit_price`, `levy_pct`, `levy_name`.

The ZESA six-band domestic tariff with its 6% REA levy is represented exactly, so electricity cost is computed from structure rather than an averaged fiction.

### `official_statistics`
Kept deliberately apart from `price_observations` (brief §9: estimates must never be presented as official facts).

`id`, `series` (`cpi_zwg` \| `cpi_usd` \| `cpi_weighted` \| `ppi_*` \| `poverty_fpl` \| `poverty_tcpl`), `geography_id`, `period` (YYYY-MM), `measure` (`index` \| `mom_pct` \| `yoy_pct` \| `level`), `value`, `currency`, `source_id`, `document_url`, `published_at`, `note`.

Holds the ten-province ZWG and USD inflation tables and the FPL/TCPL poverty lines directly.

### `contributions`
Community submissions, quarantined until moderated.

`id`, `user_id` (nullable — anonymous permitted), `item_id`, `category_id`, `location_id`, `retailer_id`, `value`, `currency`, `unit`, `quantity`, `observed_at`, `note`, `evidence_url`, `status` (`pending` \| `approved` \| `rejected` \| `duplicate` \| `flagged`), `moderator_id`, `moderated_at`, `rejection_reason`, `dedupe_hash`, `client_fingerprint`, `confidence`.

Approved contributions are **projected into `price_observations`** with `source_id = community` and `method = community`, so the rest of the platform reads one table while provenance stays intact.

### `estimates`
Explicitly-labelled modelled values (e.g. reference rent ranges where scraping is not permitted).

`id`, `item_id`, `location_id`, `value_min`, `value_max`, `currency`, `basis_note` (**required** — how it was derived), `confidence`, `valid_from`, `valid_to`, `author`.

`basis_note` being NOT NULL is deliberate: an estimate with no stated basis cannot be created.

---

## Application tables

- `users` — `id`, `email`, `password_hash`, `display_name`, `role` (`user` \| `moderator` \| `admin`), `created_at`. Minimal by design (brief §22: collect nothing we do not need).
- `sessions` — `id`, `user_id`, `expires_at`, `created_at`.
- `scenarios` — saved household profiles: `id`, `user_id`, `name`, `payload` (JSON), `created_at`, `updated_at`.
- `ingestion_runs` — `id`, `collector`, `started_at`, `finished_at`, `status`, `observations_written`, `errors`, `log`.
- `ai_queries` — `id`, `question`, `answer_hash`, `tools_used`, `provider`, `tokens`, `latency_ms`, `grounded`, `created_at`. Questions are retained for evaluation; no user identifiers attached.

---

## Key invariants (enforced in code and tested)

1. No monetary value exists without `currency`.
2. No cross-era time series is returned without an explicit era break marker.
3. `official_statistics` rows are never merged into `price_observations` query results.
4. Every `price_observation` has a non-null `source_id` and `fetch_id` (or `method = community`/`manual`).
5. Every `estimate` has a non-empty `basis_note`.
6. Confidence is never null; absence of evidence scores low, not unknown.
