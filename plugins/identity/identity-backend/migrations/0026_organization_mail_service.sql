SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE identity.organization
  ADD COLUMN mail_config jsonb,
  ADD COLUMN mail_secret_envelope jsonb;
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.mail_config IS '组织独立邮件传输参数与脱敏测试回执，不含发信凭据';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.mail_secret_envelope IS '组织 SMTP 密码或 HTTP API 密钥加密信封，仅供本组织发信';
