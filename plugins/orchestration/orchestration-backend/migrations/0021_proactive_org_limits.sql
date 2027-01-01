SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE orchestration.proactive_policy ADD COLUMN quiet_hours jsonb, ADD COLUMN max_auto_triggers_per_hour integer;
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_policy.quiet_hours IS '组织自动触发静默时段与时区';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_policy.max_auto_triggers_per_hour IS '组织滚动一小时自动创建工作上限';
