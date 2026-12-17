-- Mandatory org RLS policies and table/column comments for connect.webhook_subscription and connect.webhook_delivery (SF-9 T005, D-5).
ALTER TABLE "connect"."webhook_subscription" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."webhook_subscription" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_webhook_subscription_org_isolation" ON "connect"."webhook_subscription"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "connect"."webhook_delivery" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."webhook_delivery" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_webhook_delivery_org_isolation" ON "connect"."webhook_delivery"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "connect"."webhook_subscription" IS '外部事件 Webhook 订阅配置表，签名密钥仅以 AES-256-GCM 信封密文落库，供接入网关解密签名推送 CloudEvents 1.0 事件。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."id" IS '主键（whs_ 前缀 ULID）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."org_id" IS '所属组织 ID（org_ 前缀），受强制 RLS 约束。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."name" IS '组织内唯一的外部 Webhook 订阅名称。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."target_url" IS '接收 CloudEvents 1.0 推送的目标 Webhook URL。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."event_types" IS '订阅的 CloudEvents 事件类型 JSON 数组（支持精确匹配或通配符 *）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."enabled" IS '订阅是否处于启用状态。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."secret_master_key_id" IS '用于加密签名密钥 DEK 的接入网关主密钥版本标识。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."secret_encrypted_dek" IS 'Base64 编码的加密数据密钥（DEK）密文。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."secret_dek_iv" IS 'Base64 编码的 DEK 加密随机向量（IV）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."secret_dek_auth_tag" IS 'Base64 编码的 DEK AES-GCM 认证标签。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."secret_ciphertext" IS 'Base64 编码的 Webhook HMAC 签名密钥密文。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."secret_iv" IS 'Base64 编码的签名密钥加密随机向量（IV）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."secret_auth_tag" IS 'Base64 编码的签名密钥 AES-GCM 认证标签。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."secret_fingerprint" IS '签名密钥的不可逆 SHA-256 指纹前缀，供界面和审计展示。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."max_attempts" IS '投递失败时的最大重试次数上限（1-20）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."initial_backoff_ms" IS '指数退避初始等待毫秒数（10-60000）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."disabled_at" IS '订阅停用时间（UTC），启用时为 NULL。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."created_at" IS '创建时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."updated_at" IS '最后更新时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."created_by" IS '创建人或服务账号标识。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_subscription"."version" IS '乐观锁版本号。';
--> statement-breakpoint
COMMENT ON TABLE "connect"."webhook_delivery" IS 'CloudEvents 1.0 外部 Webhook 持久化投递与指数退避重试追踪表，支持稳定事件 ID 去重与至少投递一次语义。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."id" IS '主键（whd_ 前缀 ULID）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."org_id" IS '所属组织 ID（org_ 前缀），受强制 RLS 约束。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."subscription_id" IS '关联的外部 Webhook 订阅 ID（whs_ 前缀）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."event_id" IS '稳定 CloudEvents 事件 ID，贯穿所有重试以便接收端幂等去重。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."event_type" IS 'CloudEvents 1.0 事件类型（如 dev.fasrun.work.status.changed）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."work_id" IS '关联的工作 ID（可选）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."cloudevent_payload" IS '完整的 CloudEvents 1.0 JSON 信封载荷。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."status" IS '投递状态：pending、retrying、delivered 或 failed。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."attempt_count" IS '已执行的投递尝试次数。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."max_attempts" IS '本次投递允许的最大尝试次数。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."last_status_code" IS '最近一次 HTTP 响应状态码（网络异常时为 NULL）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."last_error" IS '最近一次投递失败的错误摘要。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."next_attempt_at" IS '下一次退避重试计划时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."delivered_at" IS '投递成功确认时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."workflow_id" IS '关联的持久化重试工作流 ID（供 DBOS 或恢复器追踪）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."created_at" IS '创建时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."updated_at" IS '最后更新时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."created_by" IS '触发本次投递的执行主体标识。';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."webhook_delivery"."version" IS '乐观锁版本号。';
