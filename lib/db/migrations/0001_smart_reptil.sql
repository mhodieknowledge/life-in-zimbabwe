CREATE TABLE `housing_ranges` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`city_id` text NOT NULL,
	`suburb_id` text,
	`property_type` text NOT NULL,
	`bedrooms` integer NOT NULL,
	`bathrooms` integer,
	`furnished` integer,
	`monthly_min` real NOT NULL,
	`monthly_max` real NOT NULL,
	`currency` text NOT NULL,
	`source_kind` text NOT NULL,
	`source_id` text,
	`observations` integer DEFAULT 0 NOT NULL,
	`basis_note` text NOT NULL,
	`verified` integer DEFAULT false NOT NULL,
	`observed_at` text NOT NULL,
	`valid_to` text
);
--> statement-breakpoint
CREATE INDEX `idx_housing_city` ON `housing_ranges` (`city_id`,`bedrooms`);--> statement-breakpoint
CREATE INDEX `idx_housing_suburb` ON `housing_ranges` (`suburb_id`);