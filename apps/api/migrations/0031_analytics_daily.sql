CREATE TABLE `analytics_daily` (
	`branch_id` text NOT NULL,
	`day` text NOT NULL,
	`metric` text NOT NULL,
	`key` text DEFAULT '' NOT NULL,
	`count` integer NOT NULL,
	PRIMARY KEY(`branch_id`, `day`, `metric`, `key`),
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "analytics_daily_count" CHECK("analytics_daily"."count" >= 0)
);
