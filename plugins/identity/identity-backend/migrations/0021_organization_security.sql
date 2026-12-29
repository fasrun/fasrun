ALTER TABLE identity.organization ADD COLUMN member_pat_days integer,
 ADD COLUMN notification_mail_enabled boolean NOT NULL DEFAULT true,
 ADD COLUMN sms_signature text, ADD COLUMN sms_template_id text,
 ADD COLUMN watermark_enabled boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE identity.organization
 ADD CONSTRAINT ck_organization_sms_signature CHECK (char_length(sms_signature) BETWEEN 1 AND 40) NOT VALID,
 ADD CONSTRAINT ck_organization_sms_template CHECK (char_length(sms_template_id) BETWEEN 1 AND 100) NOT VALID,
 ADD CONSTRAINT ck_organization_member_pat_days CHECK (member_pat_days BETWEEN 1 AND 90) NOT VALID;
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.member_pat_days IS '成员个人令牌有效天数上限，空值沿用平台上限，取两者较小值';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.watermark_enabled IS '组织工作台是否显示当前成员身份水印';
--> statement-breakpoint
COMMENT ON COLUMN identity.role_assignment.role_code IS '内置角色代码，组织审计员仅在所属组织生效';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.notification_mail_enabled IS '是否允许发送非强制工作通知邮件';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.sms_signature IS '待接入短信渠道的签名草稿';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.sms_template_id IS '待接入短信渠道的模板编号草稿';
