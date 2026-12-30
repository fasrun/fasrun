SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE orchestration.proactive_policy ADD COLUMN high_confidence_only boolean NOT NULL DEFAULT false;
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_policy.high_confidence_only IS '团队自动接收仅限高置信度，优先于规则阈值';
