SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE entry.notification ADD COLUMN action_label text, ADD COLUMN warning_key text;
--> statement-breakpoint
COMMENT ON COLUMN entry.notification.action_label IS 'Localized label for the destination action.';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification.warning_key IS 'Internal warning subject and expiry identity for deduplication across scans.';
