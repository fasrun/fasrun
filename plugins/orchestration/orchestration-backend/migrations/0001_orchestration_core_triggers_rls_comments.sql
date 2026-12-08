-- Append-only triggers, row-level security (ENABLE + FORCE), and comments for orchestration core tables (SF-5 T011, D-12).
CREATE OR REPLACE FUNCTION "orchestration"."prevent_control_flow_version_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'orchestration.control_flow_version is append-only; UPDATE and DELETE are forbidden'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "trg_control_flow_version_immutable"
  BEFORE UPDATE OR DELETE ON "orchestration"."control_flow_version"
  FOR EACH ROW
  EXECUTE FUNCTION "orchestration"."prevent_control_flow_version_mutation"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "orchestration"."prevent_data_object_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'orchestration.data_object is append-only; UPDATE and DELETE are forbidden'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "trg_data_object_immutable"
  BEFORE UPDATE OR DELETE ON "orchestration"."data_object"
  FOR EACH ROW
  EXECUTE FUNCTION "orchestration"."prevent_data_object_mutation"();
--> statement-breakpoint
ALTER TABLE "orchestration"."work" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."work" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "work_org_isolation" ON "orchestration"."work"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "orchestration"."work_discussion_link" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."work_discussion_link" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "work_discussion_link_org_isolation" ON "orchestration"."work_discussion_link"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "orchestration"."control_flow_version" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."control_flow_version" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "control_flow_version_org_isolation" ON "orchestration"."control_flow_version"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "orchestration"."step_run" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."step_run" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "step_run_org_isolation" ON "orchestration"."step_run"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "orchestration"."data_object" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."data_object" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "data_object_org_isolation" ON "orchestration"."data_object"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."work" IS '工作主表：承载两层受理创建的工作生命周期、当前控制流版本、重规划计数与待人处理项';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."id" IS '工作标识，带 wrk_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."project_id" IS '所属项目标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."source_event_key" IS '组织内唯一触发事件幂等键，防止重复事件建重';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."title" IS '工作标题';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."status" IS '工作状态（pending | front_running | waiting_human_gate | executing | needs_human | completed | failed | cancelled）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."phase" IS '当前控制流段（front | execution）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."trigger_member_id" IS '发起工作的成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."authorization_record_id" IS '受理生成的不可变授权记录标识（auth_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."current_cfv_id" IS '当前生效的控制流版本标识（cfv_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."replan_count" IS '已触发的重新规划次数';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."max_replans" IS '允许的最大重新规划次数（默认 3，超过转 needs_human）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."pending_human_items" IS '待人处理事项列表 JSONB（如无后续 agent 步骤的晚到消息）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."work_discussion_link" IS '工作与外部讨论关联表：关联主讨论与上下文讨论';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work_discussion_link"."id" IS '关联记录标识，带 wdl_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work_discussion_link"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work_discussion_link"."work_id" IS '关联工作标识（wrk_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work_discussion_link"."discussion_id" IS '外部或统一讨论标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work_discussion_link"."role" IS '关联角色（primary | context）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work_discussion_link"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work_discussion_link"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work_discussion_link"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work_discussion_link"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."control_flow_version" IS '只追加控制流版本表：保存前段与执行段计划文档、校验结果与结构签名，触发器禁止 UPDATE 与 DELETE';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."id" IS '控制流版本标识，带 cfv_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."work_id" IS '所属工作标识（wrk_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."phase" IS '所属段（front | execution）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."version_number" IS '工作内单调递增版本号（从 1 开始）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."source" IS '计划来源（workflow | planner | cache）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."plan_document" IS '声明式计划文档 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."validation_ok" IS '五项确定性校验是否通过';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."validation_issues" IS '校验错误详情数组 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."structure_signature" IS '与步骤编号无关的计划结构 SHA-256 签名';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."change_reason" IS '该控制流版本的生成或重规划原因';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."control_flow_version"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."step_run" IS '步骤运行检查点表：记录步骤实现版本、定义哈希、幂等键、输入输出引用、元数据与关卡截止时间';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."id" IS '步骤运行标识，带 stp_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."work_id" IS '所属工作标识（wrk_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."cfv_id" IS '所属控制流版本标识（cfv_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."step_id" IS '计划内步骤编号';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."step_kind" IS '步骤类型（system | agent | human_gate）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."catalog_key" IS '步骤目录键';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."catalog_version" IS '步骤实现版本号（支撑排空式版本隔离）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."definition_hash" IS '步骤定义规范化哈希（用于重规划沿用与重算）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."idempotency_key" IS '步骤对外动作幂等键（<work>:<phase>:<step>:<defHash>）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."status" IS '步骤运行状态（pending | running | waiting_gate | completed | failed | blocked | skipped）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."input_refs" IS '输入数据引用映射 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."output_refs" IS '输出数据引用映射 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."metadata" IS '非确定性运行元数据 JSONB（时间戳、外部流水号等，不影响回放）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."deadline_at" IS '人工关卡持久化绝对截止时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."reminder_sent_at" IS '关卡到期首次提醒时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."escalated_at" IS '关卡二次到期升级时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."step_run"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."data_object" IS '只追加不可变数据对象表：以内容字节与规范标签联合哈希定版，触发器禁止 UPDATE 与 DELETE';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."id" IS '数据对象标识，带 dat_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."work_id" IS '关联工作标识（wrk_，可为空）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."data_ref" IS '不可变数据引用（ref://orchestration/<kind>/<id>@<sha256>）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."storage_key" IS '底层对象存储内容寻址键';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."source_label" IS '数据来源标签（如 github:issue、human:confirm、agent:step）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."trust" IS '可信度标签（untrusted | confirmed）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."is_excluded" IS '是否命中内容排除策略（true 时禁止外发至外部模型或无权渠道）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."read_scope" IS '允许读取该数据对象的渠道或范围列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."size_bytes" IS '对象字节长度';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."data_object"."created_by" IS '写入者标识';
