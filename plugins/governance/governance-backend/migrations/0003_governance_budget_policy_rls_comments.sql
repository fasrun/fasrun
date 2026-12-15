-- Row-level security (ENABLE + FORCE) and full table/column comments for M4 governance budget & security policy tables (SF-8 T001, D-1).
ALTER TABLE "governance"."budget_policy" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "governance"."budget_policy" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "budget_policy_org_isolation" ON "governance"."budget_policy"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "governance"."budget_release" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "governance"."budget_release" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "budget_release_org_isolation" ON "governance"."budget_release"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "governance"."security_policy" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "governance"."security_policy" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "security_policy_org_isolation" ON "governance"."security_policy"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "governance"."security_policy_proposal" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "governance"."security_policy_proposal" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "security_policy_proposal_org_isolation" ON "governance"."security_policy_proposal"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "governance"."budget_policy" IS '分层预算策略表：按组织、团队、项目、个人逐级设定团队 API 月度预算上限与告警/降级策略';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."id" IS '预算策略标识，带 bdg_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."scope_type" IS '预算层级（organization / team / project / member）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."scope_ref_id" IS '预算归属范围对象标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."parent_policy_id" IS '上级预算策略标识（下级额度不得超过上级）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."currency" IS '计价币种代码（默认 USD）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."monthly_limit" IS '月度团队 API 预算上限（numeric(18,6)，不含个人订阅）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."mode" IS '超限控制模式（warn_only / hard_limit）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."warn_threshold_pct" IS '告警阈值百分比（1-100）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."hard_threshold_pct" IS '强制上限阈值百分比（1-100）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."downgrade_model_profile" IS '触发强制上限时自动降级的低成本模型配置名';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."created_by" IS '创建主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_policy"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "governance"."budget_release" IS '超预算执行放行审批表：记录不允许降级执行经 budget.release 放行或拒绝的结果';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."id" IS '预算放行记录标识，带 brl_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."work_id" IS '关联工作标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."execution_id" IS '关联执行标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."budget_policy_id" IS '触发拦截的预算策略标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."requested_by" IS '发起执行请求的主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."approved_by" IS '审批放行或拒绝的团队负责人/预算管理员标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."status" IS '放行状态（pending / approved / rejected）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."reason" IS '审批说明或拒绝理由';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."created_by" IS '创建主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."budget_release"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "governance"."security_policy" IS '已确认生效的安全策略表：覆盖内容排除、模型厂商、MCP 工具与网络出站，强制提出人与确认人分离';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."id" IS '安全策略标识，带 pol_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."category" IS '策略类别（content_exclusion / model_provider / mcp_tool / network_egress）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."scope_type" IS '生效范围类型（organization / team / project）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."scope_ref_id" IS '生效范围对象标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."name" IS '策略名称';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."rule_payload" IS '由契约定义的策略规则 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."status" IS '策略状态（active / superseded）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."proposed_by" IS '策略提出人标识（须与确认人不同）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."confirmed_by" IS '策略确认安全管理员标识（须与提出人不同）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."confirmed_at" IS '双重确认生效时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."created_by" IS '创建主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "governance"."security_policy_proposal" IS '安全策略变更提案表：记录待双重确认的安全策略变更请求及审批结果';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."id" IS '策略提案标识，带 prp_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."target_policy_id" IS '若为更新既有策略，指向原安全策略标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."category" IS '策略类别（content_exclusion / model_provider / mcp_tool / network_egress）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."scope_type" IS '生效范围类型（organization / team / project）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."scope_ref_id" IS '生效范围对象标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."name" IS '策略名称';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."rule_payload" IS '提议的策略规则 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."status" IS '提案状态（proposed / confirmed / rejected）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."proposed_by" IS '提出人标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."confirmed_by" IS '确认或拒绝人标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."confirmed_at" IS '确认或拒绝时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."decision_reason" IS '确认或拒绝说明';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."created_by" IS '创建主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "governance"."security_policy_proposal"."version" IS '乐观锁版本号';
