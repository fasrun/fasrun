-- Row-level security (ENABLE + FORCE) and comments for connect.external_integration and connect.integration_secret (SF-5 T007, D-7).
ALTER TABLE "connect"."external_integration" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."external_integration" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "external_integration_org_isolation" ON "connect"."external_integration"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "connect"."integration_secret" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."integration_secret" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "integration_secret_org_isolation" ON "connect"."integration_secret"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "connect"."external_integration" IS '外部系统接入配置表：记录 GitHub 等外部系统接入类别、生效范围、非敏感配置与健康状态';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."id" IS '外部接入标识，带 int_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."provider" IS '外部系统类别（github | gitlab | jira）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."name" IS '组织内唯一接入名称';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."scope" IS '接入生效范围列表 JSONB（仓库或组织范围）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."config" IS '非敏感接入配置 JSONB（如 appId、installationId，不含私钥与密钥）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."health_status" IS '接入健康状态（healthy | degraded | disabled | unknown）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."disabled_at" IS '停用时间（UTC），为空表示启用中';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "connect"."integration_secret" IS '外部系统信封加密凭据表：仅存放由接入网关本地以 AES-256-GCM 加密的密文信封与加密数据密钥，绝不存储明文与主密钥';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."id" IS '凭据信封标识，带 sec_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."integration_id" IS '关联外部接入标识（int_）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."secret_kind" IS '凭据种类（private_key | webhook_secret | access_token）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."master_key_id" IS '加密该 DEK 所用网关主密钥版本标识（支持密钥轮换）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."encrypted_dek" IS '经网关主密钥 AES-256-GCM 封装后的 256 位数据加密密钥（base64）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."dek_iv" IS '封装 DEK 所用 96 位随机初始化向量（base64）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."dek_auth_tag" IS '封装 DEK 的 AES-GCM 认证标签（base64）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."ciphertext" IS '经独立 DEK 以 AES-256-GCM 加密后的凭据密文（base64）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."iv" IS '加密凭据正文所用 96 位随机初始化向量（base64）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."auth_tag" IS '凭据密文的 AES-GCM 认证标签（base64）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."key_fingerprint" IS '凭据安全指纹摘要（sha256 前缀，不可逆）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."created_by" IS '写入者标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."integration_secret"."version" IS '乐观锁版本号';
