CREATE TABLE "orchestration"."plan_cache" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"workflow_version" text NOT NULL,
	"spec_structure_hash" text NOT NULL,
	"env_template_version" text NOT NULL,
	"policy_version" text NOT NULL,
	"structure_signature" text NOT NULL,
	"plan_template" jsonb NOT NULL,
	"hit_count" integer DEFAULT 0 NOT NULL,
	"last_hit_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_plan_cache" PRIMARY KEY("id"),
	CONSTRAINT "ck_plan_cache_id" CHECK ("orchestration"."plan_cache"."id" ~ '^plc_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_plan_cache_org_id" CHECK ("orchestration"."plan_cache"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_plan_cache_workflow_version_length" CHECK (char_length("orchestration"."plan_cache"."workflow_version") >= 1 and char_length("orchestration"."plan_cache"."workflow_version") <= 64),
	CONSTRAINT "ck_plan_cache_spec_structure_hash_length" CHECK (char_length("orchestration"."plan_cache"."spec_structure_hash") >= 1 and char_length("orchestration"."plan_cache"."spec_structure_hash") <= 128),
	CONSTRAINT "ck_plan_cache_env_template_version_length" CHECK (char_length("orchestration"."plan_cache"."env_template_version") >= 1 and char_length("orchestration"."plan_cache"."env_template_version") <= 64),
	CONSTRAINT "ck_plan_cache_policy_version_length" CHECK (char_length("orchestration"."plan_cache"."policy_version") >= 1 and char_length("orchestration"."plan_cache"."policy_version") <= 64),
	CONSTRAINT "ck_plan_cache_structure_signature_length" CHECK (char_length("orchestration"."plan_cache"."structure_signature") >= 1 and char_length("orchestration"."plan_cache"."structure_signature") <= 128),
	CONSTRAINT "ck_plan_cache_hit_count_nonneg" CHECK ("orchestration"."plan_cache"."hit_count" >= 0),
	CONSTRAINT "ck_plan_cache_version_positive" CHECK ("orchestration"."plan_cache"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_plan_cache_org_key" ON "orchestration"."plan_cache" USING btree ("org_id","workflow_version","spec_structure_hash","env_template_version","policy_version");
--> statement-breakpoint
CREATE INDEX "ix_plan_cache_org_signature" ON "orchestration"."plan_cache" USING btree ("org_id","structure_signature");
