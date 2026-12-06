CREATE TABLE `eric_notice_acknowledgements` (
	`user_id` text PRIMARY KEY NOT NULL,
	`version` text NOT NULL,
	`acknowledged_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
