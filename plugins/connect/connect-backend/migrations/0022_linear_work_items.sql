SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
-- squawk-ignore ban-drop-constraint
ALTER TABLE connect.work_item DROP CONSTRAINT ck_work_item_provider;
--> statement-breakpoint
ALTER TABLE connect.work_item ADD CONSTRAINT ck_work_item_provider CHECK (provider in ('github', 'gitlab', 'jira', 'custom')) NOT VALID;
--> statement-breakpoint
ALTER TABLE connect.work_item ADD COLUMN metadata jsonb;
--> statement-breakpoint
COMMENT ON COLUMN connect.work_item.metadata IS '插件工单来源、外部主键与团队范围，不保存凭据';
