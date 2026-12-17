-- Mandatory org RLS policies and table/column comments for M5 knowledge tables (SF-9 T006, D-6).
ALTER TABLE "knowledge"."repo_code_map" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."repo_code_map" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_repo_code_map_org_isolation" ON "knowledge"."repo_code_map"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "knowledge"."context_source" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."context_source" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_context_source_org_isolation" ON "knowledge"."context_source"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "knowledge"."context_cache" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."context_cache" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_context_cache_org_isolation" ON "knowledge"."context_cache"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "knowledge"."retrospective" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."retrospective" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_retrospective_org_isolation" ON "knowledge"."retrospective"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "knowledge"."change_proposal" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."change_proposal" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_change_proposal_org_isolation" ON "knowledge"."change_proposal"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "knowledge"."repo_code_map" IS '仓库主干确定性代码地图版本表，按提交号增量更新且严格剔除内容排除路径，供执行环境加载与 MCP 按模块查询。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."id" IS '主键（rcm_ 前缀 ULID）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."org_id" IS '所属组织 ID（org_ 前缀），受强制 RLS 约束。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."repo" IS '仓库全名（如 owner/repo）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."branch" IS '主干分支名（默认 main）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."commit_sha" IS '代码地图对应的主干提交号。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."base_commit_sha" IS '增量更新所基于的上一提交号（全量构建时为 NULL）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."data_ref" IS '代码地图对应的不可变数据引用（ref://knowledge/code_map/...）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."map_document" IS '结构化代码地图 JSON（目录树、导出符号签名、引用图、构建测试命令与规格映射）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."excluded_patterns" IS '构建本次代码地图时生效的内容排除路径模式列表。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."file_count" IS '纳入代码地图的源文件数量（不含排除路径）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."symbol_count" IS '提取的导出符号总数。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."created_at" IS '创建时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."updated_at" IS '最后更新时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."created_by" IS '触发构建的主体标识。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_code_map"."version" IS '乐观锁版本号。';
--> statement-breakpoint
COMMENT ON TABLE "knowledge"."context_source" IS '只读外部上下文源配置表（服务目录与线上诊断数据源），凭据仅存接入网关，诊断源强制只读。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."id" IS '主键（cxs_ 前缀 ULID）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."org_id" IS '所属组织 ID（org_ 前缀），受强制 RLS 约束。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."name" IS '组织内唯一的外部上下文源名称。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."source_kind" IS '源类型：service_catalog、diagnostic_logs、diagnostic_config 或 diagnostic_errors。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."adapter_key" IS '外部上下文源扩展点适配器标识。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."endpoint_url" IS '外部上下文源只读查询端点 URL。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."integration_id" IS '关联的接入网关外部集成 ID（凭据仅存网关）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."read_only" IS '只读标记（诊断类数据源受 CHECK 约束恒为 true）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."cache_ttl_seconds" IS '按需查询缓存有效期（秒，5-86400）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."enabled" IS '是否启用该外部上下文源。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."config" IS '非敏感适配器配置 JSON。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."created_at" IS '创建时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."updated_at" IS '最后更新时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."created_by" IS '创建人标识。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_source"."version" IS '乐观锁版本号。';
--> statement-breakpoint
COMMENT ON TABLE "knowledge"."context_cache" IS '外部上下文源按需查询只读缓存表，全部标记 untrusted 并记录来源、抓取时间与内容排除剔除数。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."id" IS '主键（cxc_ 前缀 ULID）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."org_id" IS '所属组织 ID（org_ 前缀），受强制 RLS 约束。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."source_id" IS '关联的外部上下文源 ID（cxs_ 前缀）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."query_key" IS '标准化查询键（用于同源同查询短期缓存复用）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."data_ref" IS '不可变只读数据引用（带 untrusted 与来源/时间标签）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."source_label" IS '来源标签（如 context_source:diagnostic_logs:...）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."trust" IS '数据信任等级（恒为 untrusted）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."fetched_at" IS '外部系统抓取时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."expires_at" IS '缓存过期时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."payload_summary" IS '经内容排除过滤后的结构化查询结果摘要 JSON。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."excluded_count" IS '因命中内容排除规则被剔除的条目数量。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."created_at" IS '创建时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."updated_at" IS '最后更新时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."created_by" IS '查询主体标识。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."context_cache"."version" IS '乐观锁版本号。';
--> statement-breakpoint
COMMENT ON TABLE "knowledge"."retrospective" IS '工作归档复盘摘要表，记录续修原因、澄清问题、打回原因、各阶段耗时、反馈汇总与评测任务集候选标记。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."id" IS '主键（rtr_ 前缀 ULID）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."org_id" IS '所属组织 ID（org_ 前缀），受强制 RLS 约束。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."work_id" IS '关联的工作 ID（每项工作至多一条归档复盘摘要）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."repo" IS '工作所属仓库。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."work_title" IS '工作标题快照。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."repair_reasons" IS '执行期续修原因清单 JSON 数组。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."clarification_questions" IS '澄清期提出的问题清单 JSON 数组。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."rejection_reasons" IS '人工评审打回原因清单 JSON 数组。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."stage_durations_ms" IS '各阶段耗时（毫秒）JSON 对象。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."feedback_summary" IS '工作轻量反馈汇总 JSON。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."summary_markdown" IS '复盘摘要 Markdown 正文。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."eval_candidate" IS '是否被标记加入评测任务集（常用于被打回或需人处理工作）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."created_at" IS '创建时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."updated_at" IS '最后更新时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."created_by" IS '生成复盘的主体标识。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."retrospective"."version" IS '乐观锁版本号。';
--> statement-breakpoint
COMMENT ON TABLE "knowledge"."change_proposal" IS '知识变更提案表（处理流程参数或 Fasfile 修改建议），属于不可信 agent 产出，绝不自动生效，须人工确认或 PR 合并。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."id" IS '主键（kcp_ 前缀 ULID）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."org_id" IS '所属组织 ID（org_ 前缀），受强制 RLS 约束。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."retrospective_id" IS '来源复盘摘要 ID（可选，rtr_ 前缀）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."work_id" IS '来源工作 ID（可选）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."target_kind" IS '变更目标类型：process_template 或 fasfile。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."target_ref" IS '目标标识（处理流程 templateKey 或仓库名）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."title" IS '变更提案标题。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."rationale" IS '基于复盘数据的变更理由说明。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."proposed_payload" IS '提案参数或补丁内容 JSON。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."status" IS '提案状态：proposed、approved 或 rejected。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."trust" IS '数据信任等级（恒为 untrusted，未人工批准前绝不生效）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."reviewed_by" IS '审批/驳回该提案的人工评审人 ID。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."reviewed_at" IS '人工评审处理时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."review_note" IS '人工评审备注。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."applied_result" IS '批准后的生效记录 JSON（新流程模板版本 ID 或待审 Fasfile PR 草案）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."created_at" IS '创建时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."updated_at" IS '最后更新时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."created_by" IS '提交提案的主体标识。';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."change_proposal"."version" IS '乐观锁版本号。';
