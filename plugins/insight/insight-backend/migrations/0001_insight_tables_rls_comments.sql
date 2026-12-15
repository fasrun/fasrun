-- Row-level security (ENABLE + FORCE) and full comments for insight telemetry tables (SF-7 T007, D-7, R-insight-002).
ALTER TABLE "insight"."trace_span" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "insight"."trace_span" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "trace_span_org_isolation" ON "insight"."trace_span"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "insight"."telemetry_log" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "insight"."telemetry_log" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "telemetry_log_org_isolation" ON "insight"."telemetry_log"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "insight"."metric_sample" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "insight"."metric_sample" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "metric_sample_org_isolation" ON "insight"."metric_sample"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "insight"."trace_span" IS '执行链路跨度索引表：持久化最小可观测集跨度与事件摘要，严禁存工单正文、源码与模型原文';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."id" IS '跨度记录标识，带 spn_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."trace_id" IS 'OpenTelemetry 32 位十六进制链路标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."span_id" IS 'OpenTelemetry 16 位十六进制跨度标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."parent_span_id" IS '父跨度标识（根跨度为空）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."name" IS '跨度名称（如 step.run:<stepId>、gate.wait:<kind>）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."kind" IS '跨度类型（step_run | gate_wait | model_call | workflow | internal）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."status" IS '跨度状态（ok | error | unset）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."work_id" IS '关联工作项标识（fasrun.work.id）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."execution_id" IS '关联执行记录标识（fasrun.execution.id）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."control_flow_version" IS '控制流版本号（fasrun.control_flow.version）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."step_id" IS '关联控制流步骤标识（fasrun.step.id）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."team_id" IS '归属团队标识（用于团队范围过滤）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."start_time_ms" IS '跨度开始时间戳（毫秒）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."end_time_ms" IS '跨度结束时间戳（毫秒）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."duration_ms" IS '跨度耗时（毫秒）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."attributes" IS '脱敏后的 OpenTelemetry 与 GenAI 语义属性 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."events" IS '跨度事件列表（数据引用读写与节点状态变化）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."trace_span"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "insight"."telemetry_log" IS '脱敏结构化遥测日志索引表：按链路与工作关联查询，严禁存明文密钥与原文';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."id" IS '日志记录标识，带 tlg_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."logged_at" IS '日志产生时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."level" IS '日志级别（debug | info | warn | error | fatal）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."component" IS '产生日志的宿主组件名';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."plugin" IS '产生日志的插件名';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."trace_id" IS '关联链路标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."span_id" IS '关联跨度标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."work_id" IS '关联工作项标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."execution_id" IS '关联执行记录标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."step_id" IS '关联步骤标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."team_id" IS '归属团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."message" IS '脱敏后的日志摘要消息';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."attributes" IS '脱敏后的结构化日志属性 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."created_at" IS '入库时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."telemetry_log"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "insight"."metric_sample" IS '遥测指标采样表：持久化人工关卡等待时长等核心可观测指标';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."id" IS '指标样本标识，带 mtr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."name" IS '指标名称（如 fasrun.gate.wait_duration）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."value" IS '指标数值';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."unit" IS '指标单位（默认 ms）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."recorded_at" IS '采样时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."work_id" IS '关联工作项标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."execution_id" IS '关联执行记录标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."team_id" IS '归属团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."attributes" IS '脱敏后的指标维度属性 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."created_at" IS '入库时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "insight"."metric_sample"."version" IS '乐观锁版本号';
