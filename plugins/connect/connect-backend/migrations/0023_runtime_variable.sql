CREATE TABLE "connect"."runtime_variable" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
    "key" text NOT NULL,
    "kind" text NOT NULL,
    "allow_team_override" boolean NOT NULL,
    "value_text" text,
    "envelope" jsonb,
    "key_fingerprint" text,
    "description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "ck_runtime_variable_key" CHECK ("key" ~ '^[A-Z][A-Z0-9_]{1,63}$'),
    CONSTRAINT "ck_runtime_variable_kind" CHECK (("kind"='var' AND "value_text" IS NOT NULL AND "envelope" IS NULL AND "key_fingerprint" IS NULL) OR ("kind"='secret' AND "value_text" IS NULL AND "envelope" IS NOT NULL AND "key_fingerprint" IS NOT NULL)),
    CONSTRAINT "pk_runtime_variable" PRIMARY KEY("id"),
	CONSTRAINT "ck_runtime_variable_id" CHECK ("connect"."runtime_variable"."id" ~ '^var_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_runtime_variable_org_id" CHECK ("connect"."runtime_variable"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_runtime_variable_version_positive" CHECK ("connect"."runtime_variable"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_runtime_variable_org_scope" ON "connect"."runtime_variable" USING btree ("org_id","team_id","key");
--> statement-breakpoint
ALTER TABLE "connect"."runtime_variable" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."runtime_variable" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY runtime_variable_org_isolation ON "connect"."runtime_variable"
 USING (org_id = current_setting('fasrun.org_id', true))
 WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "connect"."runtime_variable" IS '组织和团队运行时变量与密钥';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."id" IS '记录编号';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."org_id" IS '组织编号';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."team_id" IS '团队编号，空串为组织级';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."key" IS '变量名';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."kind" IS '普通变量或密钥';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."allow_team_override" IS '是否允许团队覆写';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."value_text" IS '普通变量值';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."envelope" IS '密钥加密信封';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."key_fingerprint" IS '密钥摘要指纹';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."description" IS '用途说明';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."created_at" IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."updated_at" IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."created_by" IS '创建人编号';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."runtime_variable"."version" IS '配置版本';
