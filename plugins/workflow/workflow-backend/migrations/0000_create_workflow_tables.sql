CREATE TABLE workflow.workflow_definition (
  id text NOT NULL,
  org_id text NOT NULL,
  team_id text NOT NULL,
  name text NOT NULL,
  status text NOT NULL,
  published_version integer NOT NULL,
  draft_graph jsonb NOT NULL,
  published_graph jsonb,
  limits jsonb NOT NULL,
  webhook_mode text,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by text NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  version integer DEFAULT 1 NOT NULL,
  CONSTRAINT pk_workflow_definition PRIMARY KEY (id),
  CONSTRAINT ck_workflow_definition_id CHECK (id ~ '^wfd_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT ck_workflow_definition_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$')
);
--> statement-breakpoint
CREATE INDEX ix_workflow_definition_team_id ON workflow.workflow_definition (org_id,team_id,created_at);
--> statement-breakpoint
ALTER TABLE workflow.workflow_definition ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workflow.workflow_definition FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY workflow_definition_org_isolation ON workflow.workflow_definition
 USING (org_id = current_setting('fasrun.org_id',true))
 WITH CHECK (org_id = current_setting('fasrun.org_id',true));
--> statement-breakpoint
COMMENT ON TABLE workflow.workflow_definition IS '工作流定义';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.id IS '标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.team_id IS '所属团队';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.name IS '名称';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.status IS '发布状态';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.published_version IS '已发布版本';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.draft_graph IS '草稿图';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.published_graph IS '冻结版本快照';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.limits IS '运行上限';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.webhook_mode IS '回调模式';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.created_by IS '创建人';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_definition.version IS '记录版本';
--> statement-breakpoint
CREATE TABLE workflow.workflow_run (
  id text NOT NULL,
  org_id text NOT NULL,
  team_id text NOT NULL,
  definition_id text NOT NULL,
  definition_version integer NOT NULL,
  status text NOT NULL,
  trigger_kind text NOT NULL,
  command_state text NOT NULL,
  duration_ms integer NOT NULL,
  summary jsonb NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by text NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  version integer DEFAULT 1 NOT NULL,
  CONSTRAINT pk_workflow_run PRIMARY KEY (id),
  CONSTRAINT ck_workflow_run_id CHECK (id ~ '^wfr_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT ck_workflow_run_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$')
);
--> statement-breakpoint
CREATE INDEX ix_workflow_run_team_id ON workflow.workflow_run (org_id,team_id,created_at);
--> statement-breakpoint
CREATE INDEX ix_workflow_run_definition_id ON workflow.workflow_run (org_id,definition_id);
--> statement-breakpoint
ALTER TABLE workflow.workflow_run ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workflow.workflow_run FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY workflow_run_org_isolation ON workflow.workflow_run
 USING (org_id = current_setting('fasrun.org_id',true))
 WITH CHECK (org_id = current_setting('fasrun.org_id',true));
--> statement-breakpoint
COMMENT ON TABLE workflow.workflow_run IS '工作流运行';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.id IS '标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.team_id IS '所属团队';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.definition_id IS '定义标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.definition_version IS '执行版本';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.status IS '执行状态';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.trigger_kind IS '触发类型';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.command_state IS '控制状态';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.duration_ms IS '耗时毫秒';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.summary IS '脱敏摘要';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.created_by IS '创建人';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_run.version IS '记录版本';
--> statement-breakpoint
CREATE TABLE workflow.workflow_node_execution (
  id text NOT NULL,
  org_id text NOT NULL,
  run_id text NOT NULL,
  node_id text NOT NULL,
  node_kind text NOT NULL,
  status text NOT NULL,
  inputs_summary text NOT NULL,
  outputs_summary text NOT NULL,
  tainted boolean NOT NULL,
  error_code text,
  error_kind text,
  duration_ms integer NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by text NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  version integer DEFAULT 1 NOT NULL,
  CONSTRAINT pk_workflow_node_execution PRIMARY KEY (id),
  CONSTRAINT ck_workflow_node_execution_id CHECK (id ~ '^wfn_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT ck_workflow_node_execution_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$')
);
--> statement-breakpoint
CREATE INDEX ix_workflow_node_execution_run_id ON workflow.workflow_node_execution (org_id,run_id,created_at);
--> statement-breakpoint
ALTER TABLE workflow.workflow_node_execution ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workflow.workflow_node_execution FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY workflow_node_execution_org_isolation ON workflow.workflow_node_execution
 USING (org_id = current_setting('fasrun.org_id',true))
 WITH CHECK (org_id = current_setting('fasrun.org_id',true));
--> statement-breakpoint
COMMENT ON TABLE workflow.workflow_node_execution IS '工作流节点执行';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.id IS '标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.run_id IS '运行标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.node_id IS '节点标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.node_kind IS '节点类型';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.status IS '执行状态';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.inputs_summary IS '脱敏输入摘要';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.outputs_summary IS '脱敏输出摘要';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.tainted IS '是否携带污点';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.error_code IS '错误码';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.error_kind IS '错误分类';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.duration_ms IS '耗时毫秒';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.created_by IS '创建人';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_node_execution.version IS '记录版本';
--> statement-breakpoint
CREATE TABLE workflow.workflow_wait_checkpoint (
  id text NOT NULL,
  org_id text NOT NULL,
  run_id text NOT NULL,
  node_id text NOT NULL,
  token_digest text NOT NULL,
  wait_kind text NOT NULL,
  status text NOT NULL,
  graph_state jsonb NOT NULL,
  timeout_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  created_by text NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  version integer DEFAULT 1 NOT NULL,
  CONSTRAINT pk_workflow_wait_checkpoint PRIMARY KEY (id),
  CONSTRAINT ck_workflow_wait_checkpoint_id CHECK (id ~ '^wfw_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT ck_workflow_wait_checkpoint_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_workflow_wait_checkpoint_token_digest ON workflow.workflow_wait_checkpoint (org_id,token_digest);
--> statement-breakpoint
CREATE INDEX ix_workflow_wait_checkpoint_run_id ON workflow.workflow_wait_checkpoint (org_id,run_id);
--> statement-breakpoint
ALTER TABLE workflow.workflow_wait_checkpoint ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workflow.workflow_wait_checkpoint FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY workflow_wait_checkpoint_org_isolation ON workflow.workflow_wait_checkpoint
 USING (org_id = current_setting('fasrun.org_id',true))
 WITH CHECK (org_id = current_setting('fasrun.org_id',true));
--> statement-breakpoint
COMMENT ON TABLE workflow.workflow_wait_checkpoint IS '工作流挂起检查点';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.id IS '标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.run_id IS '运行标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.node_id IS '节点标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.token_digest IS '令牌摘要';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.wait_kind IS '等待类型';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.status IS '消费状态';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.graph_state IS '续跑状态';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.timeout_at IS '超时时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.created_by IS '创建人';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.version IS '记录版本';
