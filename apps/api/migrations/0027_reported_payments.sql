ALTER TABLE `branch_ordering_settings` ADD `reported_methods` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `payment_method` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `payment_reference` text;