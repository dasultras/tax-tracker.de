CREATE TABLE `kalender_ausnahmen` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`ausnahme` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "kalender_ausnahmen_json" CHECK(json_valid(ausnahme))
);
--> statement-breakpoint
CREATE INDEX `kalender_ausnahmen_user_id_idx` ON `kalender_ausnahmen` (`user_id`);--> statement-breakpoint
CREATE TABLE `kalender_regeln` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`regel` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "kalender_regeln_json" CHECK(json_valid(regel))
);
--> statement-breakpoint
CREATE INDEX `kalender_regeln_user_id_idx` ON `kalender_regeln` (`user_id`);