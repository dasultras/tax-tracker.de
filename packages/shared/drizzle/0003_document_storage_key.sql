ALTER TABLE `documents` RENAME COLUMN "s3_key" TO "storage_key";--> statement-breakpoint
DROP INDEX `documents_s3_key_unique`;--> statement-breakpoint
CREATE UNIQUE INDEX `documents_storage_key_unique` ON `documents` (`storage_key`);