SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE orchestration.team_execution_policy ADD COLUMN autopilot jsonb NOT NULL DEFAULT '{}'::jsonb CONSTRAINT ck_team_execution_autopilot CHECK (jsonb_typeof(autopilot) = 'object');
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.autopilot IS '自动探索执行策略上限，空对象继承上级策略';
--> statement-breakpoint
ALTER TABLE orchestration.organization_execution_policy ADD COLUMN autopilot jsonb NOT NULL DEFAULT '{}'::jsonb CONSTRAINT ck_organization_execution_autopilot CHECK (jsonb_typeof(autopilot) = 'object');
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.autopilot IS '自动探索执行策略上限，空对象继承上级策略';
