CREATE TABLE "governance"."plugin_installation" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"plugin_name" text NOT NULL,
	"plugin_version" text NOT NULL,
	"previous_version" text,
	"publisher" text NOT NULL,
	"runtime_mode" text DEFAULT 'wasm_sandbox' NOT NULL,
	"source" text DEFAULT 'npm' NOT NULL,
	"artifact_ref" text NOT NULL,
	"content_sha256" text NOT NULL,
	"status" text DEFAULT 'installed' NOT NULL,
	"manifest" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"granted_permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"target_team_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"target_project_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"business_data_preserved" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_plugin_installation" PRIMARY KEY("id"),
	CONSTRAINT "ck_plugin_installation_id" CHECK ("governance"."plugin_installation"."id" ~ '^pli_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_plugin_installation_org_id" CHECK ("governance"."plugin_installation"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_plugin_installation_name_length" CHECK (char_length("governance"."plugin_installation"."plugin_name") >= 1 and char_length("governance"."plugin_installation"."plugin_name") <= 120),
	CONSTRAINT "ck_plugin_installation_version_length" CHECK (char_length("governance"."plugin_installation"."plugin_version") >= 1 and char_length("governance"."plugin_installation"."plugin_version") <= 64),
	CONSTRAINT "ck_plugin_installation_publisher_length" CHECK (char_length("governance"."plugin_installation"."publisher") >= 1 and char_length("governance"."plugin_installation"."publisher") <= 120),
	CONSTRAINT "ck_plugin_installation_runtime_mode" CHECK ("governance"."plugin_installation"."runtime_mode" in ('in_process', 'wasm_sandbox', 'container')),
	CONSTRAINT "ck_plugin_installation_source" CHECK ("governance"."plugin_installation"."source" in ('npm', 'oci', 'offline_bundle')),
	CONSTRAINT "ck_plugin_installation_artifact_ref_length" CHECK (char_length("governance"."plugin_installation"."artifact_ref") >= 1 and char_length("governance"."plugin_installation"."artifact_ref") <= 400),
	CONSTRAINT "ck_plugin_installation_sha256_length" CHECK (char_length("governance"."plugin_installation"."content_sha256") = 64),
	CONSTRAINT "ck_plugin_installation_status" CHECK ("governance"."plugin_installation"."status" in ('installed', 'enabled', 'running', 'stopped', 'disabled', 'uninstalled')),
	CONSTRAINT "ck_plugin_installation_created_by_length" CHECK (char_length("governance"."plugin_installation"."created_by") >= 1 and char_length("governance"."plugin_installation"."created_by") <= 200)
);
--> statement-breakpoint
CREATE TABLE "governance"."plugin_review_request" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"plugin_name" text NOT NULL,
	"target_version" text NOT NULL,
	"publisher" text NOT NULL,
	"runtime_mode" text DEFAULT 'wasm_sandbox' NOT NULL,
	"kind" text DEFAULT 'install' NOT NULL,
	"source" text DEFAULT 'npm' NOT NULL,
	"artifact_ref" text NOT NULL,
	"manifest" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"permission_diff" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"requires_security_review" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'pending_security_review' NOT NULL,
	"requested_by" text NOT NULL,
	"security_reviewed_by" text,
	"security_reviewed_at" timestamp with time zone,
	"security_review_notes" text,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"decision_reason" text,
	"target_team_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"target_project_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_plugin_review_request" PRIMARY KEY("id"),
	CONSTRAINT "ck_plugin_review_request_id" CHECK ("governance"."plugin_review_request"."id" ~ '^plr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_plugin_review_request_org_id" CHECK ("governance"."plugin_review_request"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_plugin_review_request_name_length" CHECK (char_length("governance"."plugin_review_request"."plugin_name") >= 1 and char_length("governance"."plugin_review_request"."plugin_name") <= 120),
	CONSTRAINT "ck_plugin_review_request_version_length" CHECK (char_length("governance"."plugin_review_request"."target_version") >= 1 and char_length("governance"."plugin_review_request"."target_version") <= 64),
	CONSTRAINT "ck_plugin_review_request_publisher_length" CHECK (char_length("governance"."plugin_review_request"."publisher") >= 1 and char_length("governance"."plugin_review_request"."publisher") <= 120),
	CONSTRAINT "ck_plugin_review_request_runtime_mode" CHECK ("governance"."plugin_review_request"."runtime_mode" in ('in_process', 'wasm_sandbox', 'container')),
	CONSTRAINT "ck_plugin_review_request_kind" CHECK ("governance"."plugin_review_request"."kind" in ('install', 'upgrade', 'disable', 'uninstall')),
	CONSTRAINT "ck_plugin_review_request_source" CHECK ("governance"."plugin_review_request"."source" in ('npm', 'oci', 'offline_bundle')),
	CONSTRAINT "ck_plugin_review_request_status" CHECK ("governance"."plugin_review_request"."status" in ('pending_security_review', 'security_reviewed', 'approved', 'rejected')),
	CONSTRAINT "ck_plugin_review_request_sod_reviewer" CHECK ("governance"."plugin_review_request"."security_reviewed_by" is null or "governance"."plugin_review_request"."security_reviewed_by" <> "governance"."plugin_review_request"."requested_by"),
	CONSTRAINT "ck_plugin_review_request_created_by_length" CHECK (char_length("governance"."plugin_review_request"."created_by") >= 1 and char_length("governance"."plugin_review_request"."created_by") <= 200)
);
--> statement-breakpoint
CREATE TABLE "governance"."plugin_config" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"installation_id" text NOT NULL,
	"scope_type" text NOT NULL,
	"scope_ref_id" text NOT NULL,
	"values" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_plugin_config" PRIMARY KEY("id"),
	CONSTRAINT "fk_plugin_config_installation_id" FOREIGN KEY ("installation_id") REFERENCES "governance"."plugin_installation"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_plugin_config_id" CHECK ("governance"."plugin_config"."id" ~ '^plc_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_plugin_config_org_id" CHECK ("governance"."plugin_config"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_plugin_config_scope_type" CHECK ("governance"."plugin_config"."scope_type" in ('organization', 'team', 'project')),
	CONSTRAINT "ck_plugin_config_scope_ref_id_length" CHECK (char_length("governance"."plugin_config"."scope_ref_id") >= 1 and char_length("governance"."plugin_config"."scope_ref_id") <= 200),
	CONSTRAINT "ck_plugin_config_created_by_length" CHECK (char_length("governance"."plugin_config"."created_by") >= 1 and char_length("governance"."plugin_config"."created_by") <= 200)
);
--> statement-breakpoint
CREATE TABLE "governance"."plugin_trusted_publisher" (
	"id" text NOT NULL,
	"publisher" text NOT NULL,
	"signing_key_ref" text NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_plugin_trusted_publisher" PRIMARY KEY("id"),
	CONSTRAINT "ck_plugin_trusted_publisher_id" CHECK ("governance"."plugin_trusted_publisher"."id" ~ '^ptp_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_plugin_trusted_publisher_name_length" CHECK (char_length("governance"."plugin_trusted_publisher"."publisher") >= 1 and char_length("governance"."plugin_trusted_publisher"."publisher") <= 120),
	CONSTRAINT "ck_plugin_trusted_publisher_key_ref_length" CHECK (char_length("governance"."plugin_trusted_publisher"."signing_key_ref") >= 1 and char_length("governance"."plugin_trusted_publisher"."signing_key_ref") <= 200),
	CONSTRAINT "ck_plugin_trusted_publisher_created_by_length" CHECK (char_length("governance"."plugin_trusted_publisher"."created_by") >= 1 and char_length("governance"."plugin_trusted_publisher"."created_by") <= 200)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_plugin_installation_org_name" ON "governance"."plugin_installation" USING btree ("org_id","plugin_name");
--> statement-breakpoint
CREATE INDEX "ix_plugin_installation_org_created_id" ON "governance"."plugin_installation" USING btree ("org_id","created_at","id");
--> statement-breakpoint
CREATE INDEX "ix_plugin_review_request_org_status" ON "governance"."plugin_review_request" USING btree ("org_id","status");
--> statement-breakpoint
CREATE INDEX "ix_plugin_review_request_org_created_id" ON "governance"."plugin_review_request" USING btree ("org_id","created_at","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_plugin_config_org_inst_scope" ON "governance"."plugin_config" USING btree ("org_id","installation_id","scope_type","scope_ref_id");
--> statement-breakpoint
CREATE INDEX "ix_plugin_config_org_created_id" ON "governance"."plugin_config" USING btree ("org_id","created_at","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_plugin_trusted_publisher_name" ON "governance"."plugin_trusted_publisher" USING btree ("publisher");
