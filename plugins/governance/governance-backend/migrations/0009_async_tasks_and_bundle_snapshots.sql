SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
CREATE TABLE governance.async_task (
  id text NOT NULL CONSTRAINT pk_async_task PRIMARY KEY CONSTRAINT ck_async_task_id CHECK (id ~ '^atk_[0-9A-HJKMNP-TV-Z]{26}$'),
  org_id text NOT NULL CONSTRAINT ck_async_task_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  team_id text NOT NULL DEFAULT '',
  owner_member_id text NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  status text NOT NULL,
  progress integer NOT NULL DEFAULT 0,
  summary text NOT NULL DEFAULT '',
  error_code text,
  result_meta_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  finished_at timestamptz,
  created_by text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_async_task_kind CHECK (kind in ('audit_export','connector_reconcile','config_bundle_apply','config_bundle_rollback','notification_retry')),
  CONSTRAINT ck_async_task_title CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  CONSTRAINT ck_async_task_status CHECK (status in ('queued','running','succeeded','failed','cancelled')),
  CONSTRAINT ck_async_task_progress CHECK (progress BETWEEN 0 AND 100),
  CONSTRAINT ck_async_task_result_meta_json CHECK (jsonb_typeof(result_meta_json) = 'object'),
  CONSTRAINT ck_async_task_version_positive CHECK (version >= 1)
);
--> statement-breakpoint
CREATE INDEX ix_async_task_owner ON governance.async_task (org_id, owner_member_id, created_at DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX ix_async_task_status ON governance.async_task (org_id, status, updated_at DESC NULLS LAST);
--> statement-breakpoint
ALTER TABLE governance.async_task ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE governance.async_task FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY async_task_org_isolation ON governance.async_task USING (org_id = current_setting('fasrun.org_id', true)) WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE governance.async_task IS '异步任务进度';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.id IS '主键';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.org_id IS '组织';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.team_id IS '团队，空值表示组织级';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.owner_member_id IS '任务所有人';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.kind IS '任务类别';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.title IS '任务标题';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.status IS '任务状态';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.progress IS '完成百分比';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.summary IS '脱敏摘要';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.error_code IS '错误分类';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.result_meta_json IS '脱敏结果元数据';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.finished_at IS '结束时间';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.created_by IS '创建人';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.version IS '版本';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN governance.async_task.updated_at IS '更新时间';
--> statement-breakpoint
CREATE TABLE governance.config_bundle_snapshot (
  id text NOT NULL CONSTRAINT pk_config_bundle_snapshot PRIMARY KEY CONSTRAINT ck_config_bundle_snapshot_id CHECK (id ~ '^cbs_[0-9A-HJKMNP-TV-Z]{26}$'),
  org_id text NOT NULL CONSTRAINT ck_config_bundle_snapshot_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  label text NOT NULL,
  bundle_json jsonb NOT NULL,
  diff_summary_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  applied_by text NOT NULL,
  created_by text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_config_bundle_snapshot_label CHECK (char_length(trim(label)) BETWEEN 1 AND 160),
  CONSTRAINT ck_config_bundle_snapshot_bundle_json CHECK (jsonb_typeof(bundle_json) = 'object'),
  CONSTRAINT ck_config_bundle_snapshot_diff_summary_json CHECK (jsonb_typeof(diff_summary_json) = 'object'),
  CONSTRAINT ck_config_bundle_snapshot_version_positive CHECK (version >= 1)
);
--> statement-breakpoint
CREATE INDEX ix_config_bundle_snapshot_org ON governance.config_bundle_snapshot (org_id, created_at DESC NULLS LAST);
--> statement-breakpoint
ALTER TABLE governance.config_bundle_snapshot ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE governance.config_bundle_snapshot FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY config_bundle_snapshot_org_isolation ON governance.config_bundle_snapshot USING (org_id = current_setting('fasrun.org_id', true)) WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE governance.config_bundle_snapshot IS '治理迁移前脱敏快照';
--> statement-breakpoint
COMMENT ON COLUMN governance.config_bundle_snapshot.id IS '主键';
--> statement-breakpoint
COMMENT ON COLUMN governance.config_bundle_snapshot.org_id IS '组织';
--> statement-breakpoint
COMMENT ON COLUMN governance.config_bundle_snapshot.label IS '快照标签';
--> statement-breakpoint
COMMENT ON COLUMN governance.config_bundle_snapshot.bundle_json IS '脱敏迁移基线';
--> statement-breakpoint
COMMENT ON COLUMN governance.config_bundle_snapshot.diff_summary_json IS '分项变更计数';
--> statement-breakpoint
COMMENT ON COLUMN governance.config_bundle_snapshot.applied_by IS '应用人';
--> statement-breakpoint
COMMENT ON COLUMN governance.config_bundle_snapshot.created_by IS '创建人';
--> statement-breakpoint
COMMENT ON COLUMN governance.config_bundle_snapshot.version IS '版本';
--> statement-breakpoint
COMMENT ON COLUMN governance.config_bundle_snapshot.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN governance.config_bundle_snapshot.updated_at IS '更新时间';
