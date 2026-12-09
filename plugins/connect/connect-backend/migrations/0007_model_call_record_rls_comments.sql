-- Row-level security (ENABLE + FORCE) and comments for connect.model_call_record (SF-6 T006, D-7, R-connect-005).
ALTER TABLE "connect"."model_call_record" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."model_call_record" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "model_call_record_org_isolation" ON "connect"."model_call_record"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "connect"."model_call_record" IS '模型网关调用与短时项目密钥用量记录表：记录按次签发的限定模型短时密钥标识、吊销时间与回写的 Token 和估算费用（绝不存储密钥明文）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."id" IS '模型调用记录标识，带 mcr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."work_id" IS '关联工作标识（wrk_）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."execution_run_id" IS '关联执行记录标识（run_）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."call_mode" IS '调用方式（personal_subscription | team_api）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."provider" IS '模型厂商标识（如 anthropic | openai | google）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."model" IS '目标模型名称';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."scoped_key_id" IS '模型网关签发的短时项目密钥标识（仅存 ID，绝不存密钥原文）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."prompt_tokens" IS '输入提示词累计 Token 数';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."completion_tokens" IS '输出补全累计 Token 数';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."estimated_cost_cents" IS '本次调用估算费用（美分）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."status" IS '记录状态（active | completed | revoked | rejected）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."revoked_at" IS '短时项目密钥吊销时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."model_call_record"."version" IS '乐观锁版本号';
