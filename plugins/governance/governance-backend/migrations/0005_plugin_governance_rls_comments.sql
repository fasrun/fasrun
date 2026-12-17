-- Row-level security (ENABLE + FORCE) and full table/column comments for M5 third-party plugin governance tables (SF-9 T001, D-1, R-platform-023).
ALTER TABLE "governance"."plugin_installation" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "governance"."plugin_installation" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "plugin_installation_org_isolation" ON "governance"."plugin_installation"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "governance"."plugin_review_request" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "governance"."plugin_review_request" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "plugin_review_request_org_isolation" ON "governance"."plugin_review_request"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "governance"."plugin_config" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "governance"."plugin_config" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "plugin_config_org_isolation" ON "governance"."plugin_config"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "governance"."plugin_installation" IS '第三方插件安装目录表：记录组织内已安装插件的版本、运行方式、审批授权与生命周期状态';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."id" IS '插件安装标识，带 pli_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."plugin_name" IS '插件唯一名称';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."plugin_version" IS '当前生效 SemVer 版本号';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."previous_version" IS '上一版本号（用于升级失败回滚）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."publisher" IS '插件发布者标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."runtime_mode" IS '运行方式（in_process / wasm_sandbox / container）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."source" IS '分发来源（npm / oci / offline_bundle）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."artifact_ref" IS '制品地址或离线包引用';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."content_sha256" IS '制品 SHA-256 内容哈希';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."status" IS '生命周期状态（installed / enabled / running / stopped / disabled / uninstalled）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."manifest" IS '经校验的完整插件清单 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."granted_permissions" IS '组织管理员授予的插件自定义权限点规则 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."target_team_ids" IS '限定可用团队范围列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."target_project_ids" IS '限定可用项目范围列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."business_data_preserved" IS '卸载后是否保留插件业务 schema 数据标记';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."created_by" IS '批准安装人标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_installation"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "governance"."plugin_review_request" IS '第三方插件安装/升级/卸载审批申请表：强制安全审查与申请人职责分离';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."id" IS '插件申请标识，带 plr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."plugin_name" IS '目标插件名称';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."target_version" IS '申请的目标版本号';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."publisher" IS '发布者标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."runtime_mode" IS '申请的运行方式';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."kind" IS '申请类型（install / upgrade / disable / uninstall）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."source" IS '分发来源（npm / oci / offline_bundle）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."artifact_ref" IS '制品地址或离线包引用';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."manifest" IS '申请的插件清单 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."permission_diff" IS '相对已安装版本的新增权限差异 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."requires_security_review" IS '是否包含新增权限或进程内运行而必须先经安全审查';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."status" IS '审批状态（pending_security_review / security_reviewed / approved / rejected）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."requested_by" IS '申请人标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."security_reviewed_by" IS '安全审查管理员标识（严禁与申请人同一人）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."security_reviewed_at" IS '安全审查完成时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."security_review_notes" IS '安全审查意见';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."approved_by" IS '最终批准或拒绝的组织管理员标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."approved_at" IS '批准或拒绝时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."decision_reason" IS '批准或拒绝理由';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."target_team_ids" IS '申请生效团队范围列表';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."target_project_ids" IS '申请生效项目范围列表';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."created_by" IS '创建主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_review_request"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "governance"."plugin_config" IS '第三方插件层级配置表：按组织、团队、项目逐级覆盖生效';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_config"."id" IS '插件配置标识，带 plc_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_config"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_config"."installation_id" IS '关联插件安装标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_config"."scope_type" IS '配置范围类型（organization / team / project）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_config"."scope_ref_id" IS '配置范围对象标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_config"."values" IS '插件配置键值 JSONB（非明文密钥）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_config"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_config"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_config"."created_by" IS '维护人标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_config"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "governance"."plugin_trusted_publisher" IS '平台级受信任插件发布者名录表（platformLevel 无 org_id，经安全审查后允许进程内运行）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_trusted_publisher"."id" IS '受信任发布者标识，带 ptp_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_trusted_publisher"."publisher" IS '发布者名称';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_trusted_publisher"."signing_key_ref" IS '发布者签名公钥或密钥引用标识（不存私钥）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_trusted_publisher"."notes" IS '信任说明与备注';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_trusted_publisher"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_trusted_publisher"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_trusted_publisher"."created_by" IS '登记平台管理员标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."plugin_trusted_publisher"."version" IS '乐观锁版本号';
