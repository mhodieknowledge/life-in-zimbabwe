-- Every run of the rates collector stored its whole history again, because
-- the unique index treated a NULL retailer_id as different from every other.
-- Keep the first copy of each reading, then index with NULL as a value.
DELETE FROM `exchange_rates` WHERE `id` NOT IN (SELECT min(`id`) FROM `exchange_rates` GROUP BY `base`, `quote`, `basis`, coalesce(`retailer_id`, ''), `observed_at`, `source_id`);--> statement-breakpoint
DROP INDEX `uq_fx`;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_fx` ON `exchange_rates` (`base`,`quote`,`basis`,coalesce(`retailer_id`, ''),`observed_at`,`source_id`);
