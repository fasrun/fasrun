-- Create knowledge schema tables: process_template, spec_template, org_guideline, fasfile_cache, repo_setting (SF-8 T006, D-6, R-knowledge-001).
CREATE SCHEMA IF NOT EXISTS "knowledge";
--> statement-breakpoint
CREATE TABLE "knowledge"."process_template" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "template_key" text NOT NULL,
  "template_version" integer DEFAULT 1 NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "applicable_work_types" jsonb DEFAULT '["feature"]'::jsonb NOT NULL,
  "front_phase_definition" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "gate_timeout_hours" integer DEFAULT 24 NOT NULL,
  "max_replans" integer DEFAULT 2 NOT NULL,
  "is_builtin_default" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_process_template" PRIMARY KEY("id"),
  CONSTRAINT "ck_process_template_id" CHECK ("id" ~ '^prc_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_process_template_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_process_template_key_length" CHECK (char_length("template_key") >= 2 and char_length("template_key") <= 80),
  CONSTRAINT "ck_process_template_name_length" CHECK (char_length("name") >= 1 and char_length("name") <= 120),
  CONSTRAINT "ck_process_template_ver_positive" CHECK ("template_version" >= 1),
  CONSTRAINT "ck_process_template_gate_timeout" CHECK ("gate_timeout_hours" >= 1 and "gate_timeout_hours" <= 720),
  CONSTRAINT "ck_process_template_max_replans" CHECK ("max_replans" >= 0 and "max_replans" <= 10),
  CONSTRAINT "ck_process_template_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_process_template_org_key_ver" ON "knowledge"."process_template" USING btree ("org_id","template_key","template_version");
--> statement-breakpoint
CREATE INDEX "ix_process_template_org_key" ON "knowledge"."process_template" USING btree ("org_id","template_key");
--> statement-breakpoint
CREATE TABLE "knowledge"."spec_template" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "layer" text NOT NULL,
  "template_version" integer DEFAULT 1 NOT NULL,
  "name" text NOT NULL,
  "sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "body_markdown" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_spec_template" PRIMARY KEY("id"),
  CONSTRAINT "ck_spec_template_id" CHECK ("id" ~ '^spt_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_spec_template_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_spec_template_layer" CHECK ("layer" in ('requirements', 'design', 'tasks')),
  CONSTRAINT "ck_spec_template_name_length" CHECK (char_length("name") >= 1 and char_length("name") <= 120),
  CONSTRAINT "ck_spec_template_ver_positive" CHECK ("template_version" >= 1),
  CONSTRAINT "ck_spec_template_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_spec_template_org_layer_ver" ON "knowledge"."spec_template" USING btree ("org_id","layer","template_version");
--> statement-breakpoint
CREATE INDEX "ix_spec_template_org_layer" ON "knowledge"."spec_template" USING btree ("org_id","layer");
--> statement-breakpoint
CREATE TABLE "knowledge"."org_guideline" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "category" text DEFAULT 'engineering' NOT NULL,
  "content_markdown" text NOT NULL,
  "team_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_org_guideline" PRIMARY KEY("id"),
  CONSTRAINT "ck_org_guideline_id" CHECK ("id" ~ '^ogl_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_org_guideline_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_org_guideline_slug_length" CHECK (char_length("slug") >= 2 and char_length("slug") <= 80),
  CONSTRAINT "ck_org_guideline_title_length" CHECK (char_length("title") >= 1 and char_length("title") <= 160),
  CONSTRAINT "ck_org_guideline_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_org_guideline_org_slug" ON "knowledge"."org_guideline" USING btree ("org_id","slug");
--> statement-breakpoint
CREATE INDEX "ix_org_guideline_org_category" ON "knowledge"."org_guideline" USING btree ("org_id","category");
--> statement-breakpoint
CREATE TABLE "knowledge"."fasfile_cache" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "repo" text NOT NULL,
  "branch" text DEFAULT 'main' NOT NULL,
  "commit_sha" text NOT NULL,
  "raw_content" text NOT NULL,
  "parsed_summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "source_url" text NOT NULL,
  "pr_review_url" text,
  "synced_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_fasfile_cache" PRIMARY KEY("id"),
  CONSTRAINT "ck_fasfile_cache_id" CHECK ("id" ~ '^ffc_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_fasfile_cache_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_fasfile_cache_repo_length" CHECK (char_length("repo") >= 1 and char_length("repo") <= 256),
  CONSTRAINT "ck_fasfile_cache_commit_sha_length" CHECK (char_length("commit_sha") >= 7 and char_length("commit_sha") <= 64),
  CONSTRAINT "ck_fasfile_cache_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_fasfile_cache_org_repo_sha" ON "knowledge"."fasfile_cache" USING btree ("org_id","repo","commit_sha");
--> statement-breakpoint
CREATE INDEX "ix_fasfile_cache_org_repo_synced" ON "knowledge"."fasfile_cache" USING btree ("org_id","repo","synced_at");
--> statement-breakpoint
CREATE TABLE "knowledge"."repo_setting" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "repo" text NOT NULL,
  "team_id" text,
  "default_process_template_id" text,
  "default_env_template_id" text,
  "autonomy_level" text DEFAULT 'L1' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_repo_setting" PRIMARY KEY("id"),
  CONSTRAINT "ck_repo_setting_id" CHECK ("id" ~ '^rps_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_repo_setting_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_repo_setting_repo_length" CHECK (char_length("repo") >= 1 and char_length("repo") <= 256),
  CONSTRAINT "ck_repo_setting_autonomy_level" CHECK ("autonomy_level" in ('L1', 'L2', 'L3')),
  CONSTRAINT "ck_repo_setting_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_repo_setting_org_repo" ON "knowledge"."repo_setting" USING btree ("org_id","repo");
