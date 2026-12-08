-- Row-level security (ENABLE + FORCE) and comments for identity.role_assignment and identity.permission_rule (SF-5 T005, D-4).
ALTER TABLE "identity"."role_assignment" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."role_assignment" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "role_assignment_org_isolation" ON "identity"."role_assignment"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."permission_rule" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."permission_rule" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "permission_rule_org_isolation" ON "identity"."permission_rule"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "identity"."role_assignment" IS '成员角色分配表：支持平台/组织/团队/项目/个人分层范围与职责分离校验';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."id" IS '角色分配标识，带 ras_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."member_id" IS '被授予角色的成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."role_code" IS '内置角色代码（14 个内置角色之一）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."scope_type" IS '授权范围层级（platform | organization | team | project | personal）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."scope_ref_id" IS '授权范围目标标识（平台、组织、团队、项目或成员标识）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."revoked_at" IS '撤销时间（UTC），为空表示生效中';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."created_by" IS '授权操作者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."role_assignment"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."permission_rule" IS '权限规则表：承载 2.17 内置权限矩阵基础数据与组织级定制规则';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."id" IS '权限规则标识，带 prm_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."org_id" IS '所属组织标识（内置基础规则使用平台固定组织标识）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."rule_key" IS '组织内唯一规则键（如 builtin.work.create）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."permission" IS '目标权限点（如 work.create、pr.merge）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."granted_roles" IS '默认授予的内置角色代码数组 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."dynamic_domains" IS '按对象解析的动态主体域数组 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."additional_check" IS '可选确定性条件表达式 JSONB（复用 orchestration-common）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."additional_check_note" IS '附加检查与职责分离说明';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."is_builtin" IS '是否为随迁移同步的 2.17 内置规则';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."is_customized" IS '组织是否已定制该规则，为 true 时基础数据同步不覆盖可定制列';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."enabled" IS '规则是否启用';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."permission_rule"."version" IS '乐观锁版本号';
