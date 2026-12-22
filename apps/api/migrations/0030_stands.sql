CREATE TABLE `stands` (
	`code` integer PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`url` text NOT NULL,
	`opens` integer DEFAULT 0 NOT NULL,
	`last_opened_at` integer,
	`assigned_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
