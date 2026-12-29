ALTER TABLE identity.organization ADD COLUMN mail_subject text,
ADD COLUMN mail_sender_name text,
ADD COLUMN sms_binding_enabled boolean NOT NULL DEFAULT false,
ADD COLUMN sms_notifications_enabled boolean NOT NULL DEFAULT false,
ADD COLUMN sms_endpoint text,
ADD COLUMN sms_token_envelope jsonb,
ADD COLUMN watermark jsonb,
ADD COLUMN member_security jsonb,
ADD COLUMN account_providers jsonb;
--> statement-breakpoint
ALTER TABLE identity.member ADD COLUMN supervisor_member_id text;
--> statement-breakpoint
ALTER TABLE identity.member ADD CONSTRAINT fk_member_manager FOREIGN KEY (supervisor_member_id) REFERENCES identity.member(id) ON DELETE RESTRICT NOT VALID,
 ADD CONSTRAINT ck_member_manager CHECK (supervisor_member_id <> id) NOT VALID;
--> statement-breakpoint
COMMENT ON COLUMN identity.member.supervisor_member_id IS '组织内直属上级成员';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.mail_subject IS '通知邮件主题前缀';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.mail_sender_name IS '通知邮件发件人名称';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.sms_binding_enabled IS '手机号绑定服务配置';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.sms_notifications_enabled IS '短信通知配置';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.sms_endpoint IS '短信渠道地址';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.sms_token_envelope IS '短信渠道令牌密文';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.watermark IS '水印内容与不透明度';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.member_security IS '组织成员安全设置';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.account_providers IS '组织账号集成与通知开关';
