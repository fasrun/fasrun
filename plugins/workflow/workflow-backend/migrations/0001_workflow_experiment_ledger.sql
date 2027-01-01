SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
CREATE TABLE workflow.workflow_experiment_run (
  id text NOT NULL,
  org_id text NOT NULL,
  team_id text NOT NULL,
  work_id text NOT NULL,
  work_key text NOT NULL,
  workflow_run_id text,
  status text NOT NULL,
  config_json jsonb NOT NULL,
  baseline_metric numeric,
  best_metric numeric,
  best_attempt_no integer DEFAULT 0 NOT NULL,
  total_attempts integer DEFAULT 0 NOT NULL,
  kept_attempts integer DEFAULT 0 NOT NULL,
  discarded_attempts integer DEFAULT 0 NOT NULL,
  failed_attempts integer DEFAULT 0 NOT NULL,
  consecutive_no_improve integer DEFAULT 0 NOT NULL,
  accumulated_cost_usd numeric DEFAULT 0 NOT NULL,
  stop_reason text,
  pending_operation jsonb,
  frozen_sha256_json jsonb DEFAULT '{}'::jsonb NOT NULL,
  active_branches_json jsonb DEFAULT '[]'::jsonb NOT NULL,
  created_by text NOT NULL,
  version integer DEFAULT 1 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT uq_workflow_experiment_run_org_id UNIQUE (org_id,id),
  CONSTRAINT ck_experiment_run_status CHECK (status IN ('running','paused','waiting_human_merge','completed','stopped','failed')),
  CONSTRAINT ck_experiment_run_limits CHECK (version >= 1 AND accumulated_cost_usd >= 0 AND best_attempt_no >= 0 AND total_attempts >= 0 AND kept_attempts >= 0 AND discarded_attempts >= 0 AND failed_attempts >= 0 AND consecutive_no_improve >= 0 AND best_attempt_no <= total_attempts AND total_attempts = kept_attempts + discarded_attempts + failed_attempts),
  CONSTRAINT ck_experiment_run_json CHECK (jsonb_typeof(config_json) = 'object' AND jsonb_typeof(frozen_sha256_json) = 'object' AND jsonb_typeof(active_branches_json) = 'array' AND (pending_operation IS NULL OR jsonb_typeof(pending_operation) = 'object')),
  CONSTRAINT pk_workflow_experiment_run PRIMARY KEY (id),
  CONSTRAINT ck_workflow_experiment_run_id CHECK (id ~ '^wfe_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT ck_workflow_experiment_run_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$')
);
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.pending_operation IS '待转发的控制命令或待核验的独立审查门禁';
--> statement-breakpoint
CREATE UNIQUE INDEX uq_workflow_experiment_run_active_work ON workflow.workflow_experiment_run(org_id,work_id) WHERE status IN ('running','paused','waiting_human_merge');
--> statement-breakpoint
CREATE INDEX ix_workflow_experiment_run_work ON workflow.workflow_experiment_run (org_id,work_id,created_at DESC NULLS LAST,id DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX ix_workflow_experiment_run_team ON workflow.workflow_experiment_run (org_id,team_id,status);
--> statement-breakpoint
ALTER TABLE workflow.workflow_experiment_run ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workflow.workflow_experiment_run FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY workflow_experiment_run_org_isolation ON workflow.workflow_experiment_run USING (org_id = current_setting('fasrun.org_id',true)) WITH CHECK (org_id = current_setting('fasrun.org_id',true));
--> statement-breakpoint
COMMENT ON TABLE workflow.workflow_experiment_run IS '自动探索运行账本';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.id IS '编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.org_id IS '组织编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.team_id IS '团队编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.work_id IS '工作编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.work_key IS '工作显示编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.workflow_run_id IS '工作流运行编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.status IS '运行状态';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.config_json IS '探索配置';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.baseline_metric IS '基线指标';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.best_metric IS '最优指标';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.best_attempt_no IS '最优轮次';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.total_attempts IS '总轮次';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.kept_attempts IS '保留轮次';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.discarded_attempts IS '撤销轮次';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.failed_attempts IS '失败轮次';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.consecutive_no_improve IS '连续未改善轮次';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.accumulated_cost_usd IS '累计费用美元';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.stop_reason IS '停止原因';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.frozen_sha256_json IS '冻结文件摘要';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.active_branches_json IS '并行工作树及指导';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.updated_at IS '更新时间';
--> statement-breakpoint
CREATE TABLE workflow.workflow_experiment_attempt (
  id text NOT NULL,
  org_id text NOT NULL,
  team_id text NOT NULL,
  experiment_run_id text NOT NULL,
  work_id text NOT NULL,
  attempt_no integer NOT NULL,
  parent_attempt_no integer,
  branch_slot integer,
  worktree_ref text,
  git_archive_ref text NOT NULL,
  executor_model text NOT NULL,
  reviewer_model text,
  hypothesis text NOT NULL,
  status text NOT NULL,
  discard_reason text,
  metric_value numeric,
  metric_delta numeric,
  best_metric_after numeric,
  diff_stat text,
  changed_files_json jsonb DEFAULT '[]'::jsonb NOT NULL,
  diff_patch text,
  verify_log text,
  review_decision text,
  review_summary text,
  frozen_checksum_ok boolean DEFAULT true NOT NULL,
  cost_usd numeric DEFAULT 0 NOT NULL,
  duration_ms integer DEFAULT 0 NOT NULL,
  created_by text NOT NULL,
  version integer DEFAULT 1 NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  completed_at timestamptz,
  CONSTRAINT ck_experiment_attempt_status CHECK (status IN ('baseline','running','kept','discarded','failed','crashed')),
  CONSTRAINT ck_experiment_attempt_discard CHECK (discard_reason IS NULL OR discard_reason IN ('metric_regression','not_better_than_best','test_failed','frozen_file_violation','independent_review_rejected','timeout','crashed')),
  CONSTRAINT ck_experiment_attempt_limits CHECK (version >= 1 AND attempt_no >= 0 AND (parent_attempt_no IS NULL OR parent_attempt_no >= 0) AND (branch_slot IS NULL OR branch_slot BETWEEN 1 AND 5) AND cost_usd >= 0 AND duration_ms >= 0),
  CONSTRAINT ck_experiment_attempt_json CHECK (jsonb_typeof(changed_files_json) = 'array'),
  CONSTRAINT pk_workflow_experiment_attempt PRIMARY KEY (id),
  CONSTRAINT ck_workflow_experiment_attempt_id CHECK (id ~ '^wfa_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT ck_workflow_experiment_attempt_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT fk_experiment_attempt_run FOREIGN KEY (org_id,experiment_run_id) REFERENCES workflow.workflow_experiment_run(org_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_experiment_attempt_no ON workflow.workflow_experiment_attempt (experiment_run_id,attempt_no);
--> statement-breakpoint
CREATE INDEX ix_workflow_experiment_attempt_work ON workflow.workflow_experiment_attempt (org_id,work_id,created_at DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX ix_workflow_experiment_attempt_team ON workflow.workflow_experiment_attempt (org_id,team_id,status);
--> statement-breakpoint
ALTER TABLE workflow.workflow_experiment_attempt ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workflow.workflow_experiment_attempt FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY workflow_experiment_attempt_org_isolation ON workflow.workflow_experiment_attempt USING (org_id = current_setting('fasrun.org_id',true)) WITH CHECK (org_id = current_setting('fasrun.org_id',true));
--> statement-breakpoint
COMMENT ON TABLE workflow.workflow_experiment_attempt IS '自动探索轮次证据';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.id IS '编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.org_id IS '组织编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.team_id IS '团队编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.experiment_run_id IS '实验运行编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.work_id IS '工作编号';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.attempt_no IS '轮次';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.parent_attempt_no IS '父轮次';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.branch_slot IS '工作树槽位';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.worktree_ref IS '工作树引用';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.git_archive_ref IS '归档引用';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.executor_model IS '执行模型';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.reviewer_model IS '审查模型';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.hypothesis IS '假设';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.status IS '结算状态';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.discard_reason IS '撤销原因';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.metric_value IS '指标值';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.metric_delta IS '指标变化';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.best_metric_after IS '本轮后最优值';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.diff_stat IS '变更统计';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.changed_files_json IS '变更文件';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.diff_patch IS '脱敏补丁';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.verify_log IS '脱敏验证日志';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.review_decision IS '审查结果';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.review_summary IS '脱敏审查摘要';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.frozen_checksum_ok IS '冻结文件完整性';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.cost_usd IS '轮次费用美元';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.duration_ms IS '本轮耗时毫秒';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.completed_at IS '完成时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.created_by IS '创建人';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_run.version IS '乐观锁版本';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.created_by IS '创建人';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.version IS '乐观锁版本';
--> statement-breakpoint
COMMENT ON COLUMN workflow.workflow_experiment_attempt.updated_at IS '更新时间';
