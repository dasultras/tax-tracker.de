ALTER TABLE `entries` ADD `edaten_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `entries_tax_year_id_edaten_id_unique` ON `entries` (`tax_year_id`,`edaten_id`);