-- RLS and Chinese comments for spec core tables (SF-5 T014, D-14).

ALTER TABLE "spec"."spec_layer" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "spec"."spec_layer" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "spec_layer_org_isolation" ON "spec"."spec_layer"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "spec"."change_proposal" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "spec"."change_proposal" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "change_proposal_org_isolation" ON "spec"."change_proposal"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "spec"."current_spec_index" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "spec"."current_spec_index" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "current_spec_index_org_isolation" ON "spec"."current_spec_index"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "spec"."spec_layer" IS '分层规格记录（需求/设计/任务），正文通过不可变数据引用存储，确认状态仅由外部 PR 评审驱动';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."id" IS '规格层主键（前缀 spl_）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."org_id" IS '所属组织主键（前缀 org_）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."work_id" IS '所属工作主键（前缀 wrk_）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."layer" IS '规格层级（requirements | design | tasks）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."layer_version" IS '该工作下同层规格版本号';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."content_data_ref" IS '规格正文不可变数据对象引用（ref://...）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."pr_number" IS '关联规格 PR 编号';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."pr_url" IS '关联规格 PR 链接';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."status" IS '评审状态（draft | in_review | changes_requested | approved）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."required_approvers" IS '须批准该规格层的确认人名单（含领域确认人）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."approved_by" IS '已经验证外部 PR 批准该规格层的评审人名单';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."approved_at" IS '规格层全部必要评审人批准通过时间';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."created_at" IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."updated_at" IS '最后更新时间';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."created_by" IS '创建人或系统主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."spec_layer"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "spec"."change_proposal" IS '变更提案记录，关联工作、变更目录与规格增量数据引用';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."id" IS '变更提案主键（前缀 chg_）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."org_id" IS '所属组织主键（前缀 org_）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."work_id" IS '所属工作主键（前缀 wrk_）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."change_dir" IS '变更目录相对路径';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."delta_data_ref" IS '规格增量内容不可变数据引用（ref://...）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."status" IS '变更提案状态（draft | in_review | approved | archived | rejected）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."created_at" IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."updated_at" IS '最后更新时间';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."created_by" IS '创建人或系统主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "spec"."current_spec_index" IS '仓库现行规格索引，记录能力名、路径、版本与内容哈希';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."id" IS '现行规格索引主键（前缀 csi_）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."org_id" IS '所属组织主键（前缀 org_）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."repo" IS '代码仓库标识（owner/repo）';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."capability" IS '能力域名称';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."spec_path" IS '现行规格文件相对路径';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."spec_version" IS '现行规格版本号';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."content_hash" IS '现行规格正文 SHA-256 哈希';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."created_at" IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."updated_at" IS '最后更新时间';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."created_by" IS '创建人或系统主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."version" IS '乐观锁版本号';
