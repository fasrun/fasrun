CREATE TABLE "environment"."execution_env_template" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"template_version" text DEFAULT '1.0.0' NOT NULL,
	"executor_chain" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"call_mode_preference" text DEFAULT 'personal_first' NOT NULL,
	"allow_api_fallback" boolean DEFAULT true NOT NULL,
	"required_labels" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"allowed_domains" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"allowed_tools" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"allowed_models" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pre_hooks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"post_hooks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"e2e_config" jsonb,
	"timeout_seconds" integer DEFAULT 3600 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_execution_env_template" PRIMARY KEY("id"),
	CONSTRAINT "ck_execution_env_template_id" CHECK ("environment"."execution_env_template"."id" ~ '^env_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_execution_env_template_org_id" CHECK ("environment"."execution_env_template"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_execution_env_template_name_length" CHECK (char_length("environment"."execution_env_template"."name") >= 1 and char_length("environment"."execution_env_template"."name") <= 120),
	CONSTRAINT "ck_execution_env_template_tpl_version_length" CHECK (char_length("environment"."execution_env_template"."template_version") >= 1 and char_length("environment"."execution_env_template"."template_version") <= 40),
	CONSTRAINT "ck_execution_env_template_call_mode_pref" CHECK ("environment"."execution_env_template"."call_mode_preference" in ('personal_first', 'api_only')),
	CONSTRAINT "ck_execution_env_template_timeout_positive" CHECK ("environment"."execution_env_template"."timeout_seconds" >= 10),
	CONSTRAINT "ck_execution_env_template_version_positive" CHECK ("environment"."execution_env_template"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_execution_env_template_org_name_ver" ON "environment"."execution_env_template" USING btree ("org_id","name","template_version");
--> statement-breakpoint
CREATE INDEX "ix_execution_env_template_org" ON "environment"."execution_env_template" USING btree ("org_id");
--> statement-breakpoint
CREATE TABLE "environment"."execution_node" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"owner_member_id" text NOT NULL,
	"team_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"name" text NOT NULL,
	"node_version" text NOT NULL,
	"status" text DEFAULT 'online' NOT NULL,
	"executors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"enabled_call_modes" jsonb DEFAULT '["team_api"]'::jsonb NOT NULL,
	"personal_quota_cooldown_until" timestamp with time zone,
	"labels" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"cached_repos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"max_concurrency" integer DEFAULT 2 NOT NULL,
	"active_runs" integer DEFAULT 0 NOT NULL,
	"cert_fingerprint" text NOT NULL,
	"cert_revoked_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_execution_node" PRIMARY KEY("id"),
	CONSTRAINT "ck_execution_node_id" CHECK ("environment"."execution_node"."id" ~ '^nod_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_execution_node_org_id" CHECK ("environment"."execution_node"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_execution_node_owner_member_id" CHECK ("environment"."execution_node"."owner_member_id" ~ '^mem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_execution_node_name_length" CHECK (char_length("environment"."execution_node"."name") >= 1 and char_length("environment"."execution_node"."name") <= 120),
	CONSTRAINT "ck_execution_node_node_version_length" CHECK (char_length("environment"."execution_node"."node_version") >= 1 and char_length("environment"."execution_node"."node_version") <= 40),
	CONSTRAINT "ck_execution_node_status" CHECK ("environment"."execution_node"."status" in ('online', 'offline', 'incompatible', 'revoked')),
	CONSTRAINT "ck_execution_node_max_concurrency_positive" CHECK ("environment"."execution_node"."max_concurrency" >= 1),
	CONSTRAINT "ck_execution_node_active_runs_nonneg" CHECK ("environment"."execution_node"."active_runs" >= 0),
	CONSTRAINT "ck_execution_node_cert_fp_length" CHECK (char_length("environment"."execution_node"."cert_fingerprint") >= 16 and char_length("environment"."execution_node"."cert_fingerprint") <= 128),
	CONSTRAINT "ck_execution_node_version_positive" CHECK ("environment"."execution_node"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_execution_node_org_cert_fp" ON "environment"."execution_node" USING btree ("org_id","cert_fingerprint");
--> statement-breakpoint
CREATE INDEX "ix_execution_node_org_status" ON "environment"."execution_node" USING btree ("org_id","status");
--> statement-breakpoint
CREATE TABLE "environment"."execution_run" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text NOT NULL,
	"step_run_id" text NOT NULL,
	"team_id" text,
	"attempt_number" integer DEFAULT 1 NOT NULL,
	"executor_key" text NOT NULL,
	"call_mode" text DEFAULT 'team_api' NOT NULL,
	"node_id" text,
	"branch_name" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"queue_reason" text,
	"infra_retry_count" integer DEFAULT 0 NOT NULL,
	"active_elapsed_ms" integer DEFAULT 0 NOT NULL,
	"last_seq_acked" integer DEFAULT 0 NOT NULL,
	"agent_identity_id" text,
	"model_key_id" text,
	"usage_summary" jsonb,
	"output_data_ref" text,
	"evidence_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_execution_run" PRIMARY KEY("id"),
	CONSTRAINT "fk_execution_run_node" FOREIGN KEY ("node_id") REFERENCES "environment"."execution_node"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_execution_run_id" CHECK ("environment"."execution_run"."id" ~ '^run_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_execution_run_org_id" CHECK ("environment"."execution_run"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_execution_run_work_id" CHECK ("environment"."execution_run"."work_id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_execution_run_step_run_id" CHECK ("environment"."execution_run"."step_run_id" ~ '^stp_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_execution_run_attempt_positive" CHECK ("environment"."execution_run"."attempt_number" >= 1),
	CONSTRAINT "ck_execution_run_executor_key" CHECK ("environment"."execution_run"."executor_key" in ('claude-code', 'codex', 'agy')),
	CONSTRAINT "ck_execution_run_call_mode" CHECK ("environment"."execution_run"."call_mode" in ('personal_subscription', 'team_api')),
	CONSTRAINT "ck_execution_run_status" CHECK ("environment"."execution_run"."status" in ('queued', 'preparing', 'running', 'waiting_input', 'completed', 'failed', 'cancelled', 'taken_over')),
	CONSTRAINT "ck_execution_run_queue_reason" CHECK ("environment"."execution_run"."queue_reason" is null or "environment"."execution_run"."queue_reason" in ('no_online_node', 'concurrency_full', 'quota_exhausted', 'budget_hold', 'no_matching_labels')),
	CONSTRAINT "ck_execution_run_infra_retry_nonneg" CHECK ("environment"."execution_run"."infra_retry_count" >= 0),
	CONSTRAINT "ck_execution_run_elapsed_nonneg" CHECK ("environment"."execution_run"."active_elapsed_ms" >= 0),
	CONSTRAINT "ck_execution_run_seq_nonneg" CHECK ("environment"."execution_run"."last_seq_acked" >= 0),
	CONSTRAINT "ck_execution_run_branch_length" CHECK (char_length("environment"."execution_run"."branch_name") >= 1 and char_length("environment"."execution_run"."branch_name") <= 200),
	CONSTRAINT "ck_execution_run_version_positive" CHECK ("environment"."execution_run"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_execution_run_org_work_attempt" ON "environment"."execution_run" USING btree ("org_id","work_id","attempt_number");
--> statement-breakpoint
CREATE INDEX "ix_execution_run_org_work" ON "environment"."execution_run" USING btree ("org_id","work_id");
--> statement-breakpoint
CREATE INDEX "ix_execution_run_org_node_status" ON "environment"."execution_run" USING btree ("org_id","node_id","status");
--> statement-breakpoint
CREATE TABLE "environment"."node_certificate_revocation" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"node_id" text NOT NULL,
	"cert_fingerprint" text NOT NULL,
	"reason" text NOT NULL,
	"revoked_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "pk_node_certificate_revocation" PRIMARY KEY("id"),
	CONSTRAINT "fk_node_cert_revocation_node" FOREIGN KEY ("node_id") REFERENCES "environment"."execution_node"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_node_certificate_revocation_id" CHECK ("environment"."node_certificate_revocation"."id" ~ '^ncr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_node_certificate_revocation_org_id" CHECK ("environment"."node_certificate_revocation"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_node_certificate_revocation_node_id" CHECK ("environment"."node_certificate_revocation"."node_id" ~ '^nod_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_node_cert_revocation_fp_length" CHECK (char_length("environment"."node_certificate_revocation"."cert_fingerprint") >= 16 and char_length("environment"."node_certificate_revocation"."cert_fingerprint") <= 128),
	CONSTRAINT "ck_node_cert_revocation_reason_length" CHECK (char_length("environment"."node_certificate_revocation"."reason") >= 1 and char_length("environment"."node_certificate_revocation"."reason") <= 500)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_node_cert_revocation_org_fp" ON "environment"."node_certificate_revocation" USING btree ("org_id","cert_fingerprint");
--> statement-breakpoint
CREATE INDEX "ix_node_cert_revocation_org_node" ON "environment"."node_certificate_revocation" USING btree ("org_id","node_id");
