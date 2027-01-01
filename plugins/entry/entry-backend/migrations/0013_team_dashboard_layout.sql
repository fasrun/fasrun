CREATE TABLE "entry"."team_dashboard_layout" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
    "layout" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_team_dashboard_layout" PRIMARY KEY("id"),
	CONSTRAINT "ck_team_dashboard_layout_id" CHECK ("entry"."team_dashboard_layout"."id" ~ '^tdl_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_team_dashboard_layout_org_id" CHECK ("entry"."team_dashboard_layout"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_team_dashboard_layout_version_positive" CHECK ("entry"."team_dashboard_layout"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_team_dashboard_layout_org_team" ON "entry"."team_dashboard_layout" USING btree ("org_id","team_id");
--> statement-breakpoint
ALTER TABLE "entry"."team_dashboard_layout" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."team_dashboard_layout" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY team_dashboard_layout_org_isolation ON "entry"."team_dashboard_layout"
 USING (org_id = current_setting('fasrun.org_id', true))
 WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "entry"."team_dashboard_layout" IS '按组织与团队隔离的工作台默认卡片布局';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_dashboard_layout"."id" IS '布局记录编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_dashboard_layout"."org_id" IS '组织编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_dashboard_layout"."team_id" IS '团队编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_dashboard_layout"."layout" IS '排序后的卡片标识与宽度';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_dashboard_layout"."created_at" IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_dashboard_layout"."updated_at" IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_dashboard_layout"."created_by" IS '创建人编号';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."team_dashboard_layout"."version" IS '配置版本';
