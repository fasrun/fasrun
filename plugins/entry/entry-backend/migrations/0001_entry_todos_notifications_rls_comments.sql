-- Row-level security (ENABLE + FORCE) and full table/column comments for entry todo/notification tables (SF-7 T004, D-4, R-entry-004).
ALTER TABLE "entry"."todo_item" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."todo_item" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "todo_item_org_isolation" ON "entry"."todo_item"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "entry"."notification" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."notification" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "notification_org_isolation" ON "entry"."notification"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "entry"."notification_preference" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."notification_preference" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "notification_preference_org_isolation" ON "entry"."notification_preference"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "entry"."notification_outbox" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."notification_outbox" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "notification_outbox_org_isolation" ON "entry"."notification_outbox"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "entry"."team_pending_limit" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."team_pending_limit" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "team_pending_limit_org_isolation" ON "entry"."team_pending_limit"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "entry"."todo_item" IS '待办事项（待我处理）：由人工关卡、needs_human 与审批派生，支持工作台/飞书/工单三处同步与升级';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."id" IS '待办标识，带 tod_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."work_id" IS '关联工作标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."gate_id" IS '关联人工关卡或审批标识，用于三处并发原子去重';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."team_id" IS '归属团队标识，用于统计团队待决定事项上限';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."kind" IS '待办类型（spec_review | code_review | acceptance | merge_approval | waiting_input | needs_human | release_approval | plugin_review | policy_confirm）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."title" IS '待办标题';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."assignee_member_ids" IS '当前有权处理的成员标识列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."decision_card" IS '决策卡片结构（阻塞原因、可选方案、推荐项与理由）JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."change_summary_since_last_view" IS '自上次查看以来的变化摘要列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."status" IS '待办状态（pending | completed | invalidated）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."resolved_by" IS '首个有效处理成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."resolved_by_name" IS '处理成员姓名快照（取自 Fasrun 成员记录）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."resolved_channel" IS '处理渠道（workbench | feishu | github）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."resolved_at" IS '处理完成时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."resolution_payload" IS '处理选择或澄清回答载荷 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."deadline_at" IS '待办截止时间（与关联关卡时限一致）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."reminded_at" IS '到期前提醒发送时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."escalation_level" IS '升级级别（0 未升级 | 1 团队负责人 | 2 组织管理员）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."escalated_to_member_ids" IS '升级追加接收人成员标识列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."external_card_refs" IS '外部渠道卡片或工单引用（如飞书 messageId）JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."todo_item"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "entry"."notification" IS '通知（铃铛）：与待办分离，仅传递结构化变化信息（严禁拼入工单原文）并追踪各渠道投递状态';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."id" IS '通知标识，带 ntf_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."recipient_member_id" IS '接收成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."topic" IS '通知事件主题';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."severity" IS '严重级别（info | warning | error）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."title" IS '通知标题';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."summary" IS '结构化通知摘要（不含工单正文）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."work_id" IS '关联工作标识（可选）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."read_at" IS '已读时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."saved_at" IS '收藏/保存时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."channel_delivery_status" IS '各外部渠道投递状态（delivered | pending | failed）JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "entry"."notification_preference" IS '成员通知偏好表：支持按事件类型配置渠道，组织强制项（如升级待办）不可关闭';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_preference"."id" IS '偏好记录标识，带 npr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_preference"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_preference"."member_id" IS '成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_preference"."event_type" IS '事件类型键';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_preference"."channels" IS '启用的投递渠道列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_preference"."mandatory" IS '是否为组织强制项（为 true 时禁止关闭）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_preference"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_preference"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_preference"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_preference"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "entry"."notification_outbox" IS '事务通知发件箱：支持非紧急通知 5 分钟窗口合并、待办/升级即时发送与退避重试';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."id" IS '发件箱记录标识，带 nob_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."recipient_member_id" IS '接收成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."channel" IS '目标外部投递渠道（如 feishu、email）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."coalesce_key" IS '5 分钟合并窗口键；待办与升级为空表示绝不合并';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."urgent" IS '是否紧急（待办与升级为 true，绕过合并立即投递）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."payload" IS '外部投递结构化载荷 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."notification_ids" IS '本条发件箱聚合的通知标识列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."status" IS '投递状态（pending | sent | failed）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."attempts" IS '已尝试投递次数';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."next_attempt_at" IS '下次计划投递时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."last_error" IS '最近一次投递失败原因摘要';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_outbox"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "entry"."team_pending_limit" IS '团队待决定事项上限配置：默认成员数 × 5，达上限仅暂停主动与定时工作而不限人工发起';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_pending_limit"."id" IS '上限配置标识，带 tpl_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_pending_limit"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_pending_limit"."team_id" IS '团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_pending_limit"."member_count" IS '团队成员人数基数';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_pending_limit"."max_pending_decisions" IS '允许未处理待决定事项上限';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_pending_limit"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_pending_limit"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_pending_limit"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_pending_limit"."version" IS '乐观锁版本号';
