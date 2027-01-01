CREATE TABLE orchestration.proactive_rule_run (
  id text NOT NULL,
  org_id text NOT NULL,
  team_id text NOT NULL,
  rule_id text,
  rule_name text,
  observation_id text,
  work_id text,
  source_system text NOT NULL,
  external_event_id text NOT NULL,
  repo text NOT NULL,
  title text NOT NULL,
  effective_mode text NOT NULL,
  decision text NOT NULL,
  degraded_reason text,
  steps jsonb NOT NULL,
  duration_ms integer NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by text NOT NULL DEFAULT 'system:proactive',
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  CONSTRAINT pk_proactive_rule_run PRIMARY KEY (id),
  CONSTRAINT ck_proactive_rule_run_id CHECK (id ~ '^prr_[0-9A-HJKMNP-TV-Z]{26}$')
);
--> statement-breakpoint
CREATE INDEX ix_proactive_run_team ON orchestration.proactive_rule_run (org_id,team_id,created_at DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX ix_proactive_run_rule ON orchestration.proactive_rule_run (org_id,rule_id,created_at DESC NULLS LAST);
--> statement-breakpoint
ALTER TABLE orchestration.proactive_rule_run ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE orchestration.proactive_rule_run FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY proactive_rule_run_org_isolation ON orchestration.proactive_rule_run
 USING (org_id = current_setting('fasrun.org_id',true))
 WITH CHECK (org_id = current_setting('fasrun.org_id',true));
--> statement-breakpoint
COMMENT ON TABLE orchestration.proactive_rule_run IS '主动工作规则触发回放';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.id IS '回放标识';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.team_id IS '所属团队';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.rule_id IS '关联规则标识';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.rule_name IS '规则名称快照';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.observation_id IS '观察线索标识';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.work_id IS '自动创建的工作标识';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.source_system IS '来源系统';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.external_event_id IS '外部事件标识';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.repo IS '仓库';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.title IS '脱敏信号标题';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.effective_mode IS '生效接收模式';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.decision IS '最终判定';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.degraded_reason IS '降级原因';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.steps IS '逐节点判定与耗时';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.duration_ms IS '总耗时（毫秒）';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.created_at IS '触发时间';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.created_by IS '写入主体';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_rule_run.version IS '记录版本';
