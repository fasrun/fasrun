-- Validate product_event feedback_rating constraint, enable FORCE RLS on M5 insight tables, and add complete table/column comments (SF-9 T007, D-7, R-insight-005).
ALTER TABLE "insight"."product_event" VALIDATE CONSTRAINT "ck_product_event_feedback_rating";
--> statement-breakpoint
ALTER TABLE "insight"."usage_attribution_daily" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "insight"."usage_attribution_daily" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "usage_attribution_daily_org_isolation" ON "insight"."usage_attribution_daily"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "insight"."work_feedback" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "insight"."work_feedback" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "work_feedback_org_isolation" ON "insight"."work_feedback"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."feedback_rating" IS '轻量工作反馈枚举评分（satisfied | unsatisfied；严禁存自由文本备注）';
--> statement-breakpoint
COMMENT ON TABLE "insight"."usage_attribution_daily" IS 'M5 多维度每日产出归因与习惯采纳汇总表（强制组织 RLS，独立于 OTel 运维表）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."id" IS '归因汇总记录标识，带 uad_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."team_id" IS '归属团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."project_id" IS '归属项目标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."repo" IS '关联仓库标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."trigger_member_id" IS '触发成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."trigger_role_code" IS '触发成员角色编码';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."ticket_key" IS '唯一键归一化后的工单号（无工单时为空串）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."ticket_ref" IS '关联外部工单编号（可空）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."metric_date" IS '汇总日期（YYYY-MM-DD）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."received_work_count" IS '漏斗第一阶段：接收工作数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."spec_confirmed_work_count" IS '漏斗第二阶段：需求层确认工作数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."execution_completed_work_count" IS '漏斗第三阶段：执行完成工作数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."accepted_work_count" IS '漏斗第四阶段：验收通过工作数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."completed_work_count" IS '已完成工作数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."system_completed_work_count" IS '未经人工接管由系统自主完成的工作数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."merged_pr_count" IS '漏斗第五阶段：已合并 PR 数量';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."estimated_saved_hours" IS '按组织工时基线估算的节省工时';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."team_api_cost_usd" IS '团队 API 费用（美元，numeric(18,6)，不含个人订阅）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."personal_subscription_calls" IS '个人订阅调用次数（单独统计，绝不折算为金额）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."entry_channel_counts" IS '按发起入口分布统计的 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."work_type_counts" IS '按工作类型分布统计的 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."active_member_ids" IS '当日参与活跃成员标识列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."activity_entries" IS '供个人工作台 B15 活动时间线展示的结构化动态列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."created_by" IS '写入主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_attribution_daily"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "insight"."work_feedback" IS '工作完成后轻量反馈表（启用强制组织 RLS；自由文本备注仅用于洞察汇总与复盘，严禁进入 product_event）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."id" IS '反馈记录标识，带 wfb_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."team_id" IS '关联工作所属团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."work_id" IS '关联已完成工作标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."member_id" IS '提交反馈的成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."rating" IS '满意/不满意枚举评分（satisfied | unsatisfied）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."comment" IS '可选一句话备注（仅用于洞察与复盘摘要，绝不进入 product_event）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."created_by" IS '创建或更新者标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."work_feedback"."version" IS '乐观锁版本号';
