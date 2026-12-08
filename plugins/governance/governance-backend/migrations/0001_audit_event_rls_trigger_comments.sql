-- Append-only trigger, row-level security (ENABLE + FORCE), and comments for governance.audit_event (SF-5 D-1, TC-SEC-008).
CREATE OR REPLACE FUNCTION "governance"."prevent_audit_event_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'governance.audit_event is append-only; UPDATE and DELETE are forbidden'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "trg_audit_event_immutable"
  BEFORE UPDATE OR DELETE ON "governance"."audit_event"
  FOR EACH ROW
  EXECUTE FUNCTION "governance"."prevent_audit_event_mutation"();
--> statement-breakpoint
ALTER TABLE "governance"."audit_event" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "governance"."audit_event" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "audit_event_org_isolation" ON "governance"."audit_event"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "governance"."audit_event" IS '只追加审计事件表：按组织（及平台级链）串成 SHA-256 哈希链，触发器禁止修改与删除';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."id" IS '审计事件标识，带 aud_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."org_id" IS '所属组织标识（平台级事件使用平台固定组织标识）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."seq" IS '组织内单调递增序号（从 1 开始）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."action" IS '审计动作标识（1-200 字符）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."actor_id" IS '执行者标识（成员、agent 身份、服务或插件）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."actor_display" IS '可读执行者归因，如代办场景的 "<成员名> 经 <客户端名>"';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."request_id" IS '关联请求标识（1-200 字符）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."details" IS '已遮蔽敏感字段的审计详情 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."prev_hash" IS '同链上一条事件的 SHA-256 哈希（首条为 64 个 0）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."event_hash" IS '本条事件的规范化 SHA-256 哈希';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."created_at" IS '记录时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."audit_event"."created_by" IS '写入主体标识';
