-- Row-level security (ENABLE + FORCE) and full Chinese comments for risk-graded merge tables (SF-9 T004, D-4, R-orchestration-012).
ALTER TABLE "orchestration"."merge_auto_rule" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."merge_auto_rule" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "merge_auto_rule_org_isolation" ON "orchestration"."merge_auto_rule"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "orchestration"."merge_risk_assessment" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."merge_risk_assessment" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "merge_risk_assessment_org_isolation" ON "orchestration"."merge_risk_assessment"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."merge_auto_rule" IS '风险分级自动合并规则表：支持组织/团队两级配置，默认观察模式，团队不可突破组织阈值或禁用上限';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."id" IS '合并规则标识，带 mar_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."scope_type" IS '规则作用域（organization | team）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."scope_ref_id" IS '规则归属的组织或团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."name" IS '规则名称（写入放行说明与审计）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."rule_version" IS '规则版本号（写入放行说明与审计）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."mode" IS '运行模式（observe 观察默认 | auto 自动 | disabled 禁用）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."max_risk_score" IS '允许自动放行的最大风险分阈值（0-100，严格小于阈值才放行）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."extra_high_risk_paths" IS '在 Fasfile 之外追加的高风险路径匹配列表（JSON 数组）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."org_max_threshold" IS '组织级允许的团队最高风险阈值上限（仅 organization 级使用）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_auto_rule"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."merge_risk_assessment" IS 'PR 风险分级合并评估记录表：记录确定性下限、AI 只增不减补充分、五类强人工拦截原因、放行说明与回退缺陷追踪';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."id" IS '评估记录标识，带 mra_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."work_id" IS '关联工作标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."team_id" IS '所属团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."rule_id" IS '命中的合并规则标识（mar_，可选）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."rule_name" IS '评估所用规则名称快照';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."rule_version" IS '评估所用规则版本快照';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."repo" IS '代码仓库（owner/repo）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."pull_number" IS 'PR 编号';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."pr_kind" IS 'PR 类型（code | spec），规格 PR 永远强制人工审批';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."deterministic_floor" IS '确定性信号计算的风险分下限（0-100）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."ai_delta" IS 'AI 评审补充分（严格 >= 0，不可调低下限）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."ai_blocking_issues" IS 'AI 评审发现的严重阻断问题数';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."counts_as_human_approval" IS 'AI 评审是否计为人工批准（数据库硬约束恒为 false）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."final_score" IS '最终风险分（min(100, deterministic_floor + ai_delta)，恒 >= 下限）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."matched_high_risk_paths" IS '命中的高风险路径清单（JSON 数组）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."matched_review_rule_ids" IS '命中的 Fasfile 专门评审规则标识列表（JSON 数组）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."signals" IS '确定性风险信号分项明细（JSON 对象）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."decision" IS '评估决策（observed_candidate | auto_approved | manual_required | blocked_by_ai）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."mandatory_manual_reasons" IS '触发强制人工拦截的原因编码列表（JSON 数组）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."approval_comment" IS '自动放行时写入 PR 的平台账号批准说明';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."enqueued_merge_queue" IS '是否已由平台账号加入合并队列';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."reverted" IS '后续是否发生回退（供观察模式可靠性统计）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."linked_defect_id" IS '后续关联的缺陷工单标识（供观察模式可靠性统计）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."merge_risk_assessment"."version" IS '乐观锁版本号';
