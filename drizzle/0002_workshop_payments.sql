DROP INDEX `payments_one_open_per_booking`;--> statement-breakpoint
ALTER TABLE `payments` ADD `kind` text DEFAULT 'booking' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `payments_one_open_per_item` ON `payments` (`kind`,`booking_id`) WHERE status in ('pending','processing','confirmed');