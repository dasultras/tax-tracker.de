PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_entries` (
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
	CONSTRAINT "entries_herkunft_check" CHECK(herkunft in ('beleg', 'nutzer', 'geschaetzt', 'edaten'))
);
--> statement-breakpoint
INSERT INTO `__new_entries`("id", "tax_year_id", "kind", "titel", "datum", "payload", "herkunft", "via", "document_id", "idempotency_key", "created_at", "updated_at") SELECT "id", "tax_year_id", "kind", "titel", "datum", "payload", "herkunft", "via", "document_id", "idempotency_key", "created_at", "updated_at" FROM `entries`;--> statement-breakpoint
DROP TABLE `entries`;--> statement-breakpoint
ALTER TABLE `__new_entries` RENAME TO `entries`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `entries_tax_year_id_idempotency_key_unique` ON `entries` (`tax_year_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `entries_tax_year_id_kind_idx` ON `entries` (`tax_year_id`,`kind`);