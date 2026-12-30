SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE orchestration.proactive_rule ADD COLUMN condition_group jsonb;
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule.condition_group IS '声明式匹配条件，空值兼容旧标签和字段规则';
--> statement-breakpoint
ALTER TABLE orchestration.proactive_rule ADD COLUMN auto_min_confidence text NOT NULL DEFAULT 'high';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule.auto_min_confidence IS '自动建单最低置信度';
--> statement-breakpoint
ALTER TABLE orchestration.proactive_rule ADD COLUMN cooldown_minutes integer NOT NULL DEFAULT 1440;
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule.cooldown_minutes IS '同一事件指纹的冷却分钟数，零表示关闭';
--> statement-breakpoint
ALTER TABLE orchestration.proactive_rule ADD COLUMN daily_limit integer NOT NULL DEFAULT 20;
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule.daily_limit IS '滚动二十四小时自动建单上限';
--> statement-breakpoint
ALTER TABLE orchestration.proactive_observation ADD COLUMN fingerprint text;
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_observation.fingerprint IS '同一来源事件的稳定去重指纹';
--> statement-breakpoint
ALTER TABLE orchestration.proactive_observation ADD COLUMN degraded_reason text;
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_observation.degraded_reason IS '自动受理降级原因';
--> statement-breakpoint
ALTER TABLE orchestration.proactive_rule ADD CONSTRAINT ck_proactive_rule_confidence CHECK (auto_min_confidence IN ('high', 'medium')) NOT VALID;
--> statement-breakpoint
ALTER TABLE orchestration.proactive_rule ADD CONSTRAINT ck_proactive_rule_cooldown CHECK (cooldown_minutes BETWEEN 0 AND 43200) NOT VALID;
--> statement-breakpoint
ALTER TABLE orchestration.proactive_rule ADD CONSTRAINT ck_proactive_rule_limit CHECK (daily_limit BETWEEN 1 AND 500) NOT VALID;
--> statement-breakpoint
-- Plugin migrations run in one transaction, which precludes CONCURRENTLY. Bound lock acquisition above.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_proactive_observation_fingerprint ON orchestration.proactive_observation (org_id,rule_id,fingerprint,created_at);
--> statement-breakpoint
-- Plugin migrations run in one transaction, which precludes CONCURRENTLY. Bound lock acquisition above.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_proactive_observation_daily ON orchestration.proactive_observation (org_id,rule_id,decided_at);
