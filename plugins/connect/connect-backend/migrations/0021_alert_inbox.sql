SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
-- Replace the check atomically. Existing rows satisfy the wider constraint.
-- squawk-ignore ban-drop-constraint
ALTER TABLE connect.webhook_inbox DROP CONSTRAINT ck_webhook_inbox_provider;
--> statement-breakpoint
ALTER TABLE connect.webhook_inbox ADD CONSTRAINT ck_webhook_inbox_provider CHECK (provider in ('github', 'gitlab', 'jira', 'feishu', 'custom')) NOT VALID;
