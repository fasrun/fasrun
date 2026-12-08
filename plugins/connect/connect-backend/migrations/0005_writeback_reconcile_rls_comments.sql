-- Row-level security (ENABLE + FORCE) and comments for writeback_receipt and reconciliation_cursor (SF-5 T009, D-9).
ALTER TABLE "connect"."writeback_receipt" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."writeback_receipt" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "writeback_receipt_org_isolation" ON "connect"."writeback_receipt"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "connect"."reconciliation_cursor" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."reconciliation_cursor" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "reconciliation_cursor_org_isolation" ON "connect"."reconciliation_cursor"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "connect"."writeback_receipt" IS '对外写回幂等回执表：按 (org_id, idempotency_key) 唯一记录已生效的外部对象标识，防止重复写回';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."id" IS '写回回执标识，带 wbk_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."integration_id" IS '关联外部接入标识（int_）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."idempotency_key" IS '调用方提供的组织内唯一幂等键';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."action_kind" IS '写回动作类型（issue_comment | pull_request_create | pull_request_reviewers）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."repo" IS '目标仓库全名';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."external_object_id" IS '外部系统返回的对象标识（评论 ID 或 PR 编号）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."external_number" IS '关联工单或 PR 编号（可空）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."response_summary" IS '去敏写回响应摘要 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."writeback_receipt"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "connect"."reconciliation_cursor" IS '外部系统对账游标表：按 (org_id, integration_id, repo) 记录最近同步时间点，支撑 15 分钟周期与恢复后补漏';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."id" IS '对账游标标识，带 rec_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."integration_id" IS '关联外部接入标识（int_）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."repo" IS '对账目标仓库全名';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."last_synced_at" IS '上次成功对账截止时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."last_run_status" IS '最近一次对账结果状态（idle | ok | failed）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."last_run_events_emitted" IS '最近一次对账补发的新事件数量';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."reconciliation_cursor"."version" IS '乐观锁版本号';
