SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
CREATE TABLE orchestration.organization_execution_policy (
  id TEXT NOT NULL CONSTRAINT ck_organization_execution_policy_id CHECK (id ~ '^oep_[0-9A-HJKMNP-TV-Z]{26}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by TEXT NOT NULL,
  org_id TEXT CONSTRAINT pk_organization_execution_policy PRIMARY KEY,
  org_max_concurrency INTEGER NOT NULL DEFAULT 16 CONSTRAINT ck_org_execution_org_max_concurrency CHECK (org_max_concurrency BETWEEN 1 AND 500),
  default_team_max_concurrency INTEGER NOT NULL DEFAULT 4 CONSTRAINT ck_org_execution_default_team_max_concurrency CHECK (default_team_max_concurrency BETWEEN 1 AND org_max_concurrency),
  budget_downgrade_threshold_pct INTEGER NOT NULL DEFAULT 95 CONSTRAINT ck_org_execution_budget_downgrade_threshold_pct CHECK (budget_downgrade_threshold_pct BETWEEN 50 AND 100),
  allow_p1_budget_exempt BOOLEAN NOT NULL DEFAULT true,
  default_l1_escalation_minutes INTEGER NOT NULL DEFAULT 30 CONSTRAINT ck_org_execution_default_l1_escalation_minutes CHECK (default_l1_escalation_minutes BETWEEN 5 AND 1440),
  max_l1_escalation_minutes INTEGER NOT NULL DEFAULT 240 CONSTRAINT ck_org_execution_max_l1_escalation_minutes CHECK (max_l1_escalation_minutes BETWEEN default_l1_escalation_minutes AND 1440),
  default_l2_escalation_minutes INTEGER NOT NULL DEFAULT 60 CONSTRAINT ck_org_execution_default_l2_escalation_minutes CHECK (default_l2_escalation_minutes BETWEEN 5 AND 2880 AND default_l2_escalation_minutes > default_l1_escalation_minutes),
  max_l2_escalation_minutes INTEGER NOT NULL DEFAULT 1440 CONSTRAINT ck_org_execution_max_l2_escalation_minutes CHECK (max_l2_escalation_minutes BETWEEN default_l2_escalation_minutes AND 2880 AND max_l2_escalation_minutes > max_l1_escalation_minutes),
  max_pending_decisions_cap INTEGER CONSTRAINT ck_org_execution_max_pending_decisions_cap CHECK (max_pending_decisions_cap IS NULL OR max_pending_decisions_cap >= 1),
  min_node_version TEXT CONSTRAINT ck_org_execution_min_node_version CHECK (min_node_version IS NULL OR min_node_version ~ '^v?[0-9]+[.][0-9]+[.][0-9]+(-[0-9A-Za-z.-]+)?([+][0-9A-Za-z.-]+)?$'),
  recommended_node_version TEXT CONSTRAINT ck_org_execution_recommended_node_version CHECK (recommended_node_version IS NULL OR recommended_node_version ~ '^v?[0-9]+[.][0-9]+[.][0-9]+(-[0-9A-Za-z.-]+)?([+][0-9A-Za-z.-]+)?$'),
  max_node_version TEXT CONSTRAINT ck_org_execution_max_node_version CHECK (max_node_version IS NULL OR max_node_version ~ '^v?[0-9]+[.][0-9]+[.][0-9]+(-[0-9A-Za-z.-]+)?([+][0-9A-Za-z.-]+)?$'),
  trace_retention_days INTEGER NOT NULL DEFAULT 30 CONSTRAINT ck_org_execution_trace_retention_days CHECK (trace_retention_days BETWEEN 7 AND 365),
  version INTEGER NOT NULL DEFAULT 1 CONSTRAINT ck_org_execution_version CHECK (version >= 1),
  updated_by_member_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE orchestration.organization_execution_policy ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE orchestration.organization_execution_policy FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY organization_execution_policy_org_isolation ON orchestration.organization_execution_policy
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE orchestration.organization_execution_policy IS '组织执行策略';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.org_max_concurrency IS '组织并发上限';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.default_team_max_concurrency IS '团队默认并发上限';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.budget_downgrade_threshold_pct IS '月度预算降级百分比';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.allow_p1_budget_exempt IS '允许团队豁免一级优先级降级';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.default_l1_escalation_minutes IS '一级默认宽限分钟';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.max_l1_escalation_minutes IS '一级最大宽限分钟';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.default_l2_escalation_minutes IS '二级默认宽限分钟';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.max_l2_escalation_minutes IS '二级最大宽限分钟';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.max_pending_decisions_cap IS '团队待决定事项上限，空值表示不限';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.min_node_version IS '最低节点版本，空值继承平台';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.recommended_node_version IS '推荐节点版本，空值继承平台';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.max_node_version IS '最高节点版本，空值继承平台';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.trace_retention_days IS '执行遥测保留天数';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.version IS '策略版本';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.updated_by_member_id IS '更新成员';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.updated_at IS '最近更新时间';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.id IS '策略记录标识';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.organization_execution_policy.created_by IS '创建人';
