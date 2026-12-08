-- Row-level security (ENABLE + FORCE) and comments for identity directory & emergency admin tables (SF-5 T003, D-2, D-3).
ALTER TABLE "identity"."team" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."team" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "team_org_isolation" ON "identity"."team"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."member" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."member" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "member_org_isolation" ON "identity"."member"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."team_member" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."team_member" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "team_member_org_isolation" ON "identity"."team_member"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."external_account_link" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."external_account_link" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "external_account_link_org_isolation" ON "identity"."external_account_link"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."local_admin_account" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."local_admin_account" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "local_admin_account_org_isolation" ON "identity"."local_admin_account"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "identity"."team" IS '团队：组织内的协作边界与预算/权限归属单元';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team"."id" IS '团队标识，带 tem_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team"."name" IS '团队名称（1-200 字符）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team"."slug" IS '团队在组织内唯一的短标识（1-100 字符）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team"."sync_source" IS '同步来源（manual | idp | scim）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team"."deactivated_at" IS '停用时间（UTC），为空表示启用';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."member" IS '成员：组织内的用户主体，停用不物理删除以保留历史数据';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."id" IS '成员标识，带 mem_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."name" IS '成员显示名称（1-200 字符）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."email" IS '成员邮箱（组织内唯一，3-320 字符）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."source" IS '成员来源（idp | invite | local）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."external_subject" IS 'OIDC 发行方主体 sub 标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."deactivated_at" IS '停用时间（UTC），为空表示活跃成员';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."team_member" IS '团队成员关联表：支持一名成员属于多个团队';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team_member"."id" IS '关联记录标识，带 tmb_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team_member"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team_member"."team_id" IS '团队标识（外键指向 identity.team）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team_member"."member_id" IS '成员标识（外键指向 identity.member）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team_member"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team_member"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team_member"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."team_member"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."external_account_link" IS '外部系统账号关联表：仅按精确外部 ID 解析，不按用户名或邮箱猜测';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."id" IS '关联记录标识，带 eal_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."member_id" IS '关联成员标识，待确认状态下可为空';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."provider" IS '外部系统标识（如 github、feishu）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."external_user_id" IS '外部系统稳定用户标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."external_username" IS '外部系统展示用户名（仅作参考展示，不用于自动归属）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."status" IS '关联状态（linked | pending_confirmation）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."local_admin_account" IS '应急本地平台管理员账号：强制 TOTP 多因素认证且全量记入平台级审计链';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."local_admin_account"."id" IS '应急账号标识，带 lad_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."local_admin_account"."org_id" IS '平台固定组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."local_admin_account"."username" IS '应急管理员登录名（1-100 字符）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."local_admin_account"."password_hash" IS 'scrypt 加盐密码哈希';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."local_admin_account"."totp_secret_encrypted" IS 'AES-256-GCM 加密的 TOTP 密钥密文信封';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."local_admin_account"."deactivated_at" IS '停用时间（UTC），为空表示启用';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."local_admin_account"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."local_admin_account"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."local_admin_account"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."local_admin_account"."version" IS '乐观锁版本号';
