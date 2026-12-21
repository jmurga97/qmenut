CREATE TABLE `club_memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`email` text NOT NULL,
	`stripe_subscription_id` text NOT NULL,
	`status` text NOT NULL,
	`cancel_at_period_end` integer DEFAULT false NOT NULL,
	`current_period_start` integer NOT NULL,
	`current_period_end` integer NOT NULL,
	`token_version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plan_id`) REFERENCES `club_plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `club_memberships_stripe_subscription_id_unique` ON `club_memberships` (`stripe_subscription_id`);--> statement-breakpoint
CREATE INDEX `club_memberships_email` ON `club_memberships` (`restaurant_id`,`email`);--> statement-breakpoint
CREATE TABLE `club_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`item_label` text NOT NULL,
	`dish_id` text,
	`quantity` integer NOT NULL,
	`window` text NOT NULL,
	`price_amount` integer NOT NULL,
	`currency` text NOT NULL,
	`stripe_product_id` text,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`dish_id`) REFERENCES `dishes`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "club_plan_quantity" CHECK("club_plans"."quantity" between 1 and 10),
	CONSTRAINT "club_plan_window" CHECK("club_plans"."window" in ('day','month')),
	CONSTRAINT "club_plan_price" CHECK("club_plans"."price_amount" >= 50)
);
--> statement-breakpoint
CREATE INDEX `club_plans_restaurant` ON `club_plans` (`restaurant_id`);--> statement-breakpoint
CREATE TABLE `club_redemptions` (
	`id` text PRIMARY KEY NOT NULL,
	`membership_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`local_day` text NOT NULL,
	`created_at` integer NOT NULL,
	`undone_at` integer,
	`undone_by` text,
	FOREIGN KEY (`membership_id`) REFERENCES `club_memberships`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`restaurant_id`) REFERENCES `restaurants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `club_redemptions_membership` ON `club_redemptions` (`membership_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `club_redemptions_branch` ON `club_redemptions` (`branch_id`,`local_day`);--> statement-breakpoint
ALTER TABLE `restaurants` ADD `club_enabled` integer DEFAULT false NOT NULL;