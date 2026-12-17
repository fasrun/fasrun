-- Row-level security (ENABLE + FORCE) and full Chinese comments for proactive work tables (SF-9 T003, D-3, R-orchestration-011).
ALTER TABLE "orchestration"."work" VALIDATE CONSTRAINT "ck_work_source";
--> statement-breakpoint
ALTER TABLE "orchestration"."proactive_policy" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."proactive_policy" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "proactive_policy_org_isolation" ON "orchestration"."proactive_policy"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "orchestration"."proactive_rule" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."proactive_rule" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "proactive_rule_org_isolation" ON "orchestration"."proactive_rule"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "orchestration"."proactive_observation" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."proactive_observation" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "proactive_observation_org_isolation" ON "orchestration"."proactive_observation"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."source" IS '工作来源（external_ticket | workbench | scheduled | drift_remediation | proactive）';
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."proactive_policy" IS '主动工作三级接收模式策略表：组织设定上限，团队只可收紧不可放宽，切至自动须组织管理员确认并记审计';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."id" IS '主动工作策略标识，带 prp_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."scope_type" IS '策略生效范围（organization | team）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."scope_ref_id" IS '策略归属的组织或团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."mode" IS '主动工作接收模式（off 关闭 | observe 观察默认 | auto 自动）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."org_admin_confirmed_by" IS '确认切换为自动模式的组织管理员标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."org_admin_confirmed_at" IS '组织管理员确认切换为自动模式的时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."audit_request_id" IS '关联模式变更审计请求标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_policy"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."proactive_rule" IS '团队主动工作规则表：定义外部事件来源、仓库通配符、标签与字段匹配条件及目标处理流程';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."id" IS '主动工作规则标识，带 prr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."team_id" IS '所属团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."project_id" IS '目标项目标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."name" IS '规则名称（团队内唯一）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."source_system" IS '外部事件来源系统（如 jira | github | feishu | alert）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."repo_pattern" IS '目标仓库通配符（如 xinghe/* 或 *）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."match_labels" IS '要求命中的工单/事件标签列表（JSON 数组）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."match_fields" IS '要求匹配的工单字段键值对（JSON 对象）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."process_template_id" IS '命中后默认采用的处理流程模板标识（可选）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."priority" IS '规则优先级（数值越大越优先命中）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."enabled" IS '规则是否启用';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."pre_authorized_by" IS '创建并预先授权该规则的管理员标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."pre_authorization_record_id" IS '规则关联的不可变预先授权记录标识（auth_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_rule"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."proactive_observation" IS '主动工作观察记录表：观察模式下记录命中规则的候选事件，供人工逐条转为工作或忽略';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."id" IS '观察记录标识，带 pro_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."team_id" IS '所属团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."rule_id" IS '命中的主动工作规则标识（prr_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."rule_name" IS '命中规则的名称快照';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."source_system" IS '外部事件来源系统';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."external_event_id" IS '外部事件唯一标识（组织内按来源去重）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."repo" IS '事件关联的代码仓库';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."title" IS '候选工作标题';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."predicted_process_template_id" IS '预计采用的处理流程模板标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."confidence" IS '初步研判置信度（high | medium | low）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."status" IS '观察记录处理状态（pending 待研判 | converted 已转为工作 | ignored 已忽略）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."decided_by" IS '执行转为工作或忽略的操作者标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."decided_at" IS '处理决定时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."decision_reason" IS '忽略或转换备注原因';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."converted_work_id" IS '转为工作后关联的工作标识（wrk_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."payload" IS '外部事件关键上下文快照（JSON 对象）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."proactive_observation"."version" IS '乐观锁版本号';
