-- Row-level security (ENABLE + FORCE) and full table/column comments for identity.service_account, identity.service_account_token, and identity.directory_sync_run (SF-8 T002, D-2, R-identity-007).
ALTER TABLE "identity"."service_account" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."service_account" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "service_account_org_isolation" ON "identity"."service_account"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."service_account_token" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."service_account_token" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "service_account_token_org_isolation" ON "identity"."service_account_token"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."directory_sync_run" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."directory_sync_run" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "directory_sync_run_org_isolation" ON "identity"."directory_sync_run"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "identity"."service_account" IS '服务账号表：归属组织或团队而不属个人，不随成员离职失效，禁交互登录与人工审批角色';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."id" IS '服务账号标识，带 sac_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."scope_type" IS '归属范围类型（organization | team）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."scope_ref_id" IS '归属组织或团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."name" IS '服务账号名称';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."description" IS '服务账号用途说明';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."deactivated_at" IS '停用时间（UTC），为空表示启用中，停用不删除';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."service_account_token" IS '服务账号令牌表：仅存储 SHA-256 哈希与前缀，支持轮换与即时吊销';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."id" IS '服务账号令牌标识，带 sat_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."service_account_id" IS '关联服务账号标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."token_prefix" IS '令牌非敏感前缀（用于界面展示与排障定位）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."token_hash" IS '令牌明文的 SHA-256 十六进制哈希，严禁存储明文';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."scopes" IS '令牌限定权限点数组 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."expires_at" IS '令牌过期时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."revoked_at" IS '令牌吊销时间（UTC），非空即立即失效';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."last_used_at" IS '令牌最近一次鉴权使用时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."created_by" IS '签发操作者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."service_account_token"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."directory_sync_run" IS '身份目录同步记录表：记录每次同步的新增、停用、待人工确认关联数与结果摘要';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."id" IS '目录同步运行标识，带 dsr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."provider" IS '身份目录来源（如 keycloak、feishu、scim）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."added_count" IS '本次同步新增成员数';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."deactivated_count" IS '本次同步停用并触发五步离职的成员数';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."pending_link_count" IS '本次同步进入待管理员确认队列的外部账号关联数';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."status" IS '同步运行状态（completed | partial | failed）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."summary" IS '本次同步结构化结果摘要 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."created_by" IS '触发同步的操作者或系统标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."directory_sync_run"."version" IS '乐观锁版本号';
