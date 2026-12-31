SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
CREATE TABLE orchestration.team_execution_policy (
  id TEXT NOT NULL CONSTRAINT ck_team_execution_policy_id CHECK (id ~ '^tep_[0-9A-HJKMNP-TV-Z]{26}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  org_id TEXT NOT NULL,
  team_id TEXT NOT NULL,
  team_max_concurrency INTEGER CONSTRAINT ck_team_execution_policy_concurrency CHECK (team_max_concurrency IS NULL OR team_max_concurrency >= 1),
  default_priority TEXT NOT NULL DEFAULT 'P2' CONSTRAINT ck_team_execution_policy_priority CHECK (default_priority IN ('P1','P2','P3')),
  budget_downgrade_exempt_p1 BOOLEAN NOT NULL DEFAULT true,
  l1_escalation_minutes INTEGER NOT NULL DEFAULT 30 CONSTRAINT ck_team_execution_policy_l1 CHECK (l1_escalation_minutes BETWEEN 5 AND 1440),
  l2_escalation_minutes INTEGER NOT NULL DEFAULT 60 CONSTRAINT ck_team_execution_policy_l2 CHECK (l2_escalation_minutes BETWEEN 5 AND 2880),
  preferred_node_labels JSONB NOT NULL DEFAULT '[]'::jsonb CONSTRAINT ck_team_execution_policy_labels CHECK (jsonb_typeof(preferred_node_labels) = 'array'),
  updated_by_member_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pk_team_execution_policy PRIMARY KEY (org_id, team_id)
);
--> statement-breakpoint
ALTER TABLE orchestration.team_execution_policy ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE orchestration.team_execution_policy FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY team_execution_policy_org_isolation ON orchestration.team_execution_policy
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE orchestration.team_execution_policy IS '组织内团队执行策略';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.team_id IS '团队标识';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.team_max_concurrency IS '团队并发上限，空值继承组织默认值';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.default_priority IS '任务默认优先级';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.budget_downgrade_exempt_p1 IS '高优先级预算降级豁免';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.l1_escalation_minutes IS '一级升级宽限分钟数';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.l2_escalation_minutes IS '二级升级宽限分钟数';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.preferred_node_labels IS '优选执行节点标签';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.updated_by_member_id IS '更新成员';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.updated_at IS '最近更新时间';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.id IS '策略记录标识';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.created_by IS '创建人';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.team_execution_policy.version IS '策略版本';
