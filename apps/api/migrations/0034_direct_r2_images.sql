DROP TABLE `image_assignments`;--> statement-breakpoint
DROP TABLE `image_variants`;--> statement-breakpoint
ALTER TABLE `image_uploads` ADD `idempotency_key` text;--> statement-breakpoint
ALTER TABLE `image_uploads` ADD `object_key` text;--> statement-breakpoint
ALTER TABLE `image_uploads` ADD `public_url` text;--> statement-breakpoint
ALTER TABLE `image_uploads` ADD `content_type` text;--> statement-breakpoint
ALTER TABLE `image_uploads` ADD `size_bytes` integer;--> statement-breakpoint
ALTER TABLE `image_uploads` ADD `uploaded_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `ux_image_uploads_restaurant_idempotency` ON `image_uploads` (`restaurant_id`,`idempotency_key`);