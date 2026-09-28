CREATE TABLE `snapshots` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`computed_at` integer DEFAULT (unixepoch()) NOT NULL
);
