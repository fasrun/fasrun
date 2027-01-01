CREATE TABLE "entry"."notification_routing_policy" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"scope_ref" text NOT NULL,
    "settings" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_notification_routing_policy" PRIMARY KEY("id"),
	CONSTRAINT "ck_notification_routing_policy_id" CHECK ("entry"."notification_routing_policy"."id" ~ '^nrp_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_notification_routing_policy_org_id" CHECK ("entry"."notification_routing_policy"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_notification_routing_policy_version_positive" CHECK ("entry"."notification_routing_policy"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_notification_routing_policy_org_scope" ON "entry"."notification_routing_policy" USING btree ("org_id","scope_ref");
--> statement-breakpoint
ALTER TABLE "entry"."notification_routing_policy" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."notification_routing_policy" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY notification_routing_policy_org_isolation ON "entry"."notification_routing_policy"
 USING (org_id = current_setting('fasrun.org_id', true))
 WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "entry"."notification_routing_policy" IS '组织和团队通知渠道路由规则';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_routing_policy"."id" IS '记录编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_routing_policy"."org_id" IS '组织编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_routing_policy"."scope_ref" IS '组织或团队作用域编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_routing_policy"."settings" IS '渠道路由和静默策略';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_routing_policy"."created_at" IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_routing_policy"."updated_at" IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_routing_policy"."created_by" IS '创建人编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."notification_routing_policy"."version" IS '配置版本';
