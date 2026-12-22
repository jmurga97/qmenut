CREATE TABLE `branch_ordering_settings` (
	`restaurant_id` text NOT NULL,
	`branch_id` text PRIMARY KEY NOT NULL,
	`access_granted` integer DEFAULT false NOT NULL,
	`granted_at` integer,
	`is_enabled` integer DEFAULT false NOT NULL,
	`pay_online` integer DEFAULT false NOT NULL,
	`pay_in_person` integer DEFAULT true NOT NULL,
	`prep_minutes` integer DEFAULT 20 NOT NULL,
	`paused_at` integer,
	`paused_by` text,
	`consecutive_expired` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`branch_id`,`restaurant_id`) REFERENCES `branches`(`id`,`restaurant_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ordering_payment" CHECK("branch_ordering_settings"."pay_online" or "branch_ordering_settings"."pay_in_person"),
	CONSTRAINT "ordering_prep" CHECK("branch_ordering_settings"."prep_minutes" between 5 and 120),
	CONSTRAINT "ordering_pause" CHECK("branch_ordering_settings"."paused_by" in ('staff','auto'))
);
--> statement-breakpoint
CREATE TABLE `order_lines` (
	`order_id` text NOT NULL,
	`position` integer NOT NULL,
	`dish_id` text,
	`name` text NOT NULL,
	`choices_json` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price` integer NOT NULL,
	`line_total` integer NOT NULL,
	PRIMARY KEY(`order_id`, `position`),
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`dish_id`) REFERENCES `dishes`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`restaurant_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`number` integer NOT NULL,
	`local_day` text NOT NULL,
	`fulfillment` text NOT NULL,
	`status` text NOT NULL,
	`payment_option` text NOT NULL,
	`paid_at` integer,
	`contact_name` text NOT NULL,
	`contact_phone` text NOT NULL,
	`contact_email` text NOT NULL,
	`note` text,
	`pickup_at` integer NOT NULL,
	`is_asap` integer DEFAULT false NOT NULL,
	`currency` text NOT NULL,
	`total` integer NOT NULL,
	`ves_rate` text,
	`locale` text NOT NULL,
	`token_hash` text NOT NULL,
	`stripe_account_id` text,
	`stripe_checkout_session_id` text,
	`stripe_payment_intent_id` text,
	`refunded_at` integer,
	`expires_at` integer,
	`accepted_at` integer,
	`ready_at` integer,
	`closed_at` integer,
	`cancelled_by` text,
	`pending_action` text,
	`pending_pickup_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`branch_id`,`restaurant_id`) REFERENCES `branches`(`id`,`restaurant_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "order_status" CHECK("orders"."status" in ('awaiting_payment','received','accepted','ready','collected','not_collected','cancelled','expired','rejected')),
	CONSTRAINT "order_payment" CHECK("orders"."payment_option" in ('online','in_person','reported')),
	CONSTRAINT "order_fulfillment" CHECK("orders"."fulfillment" in ('pickup','delivery')),
	CONSTRAINT "order_cancel" CHECK("orders"."cancelled_by" in ('staff','guest'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_number` ON `orders` (`branch_id`,`local_day`,`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `order_token` ON `orders` (`token_hash`);--> statement-breakpoint
CREATE INDEX `orders_branch` ON `orders` (`branch_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `orders_email` ON `orders` (`restaurant_id`,`contact_email`);--> statement-breakpoint
CREATE INDEX `orders_expiry` ON `orders` (`status`,`expires_at`);--> statement-breakpoint
ALTER TABLE `categories` ADD `closed_for_ordering` integer DEFAULT false NOT NULL;