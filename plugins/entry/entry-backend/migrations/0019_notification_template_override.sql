SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
CREATE TABLE entry.notification_template_override (
 id TEXT NOT NULL CONSTRAINT pk_notification_template_override PRIMARY KEY CONSTRAINT ck_notification_template_override_id CHECK (id ~ '^nto_[0-9A-HJKMNP-TV-Z]{26}$'),
 org_id TEXT NOT NULL CONSTRAINT ck_notification_template_override_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
 channel TEXT NOT NULL CONSTRAINT ck_nto_channel CHECK (channel IN ('email','feishu')),
 scenario TEXT NOT NULL CONSTRAINT ck_nto_scenario CHECK (char_length(scenario) BETWEEN 1 AND 80),
 locale TEXT NOT NULL CONSTRAINT ck_nto_locale CHECK (locale IN ('zh-CN','zh-TW','en')),
 subject_template TEXT NOT NULL CONSTRAINT ck_nto_subject CHECK (char_length(subject_template) BETWEEN 1 AND 240),
 body_template TEXT NOT NULL CONSTRAINT ck_nto_body CHECK (char_length(body_template) BETWEEN 1 AND 4000),
 enabled BOOLEAN NOT NULL DEFAULT true,
 created_by TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1 CONSTRAINT ck_notification_template_override_version_positive CHECK (version >= 1),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CONSTRAINT uq_notification_template_override UNIQUE (org_id,channel,scenario,locale)
);
--> statement-breakpoint
ALTER TABLE entry.notification_template_override ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE entry.notification_template_override FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY notification_template_org ON entry.notification_template_override
 USING (org_id = current_setting('fasrun.org_id', true))
 WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE entry.notification_template_override IS '组织级邮件与飞书通知模板覆盖';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.id IS '模板编号';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.channel IS '通知渠道';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.scenario IS '通知场景';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.locale IS '语言';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.subject_template IS '标题模板';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.body_template IS '正文模板';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.enabled IS '是否启用';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.created_by IS '创建成员';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.version IS '版本';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN entry.notification_template_override.updated_at IS '修改时间';
