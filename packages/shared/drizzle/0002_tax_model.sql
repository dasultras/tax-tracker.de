CREATE TABLE `certificates` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`label` text NOT NULL,
	`test` integer NOT NULL,
	`valid_until` text NOT NULL,
	`pfx_enc` blob NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `documents` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`s3_key` text NOT NULL,
	`sha256` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`filename` text NOT NULL,
	`klasse` text NOT NULL,
	`via` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "documents_klasse_check" CHECK(klasse in ('B', 'C'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `documents_s3_key_unique` ON `documents` (`s3_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `documents_user_id_sha256_unique` ON `documents` (`user_id`,`sha256`);--> statement-breakpoint
CREATE TABLE `entries` (
	`id` text PRIMARY KEY NOT NULL,
	`tax_year_id` text NOT NULL,
	`kind` text NOT NULL,
	`titel` text NOT NULL,
	`datum` text,
	`payload` text NOT NULL,
	`herkunft` text NOT NULL,
	`via` text NOT NULL,
	`document_id` text,
	`idempotency_key` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`tax_year_id`) REFERENCES `tax_years`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "entries_payload_json" CHECK(json_valid(payload)),
	CONSTRAINT "entries_herkunft_check" CHECK(herkunft in ('beleg', 'nutzer', 'geschaetzt'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entries_tax_year_id_idempotency_key_unique` ON `entries` (`tax_year_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `entries_tax_year_id_kind_idx` ON `entries` (`tax_year_id`,`kind`);--> statement-breakpoint
CREATE TABLE `profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`data_enc` blob NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `submissions` (
	`id` text PRIMARY KEY NOT NULL,
	`tax_year_id` text NOT NULL,
	`mode` text NOT NULL,
	`datenart` text NOT NULL,
	`eingaben_sha256` text NOT NULL,
	`ticket` text NOT NULL,
	`eric_code` integer NOT NULL,
	`meldungen` text NOT NULL,
	`telenummer` text,
	`transferticket` text,
	`protokoll_document_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`tax_year_id`) REFERENCES `tax_years`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`protokoll_document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "submissions_meldungen_json" CHECK(json_valid(meldungen)),
	CONSTRAINT "submissions_mode_check" CHECK(mode in ('validiere', 'sende', 'sende_test'))
);
--> statement-breakpoint
CREATE INDEX `submissions_tax_year_id_mode_idx` ON `submissions` (`tax_year_id`,`mode`);--> statement-breakpoint
CREATE TABLE `tax_years` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`jahr` integer NOT NULL,
	`angaben` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "tax_years_angaben_json" CHECK(json_valid(angaben))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tax_years_user_id_jahr_unique` ON `tax_years` (`user_id`,`jahr`);