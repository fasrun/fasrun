-- Row-level security (ENABLE + FORCE) and comments for webhook_inbox, work_item, discussion, and discussion_message (SF-5 T008, D-8).
ALTER TABLE "connect"."webhook_inbox" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."webhook_inbox" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "webhook_inbox_org_isolation" ON "connect"."webhook_inbox"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "connect"."work_item" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."work_item" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "work_item_org_isolation" ON "connect"."work_item"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "connect"."discussion" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."discussion" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "discussion_org_isolation" ON "connect"."discussion"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "connect"."discussion_message" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."discussion_message" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "discussion_message_org_isolation" ON "connect"."discussion_message"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "connect"."webhook_inbox" IS '外部 Webhook 收件箱表：按 (org_id, integration_id, delivery_id) 原子幂等去重，防止重复投递产生重复业务事件';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."id" IS '收件箱记录标识，带 ibx_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."integration_id" IS '关联外部接入标识（int_）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."provider" IS '外部系统类别（github | gitlab | jira）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."delivery_id" IS '外部投递唯一标识（或对账合成确定性标识）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."event_type" IS '外部事件类型（如 issues、issue_comment、pull_request_review）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."status" IS '处理状态（received | processed | failed）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."payload_summary" IS '去敏事件摘要 JSONB（不含不可信正文）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."received_at" IS '网关收到并入箱时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."processed_at" IS '归一化并派发领域事件完成时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_inbox"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "connect"."work_item" IS '统一工单与 PR 模型表：正文落不可信数据引用，支持多外部系统归一化';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."id" IS '统一工单标识，带 itm_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."integration_id" IS '关联外部接入标识（int_）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."provider" IS '外部系统类别';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."repo" IS '仓库全名（如 owner/repo）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."external_id" IS '外部系统对象标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."external_number" IS '仓库内工单或 PR 编号';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."kind" IS '对象类型（issue | pull_request）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."title" IS '工单或 PR 标题';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."body_data_ref" IS '正文不可信数据引用（ref://connect/...，trust=untrusted）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."author_external_id" IS '外部作者用户标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."state" IS '状态（open | closed | merged）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."assignees" IS '指派人外部标识数组 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."labels" IS '标签数组 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."head_branch" IS 'PR 源分支（工单为空）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."base_branch" IS 'PR 目标分支（工单为空）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."work_item"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "connect"."discussion" IS '统一讨论主题表：关联工单或 PR 下的评论与评审会话';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion"."id" IS '讨论标识，带 dsc_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion"."integration_id" IS '关联外部接入标识（int_）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion"."work_item_id" IS '所属统一工单标识（itm_）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion"."external_thread_id" IS '外部系统线程标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion"."topic" IS '讨论主题标题';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "connect"."discussion_message" IS '统一讨论消息表：保存外部评论与 PR 评审记录，正文以不可信数据引用保存';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."id" IS '讨论消息标识，带 msg_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."discussion_id" IS '所属讨论标识（dsc_）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."external_message_id" IS '外部评论或评审唯一标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."author_external_id" IS '外部作者用户标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."message_kind" IS '消息种类（comment | review）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."review_state" IS 'PR 评审结论（APPROVED | CHANGES_REQUESTED | COMMENTED）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."body_data_ref" IS '消息正文不可信数据引用（ref://connect/...，trust=untrusted）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."discussion_message"."version" IS '乐观锁版本号';
