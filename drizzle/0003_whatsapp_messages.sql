CREATE TABLE `whatsapp_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`purpose` text NOT NULL,
	`kind` text NOT NULL,
	`item_id` integer NOT NULL,
	`payment_id` text,
	`client_user_id` integer,
	`to_phone` text,
	`template` text,
	`language` text,
	`params` text,
	`status` text NOT NULL,
	`skip_reason` text,
	`meta_message_id` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text,
	`locked_until` text,
	`last_error` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`sent_at` text,
	`delivered_at` text,
	`read_at` text,
	`failed_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `whatsapp_one_per_item` ON `whatsapp_messages` (`purpose`,`kind`,`item_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `whatsapp_meta_message_unique` ON `whatsapp_messages` (`meta_message_id`);--> statement-breakpoint
CREATE INDEX `whatsapp_status_idx` ON `whatsapp_messages` (`status`,`next_attempt_at`);