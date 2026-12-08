-- Append-only trigger, row-level security (ENABLE + FORCE), and comments for environment core tables (SF-6 T001, D-1, R-environment-001).
CREATE OR REPLACE FUNCTION "environment"."prevent_node_cert_revocation_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'environment.node_certificate_revocation is append-only; UPDATE and DELETE are forbidden'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "trg_node_certificate_revocation_immutable"
  BEFORE UPDATE OR DELETE ON "environment"."node_certificate_revocation"
  FOR EACH ROW
  EXECUTE FUNCTION "environment"."prevent_node_cert_revocation_mutation"();
--> statement-breakpoint
ALTER TABLE "environment"."execution_env_template" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "environment"."execution_env_template" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "execution_env_template_org_isolation" ON "environment"."execution_env_template"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "environment"."execution_node" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "environment"."execution_node" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "execution_node_org_isolation" ON "environment"."execution_node"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "environment"."execution_run" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "environment"."execution_run" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "execution_run_org_isolation" ON "environment"."execution_run"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "environment"."node_certificate_revocation" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "environment"."node_certificate_revocation" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "node_certificate_revocation_org_isolation" ON "environment"."node_certificate_revocation"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "environment"."execution_env_template" IS '执行环境模板表：定义有序执行器链、调用方式偏好、标签约束、网络/工具/模型白名单、执行前后钩子与端到端验证配置';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."id" IS '执行环境模板标识，带 env_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."name" IS '组织内环境模板名称';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."template_version" IS '模板语义版本号';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."executor_chain" IS '有序执行器切换链 JSONB（如 claude-code -> codex -> agy）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."call_mode_preference" IS '调用方式偏好（personal_first | api_only）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."allow_api_fallback" IS '个人订阅额度耗尽时是否允许自动降级为团队 API';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."required_labels" IS '节点必须匹配的标签键值对 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."allowed_domains" IS '沙箱允许访问的外部域名白名单 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."allowed_tools" IS '允许执行器调用的工具白名单 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."allowed_models" IS '允许使用的模型白名单 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."pre_hooks" IS '执行前钩子配置列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."post_hooks" IS '执行后钩子配置列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."e2e_config" IS '端到端验证配置 JSONB（命令、测试账号引用与证据采集开关）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."timeout_seconds" IS '单次执行上限秒数（不含等待人工输入时段）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_env_template"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "environment"."execution_node" IS '执行节点登记表：记录 FASRUN-NODE-SVC 归属人、版本、已装执行器、启用调用方式、标签、并发与证书指纹';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."id" IS '执行节点标识，带 nod_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."owner_member_id" IS '节点归属成员标识（mem_），个人订阅仅可服务于归属成员本人工作';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."team_ids" IS '节点允许承接团队共享工作的团队标识列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."name" IS '执行节点显示名称';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."node_version" IS 'FASRUN-NODE-SVC 上报的语义版本号';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."status" IS '节点状态（online | offline | incompatible | revoked）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."executors" IS '节点已安装执行器清单与个人登录态标记 JSONB（不含凭据）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."enabled_call_modes" IS '节点启用的调用方式列表 JSONB（personal_subscription | team_api）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."personal_quota_cooldown_until" IS '个人订阅额度冷却截止时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."labels" IS '节点能力标签键值对 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."cached_repos" IS '节点本地已缓存的仓库标识列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."max_concurrency" IS '节点最大并发执行上限';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."active_runs" IS '节点当前运行中的执行数量';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."cert_fingerprint" IS '节点双向 TLS 客户端证书 SHA-256 指纹';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."cert_revoked_at" IS '节点证书吊销时间（UTC），非空则禁止继续接入与派发';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."last_seen_at" IS '最近一次收到心跳或消息的时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."created_at" IS '登记时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."created_by" IS '登记操作者标识';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "environment"."execution_run" IS '执行运行记录表：记录每次工作步骤派发到节点的尝试轮次、执行器、调用方式、排队原因、续传序号与产出引用';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."id" IS '执行记录标识，带 run_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."work_id" IS '关联工作标识（wrk_）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."step_run_id" IS '关联编排步骤运行标识（stp_）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."team_id" IS '归属团队标识，用于团队级并发限额统计';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."attempt_number" IS '同一工作下的逻辑尝试轮次（从 1 起算，基础设施重派不递增）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."executor_key" IS '本次执行选定的执行器标识（claude-code | codex | agy）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."call_mode" IS '本次执行采用的调用方式（personal_subscription | team_api）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."node_id" IS '承接本次执行的节点标识（nod_），排队中可为空';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."branch_name" IS '执行使用的专用工作分支名（fasrun/<workId>/attempt-<n>）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."status" IS '执行状态（queued | preparing | running | waiting_input | completed | failed | cancelled | taken_over）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."queue_reason" IS '排队原因（no_online_node | concurrency_full | quota_exhausted | budget_hold | no_matching_labels）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."infra_retry_count" IS '基础设施故障触发的自动重派次数（上限 3 次）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."active_elapsed_ms" IS '累计有效执行毫秒数（不含 waiting_input 等待人工时段）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."last_seq_acked" IS '节点流上最近一次确认处理的单调消息序号';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."agent_identity_id" IS '本次执行签发的短期 Agent 身份标识（agt_）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."model_key_id" IS '本次执行签发的模型网关短时项目密钥标识';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."usage_summary" IS '执行器上报的 Token 与成本用量摘要 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."output_data_ref" IS '执行摘要与日志数据对象引用标识';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."evidence_refs" IS '端到端验证截图与录屏数据对象引用列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."started_at" IS '实际开始执行时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."finished_at" IS '执行结束时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_run"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "environment"."node_certificate_revocation" IS '只追加节点证书吊销表：记录节点 mTLS 证书吊销凭据与原因，触发器禁止 UPDATE 与 DELETE';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."node_certificate_revocation"."id" IS '证书吊销记录标识，带 ncr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."node_certificate_revocation"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."node_certificate_revocation"."node_id" IS '被吊销证书所属节点标识（nod_）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."node_certificate_revocation"."cert_fingerprint" IS '被吊销的客户端证书 SHA-256 指纹';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."node_certificate_revocation"."reason" IS '吊销原因说明';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."node_certificate_revocation"."revoked_by" IS '执行吊销的操作者标识';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."node_certificate_revocation"."created_at" IS '吊销记录写入时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "environment"."node_certificate_revocation"."created_by" IS '写入者标识';
