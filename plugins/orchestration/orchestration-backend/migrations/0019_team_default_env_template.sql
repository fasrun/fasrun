SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE orchestration.team_execution_policy ADD COLUMN default_env_template_id TEXT NULL;
--> statement-breakpoint
ALTER TABLE orchestration.team_execution_policy ADD CONSTRAINT ck_team_execution_policy_env_template
  CHECK (default_env_template_id IS NULL OR default_env_template_id ~ '^env_[0-9A-HJKMNP-TV-Z]{26}$') NOT VALID;
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.default_env_template_id IS '团队默认环境模板，空值继承组织默认模板，仓库可单独覆盖';
