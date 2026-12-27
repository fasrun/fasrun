-- Extend the existing FORCE RLS table without a table rewrite or validation scan.
ALTER TABLE "entry"."notification"
  ADD COLUMN "team_id" text,
  ADD COLUMN "action_url" text,
  ADD COLUMN "archived_at" timestamptz,
  ADD CONSTRAINT "ck_notification_team_id" CHECK (team_id IS NULL OR team_id ~ '^tem_[0-9A-HJKMNP-TV-Z]{26}$') NOT VALID,
  ADD CONSTRAINT "ck_notification_action_url" CHECK (action_url IS NULL OR (left(action_url, 1) = '/' AND left(action_url, 2) <> '//' AND char_length(action_url) <= 512)) NOT VALID;
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."team_id" IS 'Owning team. Null for personal or organization notifications.';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."action_url" IS 'Relative workbench path to the target of the notification.';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."archived_at" IS 'When the recipient archived this notification, null while active.';
