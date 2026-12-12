PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_branch_ordering_settings` (
	`restaurant_id` text NOT NULL,
	`branch_id` text PRIMARY KEY NOT NULL,
	`access_granted` integer DEFAULT false NOT NULL,
	`granted_at` integer,
	`is_enabled` integer DEFAULT false NOT NULL,
	`pay_online` integer DEFAULT false NOT NULL,
	`pay_in_person` integer DEFAULT true NOT NULL,
	`reported_methods` text,
	`prep_minutes` integer DEFAULT 20 NOT NULL,
	`paused_at` integer,
	`paused_by` text,
	`consecutive_expired` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`branch_id`,`restaurant_id`) REFERENCES `branches`(`id`,`restaurant_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ordering_payment" CHECK("__new_branch_ordering_settings"."pay_online" or "__new_branch_ordering_settings"."pay_in_person" or "__new_branch_ordering_settings"."reported_methods" is not null),
	CONSTRAINT "ordering_prep" CHECK("__new_branch_ordering_settings"."prep_minutes" between 5 and 120),
	CONSTRAINT "ordering_pause" CHECK("__new_branch_ordering_settings"."paused_by" in ('staff','auto'))
);
--> statement-breakpoint
INSERT INTO `__new_branch_ordering_settings`("restaurant_id", "branch_id", "access_granted", "granted_at", "is_enabled", "pay_online", "pay_in_person", "reported_methods", "prep_minutes", "paused_at", "paused_by", "consecutive_expired") SELECT "restaurant_id", "branch_id", "access_granted", "granted_at", "is_enabled", "pay_online", "pay_in_person", "reported_methods", "prep_minutes", "paused_at", "paused_by", "consecutive_expired" FROM `branch_ordering_settings`;--> statement-breakpoint
DROP TABLE `branch_ordering_settings`;--> statement-breakpoint
ALTER TABLE `__new_branch_ordering_settings` RENAME TO `branch_ordering_settings`;--> statement-breakpoint
PRAGMA foreign_keys=ON;