-- Append-only trigger for product_event, RLS (ENABLE + FORCE) for tenant tables, and full comments for all 5 tables (SF-8 T007, D-7, R-insight-003, R-insight-004).
CREATE OR REPLACE FUNCTION "insight"."prevent_product_event_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'insight.product_event is append-only; UPDATE and DELETE are forbidden'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "trg_product_event_immutable"
  BEFORE UPDATE OR DELETE ON "insight"."product_event"
  FOR EACH ROW
  EXECUTE FUNCTION "insight"."prevent_product_event_mutation"();
--> statement-breakpoint
ALTER TABLE "insight"."usage_daily_rollup" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "insight"."usage_daily_rollup" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "usage_daily_rollup_org_isolation" ON "insight"."usage_daily_rollup"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "insight"."hours_baseline" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "insight"."hours_baseline" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "hours_baseline_org_isolation" ON "insight"."hours_baseline"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "insight"."product_event" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "insight"."product_event" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "product_event_org_isolation" ON "insight"."product_event"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "insight"."usage_daily_rollup" IS '客户侧使用洞察每日汇总表（强制组织 RLS，独立于 OTel 运维表）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."id" IS '每日汇总记录标识，带 udr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."team_id" IS '归属团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."project_id" IS '归属项目标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."metric_date" IS '汇总日期（YYYY-MM-DD）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."completed_work_count" IS '当日完成工作数量';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."system_completed_count" IS '系统自主完成且未经人工接管、未进入需人工处理的工作数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."total_closed_work_count" IS '当日进入终态的工作总数（完成、需人工处理或失败）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."needs_human_count" IS '当日进入需人工处理状态的工作数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."human_takeover_count" IS '当日发生人工接管的工作数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."merged_pr_count" IS '当日合并 PR 数量';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."spec_confirmed_count" IS '当日规格确认次数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."spec_modified_after_confirm_count" IS '规格确认后被修改的次数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."estimated_saved_hours" IS '按组织「工作类型 × 规模」基线累加的估算节省工时';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."team_api_cost_usd" IS '当日团队 API 费用（美元，不含个人订阅）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."personal_subscription_calls" IS '当日个人订阅调用次数（单独统计，绝不折算金额）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."active_member_count" IS '当日活跃成员人数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."active_member_ids" IS '当日活跃成员标识列表 JSONB（用于跨日去重）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."entry_channel_counts" IS '当日各发起入口计数分布 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."work_type_counts" IS '当日各工作类型计数分布 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."gate_response_samples" IS '当日按角色与关卡类型记录的关卡响应时长样本列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."attribution_entries" IS '当日按团队/项目/仓库/触发人/工单维度的产出归因明细 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."usage_daily_rollup"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "insight"."hours_baseline" IS '组织可配置的「工作类型 × 规模」估算工时基线表（启用强制组织 RLS）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."hours_baseline"."id" IS '基线记录标识，带 hbl_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."hours_baseline"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."hours_baseline"."work_type" IS '工作类型（feature | bug | maintenance | exploration）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."hours_baseline"."work_scale" IS '工作规模（xs | s | m | l | xl）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."hours_baseline"."baseline_hours" IS '该类型与规模对应的单工作估算节省工时';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."hours_baseline"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."hours_baseline"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."hours_baseline"."created_by" IS '创建或更新者标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."hours_baseline"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "insight"."product_event" IS '内部产品分析只追加事件表（仅存白名单标识/枚举/数值/时间，严禁任何自由文本，保留 90 天）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."id" IS '产品事件标识，带 pev_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."event_name" IS '白名单产品事件名枚举';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."actor_id" IS '触发成员或服务账号标识（带前缀 ULID）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."team_id" IS '关联团队标识（tem_ 前缀 ULID）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."work_id" IS '关联工作标识（wrk_ 前缀 ULID）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."channel" IS '触发入口渠道枚举';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."work_type" IS '关联工作类型枚举';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."work_scale" IS '关联工作规模枚举';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."role_code" IS '触发人角色枚举';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."result_code" IS '事件结果状态枚举';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."duration_ms" IS '可选耗时数值（毫秒）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."token_count" IS '可选令牌计数数值';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."numeric_value" IS '可选通用非负数值指标';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."occurred_at" IS '事件发生时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."created_at" IS '入库时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."product_event"."created_by" IS '写入主体标识';
--> statement-breakpoint
COMMENT ON TABLE "insight"."telemetry_config" IS '平台级三级别产品遥测配置表（platformLevel 无 org_id，默认级别 0 零外连）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."id" IS '配置记录标识，带 tlc_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."config_key" IS '平台配置键（默认 default）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."level" IS '产品遥测级别（0 关闭 | 1 每周汇总 | 2 伪名化事件）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."endpoint" IS '只读产品遥测接收端点（固定 https://telemetry.fasrun.dev）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."data_agreement_ref" IS '级别 2 启用前必须登记的数据协议编号';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."data_agreement_signed_at" IS '数据协议登记时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."hmac_key_ref" IS '部署私有 HMAC 伪名化密钥引用标识（绝不存明文密钥）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."deployment_mode" IS '部署模式（self_hosted 默认级别 0 | fasrun_team 本地采集验证）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."created_by" IS '配置维护人标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_config"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "insight"."telemetry_report" IS '平台级产品遥测报告预览与发送记录表（platformLevel 无 org_id；不可达丢弃不积压）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."id" IS '遥测报告记录标识，带 tlr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."level" IS '生成报告时的遥测级别（0 | 1 | 2）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."period_start" IS '统计周期起始时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."period_end" IS '统计周期结束时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."status" IS '报告状态（preview | sent | dropped_unreachable | skipped_disabled）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."endpoint" IS '只读目标端点地址';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."payload" IS '可预览的去文本化汇总或伪名化事件载荷 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."suppressed_group_count" IS '级别 1 因成员数不足 5 人而被剔除的分组数量';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."event_count" IS '级别 2 伪名化事件条数';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."sent_at" IS '实际发送成功时间（UTC，失败或预览为空）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."error_code" IS '端点不可达或发送失败错误码（记录后丢弃不积压）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."created_by" IS '触发者标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_report"."version" IS '乐观锁版本号';
