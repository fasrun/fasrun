CREATE TABLE "entry"."assistant_persona_setting" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"scope_ref" text NOT NULL,
    "settings" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_assistant_persona_setting" PRIMARY KEY("id"),
	CONSTRAINT "ck_assistant_persona_setting_id" CHECK ("entry"."assistant_persona_setting"."id" ~ '^aps_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_assistant_persona_setting_org_id" CHECK ("entry"."assistant_persona_setting"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_assistant_persona_setting_version_positive" CHECK ("entry"."assistant_persona_setting"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_assistant_persona_setting_org_scope" ON "entry"."assistant_persona_setting" USING btree ("org_id","scope_ref");
--> statement-breakpoint
ALTER TABLE "entry"."assistant_persona_setting" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."assistant_persona_setting" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY assistant_persona_setting_org_isolation ON "entry"."assistant_persona_setting"
 USING (org_id = current_setting('fasrun.org_id', true))
 WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "entry"."assistant_persona_setting" IS '组织与团队专职助手设置';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_persona_setting"."id" IS '分身设置编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_persona_setting"."org_id" IS '组织编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_persona_setting"."scope_ref" IS '组织或团队作用域编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_persona_setting"."settings" IS '分身启用、模型或团队知识设置';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_persona_setting"."created_at" IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_persona_setting"."updated_at" IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_persona_setting"."created_by" IS '创建人编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_persona_setting"."version" IS '配置版本';
