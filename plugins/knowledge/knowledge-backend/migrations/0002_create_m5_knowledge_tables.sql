-- Create M5 knowledge tables: repo_code_map, context_source, context_cache, retrospective, change_proposal (SF-9 T006, D-6).
CREATE TABLE "knowledge"."repo_code_map" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "repo" text NOT NULL,
  "branch" text DEFAULT 'main' NOT NULL,
  "commit_sha" text NOT NULL,
  "base_commit_sha" text,
  "data_ref" text NOT NULL,
  "map_document" jsonb NOT NULL,
  "excluded_patterns" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "file_count" integer DEFAULT 0 NOT NULL,
  "symbol_count" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_repo_code_map" PRIMARY KEY ("id"),
  CONSTRAINT "ck_repo_code_map_id" CHECK ("id" ~ '^rcm_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_repo_code_map_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_repo_code_map_repo_length" CHECK (char_length("repo") >= 1 and char_length("repo") <= 256),
  CONSTRAINT "ck_repo_code_map_branch_length" CHECK (char_length("branch") >= 1 and char_length("branch") <= 128),
  CONSTRAINT "ck_repo_code_map_commit_sha_length" CHECK (char_length("commit_sha") >= 4 and char_length("commit_sha") <= 64),
  CONSTRAINT "ck_repo_code_map_file_count_nonneg" CHECK ("file_count" >= 0),
  CONSTRAINT "ck_repo_code_map_symbol_count_nonneg" CHECK ("symbol_count" >= 0),
  CONSTRAINT "ck_repo_code_map_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_repo_code_map_org_repo_branch_commit" ON "knowledge"."repo_code_map" USING btree ("org_id", "repo", "branch", "commit_sha");
--> statement-breakpoint
CREATE INDEX "ix_repo_code_map_org_repo_branch" ON "knowledge"."repo_code_map" USING btree ("org_id", "repo", "branch");
--> statement-breakpoint
CREATE TABLE "knowledge"."context_source" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "name" text NOT NULL,
  "source_kind" text NOT NULL,
  "adapter_key" text DEFAULT 'http-readonly' NOT NULL,
  "endpoint_url" text NOT NULL,
  "integration_id" text,
  "read_only" boolean DEFAULT true NOT NULL,
  "cache_ttl_seconds" integer DEFAULT 300 NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "config" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_context_source" PRIMARY KEY ("id"),
  CONSTRAINT "ck_context_source_id" CHECK ("id" ~ '^cxs_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_context_source_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_context_source_name_length" CHECK (char_length("name") >= 1 and char_length("name") <= 120),
  CONSTRAINT "ck_context_source_kind" CHECK ("source_kind" in ('service_catalog', 'diagnostic_logs', 'diagnostic_config', 'diagnostic_errors')),
  CONSTRAINT "ck_context_source_diagnostic_readonly" CHECK ("source_kind" = 'service_catalog' or "read_only" = true),
  CONSTRAINT "ck_context_source_endpoint_length" CHECK (char_length("endpoint_url") >= 8 and char_length("endpoint_url") <= 2048),
  CONSTRAINT "ck_context_source_ttl_range" CHECK ("cache_ttl_seconds" >= 5 and "cache_ttl_seconds" <= 86400),
  CONSTRAINT "ck_context_source_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_context_source_org_name" ON "knowledge"."context_source" USING btree ("org_id", "name");
--> statement-breakpoint
CREATE INDEX "ix_context_source_org_kind" ON "knowledge"."context_source" USING btree ("org_id", "source_kind");
--> statement-breakpoint
CREATE TABLE "knowledge"."context_cache" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "source_id" text NOT NULL,
  "query_key" text NOT NULL,
  "data_ref" text NOT NULL,
  "source_label" text NOT NULL,
  "trust" text DEFAULT 'untrusted' NOT NULL,
  "fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "payload_summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "excluded_count" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_context_cache" PRIMARY KEY ("id"),
  CONSTRAINT "fk_context_cache_source" FOREIGN KEY ("source_id") REFERENCES "knowledge"."context_source"("id"),
  CONSTRAINT "ck_context_cache_id" CHECK ("id" ~ '^cxc_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_context_cache_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_context_cache_source_id" CHECK ("source_id" ~ '^cxs_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_context_cache_trust" CHECK ("trust" = 'untrusted'),
  CONSTRAINT "ck_context_cache_excluded_nonneg" CHECK ("excluded_count" >= 0),
  CONSTRAINT "ck_context_cache_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_context_cache_org_source_query" ON "knowledge"."context_cache" USING btree ("org_id", "source_id", "query_key");
--> statement-breakpoint
CREATE INDEX "ix_context_cache_org_expires" ON "knowledge"."context_cache" USING btree ("org_id", "expires_at");
--> statement-breakpoint
CREATE TABLE "knowledge"."retrospective" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "work_id" text NOT NULL,
  "repo" text NOT NULL,
  "work_title" text NOT NULL,
  "repair_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "clarification_questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "rejection_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "stage_durations_ms" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "feedback_summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "summary_markdown" text NOT NULL,
  "eval_candidate" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_retrospective" PRIMARY KEY ("id"),
  CONSTRAINT "ck_retrospective_id" CHECK ("id" ~ '^rtr_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_retrospective_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_retrospective_work_id_length" CHECK (char_length("work_id") >= 1 and char_length("work_id") <= 128),
  CONSTRAINT "ck_retrospective_repo_length" CHECK (char_length("repo") >= 1 and char_length("repo") <= 256),
  CONSTRAINT "ck_retrospective_work_title_length" CHECK (char_length("work_title") >= 1 and char_length("work_title") <= 500),
  CONSTRAINT "ck_retrospective_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_retrospective_org_work" ON "knowledge"."retrospective" USING btree ("org_id", "work_id");
--> statement-breakpoint
CREATE INDEX "ix_retrospective_org_created" ON "knowledge"."retrospective" USING btree ("org_id", "created_at");
--> statement-breakpoint
CREATE TABLE "knowledge"."change_proposal" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "retrospective_id" text,
  "work_id" text,
  "target_kind" text NOT NULL,
  "target_ref" text NOT NULL,
  "title" text NOT NULL,
  "rationale" text NOT NULL,
  "proposed_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "status" text DEFAULT 'proposed' NOT NULL,
  "trust" text DEFAULT 'untrusted' NOT NULL,
  "reviewed_by" text,
  "reviewed_at" timestamp with time zone,
  "review_note" text,
  "applied_result" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_knowledge_change_proposal" PRIMARY KEY ("id"),
  CONSTRAINT "fk_change_proposal_retrospective" FOREIGN KEY ("retrospective_id") REFERENCES "knowledge"."retrospective"("id"),
  CONSTRAINT "ck_change_proposal_id" CHECK ("id" ~ '^kcp_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_change_proposal_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_change_proposal_target_kind" CHECK ("target_kind" in ('process_template', 'fasfile')),
  CONSTRAINT "ck_change_proposal_status" CHECK ("status" in ('proposed', 'approved', 'rejected')),
  CONSTRAINT "ck_change_proposal_trust" CHECK ("trust" = 'untrusted'),
  CONSTRAINT "ck_change_proposal_title_length" CHECK (char_length("title") >= 1 and char_length("title") <= 200),
  CONSTRAINT "ck_change_proposal_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_change_proposal_org_status" ON "knowledge"."change_proposal" USING btree ("org_id", "status");
