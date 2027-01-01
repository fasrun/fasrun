SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
-- Transactional plugin migration cannot use CONCURRENTLY. Lock acquisition is bounded above.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_workflow_definition_scope ON workflow.workflow_definition (org_id, team_id, id);
--> statement-breakpoint
CREATE TABLE workflow.workflow_trigger (
  id text NOT NULL,
  org_id text NOT NULL,
  team_id text NOT NULL,
  definition_id text NOT NULL,
  kind text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  config_json jsonb NOT NULL,
  webhook_secret_envelope jsonb,
  last_triggered_at timestamptz,
  receipts jsonb NOT NULL DEFAULT '{}',
  created_by text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_workflow_trigger_id CHECK (id ~ '^wft_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT ck_workflow_trigger_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT pk_workflow_trigger PRIMARY KEY (id),
  CONSTRAINT fk_workflow_trigger_definition FOREIGN KEY (org_id,team_id,definition_id) REFERENCES workflow.workflow_definition (org_id,team_id,id),
  CONSTRAINT ck_workflow_trigger_config_json CHECK (jsonb_typeof(config_json) = 'object'),
  CONSTRAINT ck_workflow_trigger_webhook_secret_envelope CHECK (jsonb_typeof(webhook_secret_envelope) = 'object'),
  CONSTRAINT ck_workflow_trigger_receipts CHECK (jsonb_typeof(receipts) = 'object'),
  CONSTRAINT ck_workflow_trigger_version CHECK (version >= 1),
  CONSTRAINT ck_workflow_trigger_kind CHECK (kind IN ('event','cron','webhook'))
);
--> statement-breakpoint
ALTER TABLE workflow.workflow_trigger ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workflow.workflow_trigger FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY workflow_trigger_org ON workflow.workflow_trigger USING (org_id = current_setting('fasrun.org_id', true)) WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE workflow.workflow_trigger IS '工作流触发器';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.id IS '标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.team_id IS '所属团队';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.definition_id IS '已发布工作流定义';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.kind IS '触发类型';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.enabled IS '是否启用';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.config_json IS '触发条件';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.webhook_secret_envelope IS '签名密钥加密信封';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.last_triggered_at IS '最近触发时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.receipts IS '防重放摘要及过期时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.created_by IS '创建成员';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.version IS '记录版本';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_trigger.updated_at IS '更新时间';
--> statement-breakpoint
CREATE INDEX ix_trigger_enabled ON workflow.workflow_trigger(org_id,kind,enabled);
--> statement-breakpoint
ALTER TABLE workflow.workflow_wait_checkpoint ADD COLUMN resume_at timestamptz, ADD COLUMN form_schema_json jsonb, ADD CONSTRAINT ck_wait_form CHECK (jsonb_typeof(form_schema_json)='array') NOT VALID;
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.resume_at IS '定时恢复时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_wait_checkpoint.form_schema_json IS '人工审批表单定义';
--> statement-breakpoint
-- Transactional plugin migration cannot use CONCURRENTLY. Lock acquisition is bounded above.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_wait_due ON workflow.workflow_wait_checkpoint(status,resume_at) WHERE status='waiting' AND resume_at IS NOT NULL;
