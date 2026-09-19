CREATE TABLE `ai_queries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`question` text NOT NULL,
	`answer_hash` text,
	`tools_used` text,
	`provider` text,
	`tokens` integer,
	`latency_ms` integer,
	`grounded` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_id` text,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`domain` text NOT NULL,
	`is_essential` integer DEFAULT false NOT NULL,
	`volatility` text DEFAULT 'medium' NOT NULL,
	`coicop_code` text,
	`description` text,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_cat_slug` ON `categories` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_cat_domain` ON `categories` (`domain`);--> statement-breakpoint
CREATE TABLE `contributions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`item_id` text,
	`item_name_raw` text,
	`category_id` text,
	`location_id` text,
	`retailer_id` text,
	`retailer_name_raw` text,
	`value` real NOT NULL,
	`currency` text NOT NULL,
	`unit` text NOT NULL,
	`quantity` real DEFAULT 1 NOT NULL,
	`observed_at` text NOT NULL,
	`note` text,
	`evidence_url` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`moderator_id` integer,
	`moderated_at` integer,
	`rejection_reason` text,
	`dedupe_hash` text,
	`client_fingerprint` text,
	`confidence` real DEFAULT 0.45 NOT NULL,
	`quality_flags` text,
	`observation_id` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_contrib_status` ON `contributions` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_contrib_dedupe` ON `contributions` (`dedupe_hash`);--> statement-breakpoint
CREATE TABLE `currency_eras` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`redenomination_factor` real,
	`note` text
);
--> statement-breakpoint
CREATE TABLE `estimates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`item_id` text NOT NULL,
	`category_id` text NOT NULL,
	`location_id` text,
	`value_min` real NOT NULL,
	`value_max` real NOT NULL,
	`currency` text NOT NULL,
	`unit` text NOT NULL,
	`basis_note` text NOT NULL,
	`confidence` real NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`author` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_est_item` ON `estimates` (`item_id`,`location_id`);--> statement-breakpoint
CREATE TABLE `exchange_rates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`base` text NOT NULL,
	`quote` text NOT NULL,
	`basis` text NOT NULL,
	`retailer_id` text,
	`rate` real NOT NULL,
	`observed_at` text NOT NULL,
	`collected_at` integer DEFAULT (unixepoch()) NOT NULL,
	`source_id` text NOT NULL,
	`fetch_id` integer,
	`quality_flags` text
);
--> statement-breakpoint
CREATE INDEX `idx_fx_lookup` ON `exchange_rates` (`base`,`quote`,`basis`,`observed_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_fx` ON `exchange_rates` (`base`,`quote`,`basis`,`retailer_id`,`observed_at`,`source_id`);--> statement-breakpoint
CREATE TABLE `fetches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` text NOT NULL,
	`url` text NOT NULL,
	`http_status` integer,
	`requested_at` integer DEFAULT (unixepoch()) NOT NULL,
	`duration_ms` integer,
	`content_hash` text,
	`bytes` integer,
	`robots_allowed` integer DEFAULT true NOT NULL,
	`collector_version` text,
	`error` text
);
--> statement-breakpoint
CREATE INDEX `idx_fetch_source` ON `fetches` (`source_id`,`requested_at`);--> statement-breakpoint
CREATE TABLE `ingestion_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`collector` text NOT NULL,
	`started_at` integer DEFAULT (unixepoch()) NOT NULL,
	`finished_at` integer,
	`status` text DEFAULT 'running' NOT NULL,
	`observations_written` integer DEFAULT 0 NOT NULL,
	`errors` integer DEFAULT 0 NOT NULL,
	`log` text
);
--> statement-breakpoint
CREATE INDEX `idx_run_collector` ON `ingestion_runs` (`collector`,`started_at`);--> statement-breakpoint
CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`category_id` text NOT NULL,
	`canonical_name` text NOT NULL,
	`slug` text NOT NULL,
	`unit_kind` text NOT NULL,
	`canonical_unit` text NOT NULL,
	`canonical_quantity` real DEFAULT 1 NOT NULL,
	`notes` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_item_slug` ON `items` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_item_cat` ON `items` (`category_id`);--> statement-breakpoint
CREATE TABLE `locations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`parent_id` text,
	`province` text,
	`lat` real,
	`lon` real,
	`population` integer,
	`is_major` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_loc_kind` ON `locations` (`kind`);--> statement-breakpoint
CREATE TABLE `official_statistics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`series` text NOT NULL,
	`geography_id` text,
	`period` text NOT NULL,
	`measure` text NOT NULL,
	`value` real NOT NULL,
	`currency` text,
	`source_id` text NOT NULL,
	`document_url` text,
	`published_at` text,
	`collected_at` integer DEFAULT (unixepoch()) NOT NULL,
	`note` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_stat` ON `official_statistics` (`series`,`geography_id`,`period`,`measure`);--> statement-breakpoint
CREATE INDEX `idx_stat_series` ON `official_statistics` (`series`,`period`);--> statement-breakpoint
CREATE TABLE `price_observations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`item_id` text NOT NULL,
	`category_id` text NOT NULL,
	`retailer_id` text,
	`location_id` text,
	`value_min` real NOT NULL,
	`value_max` real NOT NULL,
	`currency` text NOT NULL,
	`rate_basis` text,
	`raw_unit` text NOT NULL,
	`raw_quantity` real DEFAULT 1 NOT NULL,
	`norm_value_min` real,
	`norm_value_max` real,
	`norm_unit` text,
	`observed_at` text NOT NULL,
	`collected_at` integer DEFAULT (unixepoch()) NOT NULL,
	`source_id` text NOT NULL,
	`fetch_id` integer,
	`method` text NOT NULL,
	`confidence` real NOT NULL,
	`quality_flags` text,
	`dedupe_hash` text,
	`superseded_by` integer,
	`note` text
);
--> statement-breakpoint
CREATE INDEX `idx_obs_item` ON `price_observations` (`item_id`,`observed_at`);--> statement-breakpoint
CREATE INDEX `idx_obs_cat` ON `price_observations` (`category_id`,`observed_at`);--> statement-breakpoint
CREATE INDEX `idx_obs_loc` ON `price_observations` (`location_id`);--> statement-breakpoint
CREATE INDEX `idx_obs_dedupe` ON `price_observations` (`dedupe_hash`);--> statement-breakpoint
CREATE TABLE `retailers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`location_id` text
);
--> statement-breakpoint
CREATE TABLE `scenarios` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`name` text NOT NULL,
	`payload` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_scenario_user` ON `scenarios` (`user_id`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_session_user` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `sources` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`homepage_url` text,
	`licence_note` text,
	`robots_policy` text,
	`default_confidence` real DEFAULT 0.5 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tariff_bands` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tariff_id` text NOT NULL,
	`seq` integer NOT NULL,
	`from_units` real NOT NULL,
	`to_units` real,
	`unit_price` real NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_band_tariff` ON `tariff_bands` (`tariff_id`,`seq`);--> statement-breakpoint
CREATE TABLE `tariffs` (
	`id` text PRIMARY KEY NOT NULL,
	`provider_id` text NOT NULL,
	`service` text NOT NULL,
	`name` text NOT NULL,
	`currency` text NOT NULL,
	`levy_pct` real DEFAULT 0 NOT NULL,
	`levy_name` text,
	`valid_from` text NOT NULL,
	`valid_to` text,
	`source_id` text NOT NULL,
	`fetch_id` integer,
	`confidence` real DEFAULT 0.9 NOT NULL,
	`notes` text
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`display_name` text,
	`role` text DEFAULT 'user' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_user_email` ON `users` (`email`);