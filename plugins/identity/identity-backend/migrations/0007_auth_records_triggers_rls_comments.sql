-- Append-only triggers, row-level security (ENABLE + FORCE), and comments for authorization_record, authorization_revocation, and agent_identity (SF-5 T006, D-5, D-6).
CREATE OR REPLACE FUNCTION "identity"."prevent_authorization_record_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'identity.authorization_record is append-only; UPDATE and DELETE are forbidden'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "trg_authorization_record_immutable"
  BEFORE UPDATE OR DELETE ON "identity"."authorization_record"
  FOR EACH ROW
  EXECUTE FUNCTION "identity"."prevent_authorization_record_mutation"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "identity"."prevent_authorization_revocation_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'identity.authorization_revocation is append-only; UPDATE and DELETE are forbidden'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "trg_authorization_revocation_immutable"
  BEFORE UPDATE OR DELETE ON "identity"."authorization_revocation"
  FOR EACH ROW
  EXECUTE FUNCTION "identity"."prevent_authorization_revocation_mutation"();
--> statement-breakpoint
ALTER TABLE "identity"."authorization_record" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."authorization_record" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "authorization_record_org_isolation" ON "identity"."authorization_record"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."authorization_revocation" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."authorization_revocation" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "authorization_revocation_org_isolation" ON "identity"."authorization_revocation"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."agent_identity" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."agent_identity" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "agent_identity_org_isolation" ON "identity"."agent_identity"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "identity"."authorization_record" IS '只追加不可变授权记录表：每次工作受理生成一条记录，触发器禁止 UPDATE 与 DELETE';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."id" IS '授权记录标识，带 auth_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."policy_version" IS '生成该授权记录时生效的权限策略版本';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."scope_type" IS '授权范围层级（platform | organization | team | project | personal）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."scope_ref_id" IS '授权范围目标标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."request_strength" IS '请求强度（explicit | inferred）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."matched_rule" IS '受理时命中的权限规则标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."principal_id" IS '发起人主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."source" IS '触发来源标识（如 github:issue、mcp、http）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."granted_permissions" IS '授予的权限点数组 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."receive_scope" IS '允许读取与接收数据的范围列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_record"."created_by" IS '写入操作者标识';
--> statement-breakpoint
COMMENT ON TABLE "identity"."authorization_revocation" IS '只追加授权撤销记录表：独立记录撤销原因并在下一次检查点立即生效，触发器禁止 UPDATE 与 DELETE';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_revocation"."id" IS '撤销记录标识，带 arv_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_revocation"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_revocation"."authorization_record_id" IS '被撤销的授权记录标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_revocation"."reason" IS '撤销原因说明';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_revocation"."revoked_by" IS '执行撤销的管理员标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_revocation"."created_at" IS '撤销时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorization_revocation"."created_by" IS '写入操作者标识';
--> statement-breakpoint
COMMENT ON TABLE "identity"."agent_identity" IS '短期 Agent 身份表：按次执行签发，权限取三者交集且禁止批准与合并，结束或撤销立即失效';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."id" IS 'Agent 身份标识，带 agt_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."work_id" IS '关联工作标识（wrk_）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."execution_id" IS '关联执行标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."authorization_record_id" IS '关联不可变授权记录标识（auth_）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."trigger_member_id" IS '所代表的触发成员标识（mem_）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."granted_permissions" IS '经三者交集并剔除批准类权限后的最终权限集合 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."expires_at" IS '短期令牌过期时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."revoked_at" IS '即时撤销时间（UTC），非空即立即失效';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."created_at" IS '签发时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."created_by" IS '签发操作者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."agent_identity"."version" IS '乐观锁版本号';
