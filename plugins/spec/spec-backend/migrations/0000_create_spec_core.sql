CREATE TABLE "spec"."spec_layer" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text NOT NULL,
	"layer" text NOT NULL,
	"layer_version" integer DEFAULT 1 NOT NULL,
	"content_data_ref" text NOT NULL,
	"pr_number" integer,
	"pr_url" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"required_approvers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approved_by" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_spec_layer" PRIMARY KEY("id"),
	CONSTRAINT "ck_spec_layer_id" CHECK ("spec"."spec_layer"."id" ~ '^spl_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_spec_layer_org_id" CHECK ("spec"."spec_layer"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_spec_layer_work_id" CHECK ("spec"."spec_layer"."work_id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_spec_layer_layer" CHECK ("spec"."spec_layer"."layer" in ('requirements', 'design', 'tasks')),
	CONSTRAINT "ck_spec_layer_layer_version_positive" CHECK ("spec"."spec_layer"."layer_version" >= 1),
	CONSTRAINT "ck_spec_layer_content_ref_prefix" CHECK ("spec"."spec_layer"."content_data_ref" like 'ref://%'),
	CONSTRAINT "ck_spec_layer_status" CHECK ("spec"."spec_layer"."status" in ('draft', 'in_review', 'changes_requested', 'approved')),
	CONSTRAINT "ck_spec_layer_pr_number_positive" CHECK ("spec"."spec_layer"."pr_number" is null or "spec"."spec_layer"."pr_number" > 0),
	CONSTRAINT "ck_spec_layer_version_positive" CHECK ("spec"."spec_layer"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "spec"."change_proposal" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text NOT NULL,
	"change_dir" text NOT NULL,
	"delta_data_ref" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_change_proposal" PRIMARY KEY("id"),
	CONSTRAINT "ck_change_proposal_id" CHECK ("spec"."change_proposal"."id" ~ '^chg_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_change_proposal_org_id" CHECK ("spec"."change_proposal"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_change_proposal_work_id" CHECK ("spec"."change_proposal"."work_id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_change_proposal_change_dir_length" CHECK (char_length("spec"."change_proposal"."change_dir") >= 1 and char_length("spec"."change_proposal"."change_dir") <= 256),
	CONSTRAINT "ck_change_proposal_delta_ref_prefix" CHECK ("spec"."change_proposal"."delta_data_ref" like 'ref://%'),
	CONSTRAINT "ck_change_proposal_status" CHECK ("spec"."change_proposal"."status" in ('draft', 'in_review', 'approved', 'archived', 'rejected')),
	CONSTRAINT "ck_change_proposal_version_positive" CHECK ("spec"."change_proposal"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "spec"."current_spec_index" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"repo" text NOT NULL,
	"capability" text NOT NULL,
	"spec_path" text NOT NULL,
	"spec_version" text NOT NULL,
	"content_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_current_spec_index" PRIMARY KEY("id"),
	CONSTRAINT "ck_current_spec_index_id" CHECK ("spec"."current_spec_index"."id" ~ '^csi_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_current_spec_index_org_id" CHECK ("spec"."current_spec_index"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_current_spec_index_repo_length" CHECK (char_length("spec"."current_spec_index"."repo") >= 1 and char_length("spec"."current_spec_index"."repo") <= 200),
	CONSTRAINT "ck_current_spec_index_capability_length" CHECK (char_length("spec"."current_spec_index"."capability") >= 1 and char_length("spec"."current_spec_index"."capability") <= 120),
	CONSTRAINT "ck_current_spec_index_path_length" CHECK (char_length("spec"."current_spec_index"."spec_path") >= 1 and char_length("spec"."current_spec_index"."spec_path") <= 256),
	CONSTRAINT "ck_current_spec_index_spec_version_length" CHECK (char_length("spec"."current_spec_index"."spec_version") >= 1 and char_length("spec"."current_spec_index"."spec_version") <= 64),
	CONSTRAINT "ck_current_spec_index_content_hash_length" CHECK (char_length("spec"."current_spec_index"."content_hash") >= 1 and char_length("spec"."current_spec_index"."content_hash") <= 128),
	CONSTRAINT "ck_current_spec_index_version_positive" CHECK ("spec"."current_spec_index"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_spec_layer_org_work_layer_ver" ON "spec"."spec_layer" USING btree ("org_id","work_id","layer","layer_version");
--> statement-breakpoint
CREATE INDEX "ix_spec_layer_org_work" ON "spec"."spec_layer" USING btree ("org_id","work_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_change_proposal_org_work_dir" ON "spec"."change_proposal" USING btree ("org_id","work_id","change_dir");
--> statement-breakpoint
CREATE INDEX "ix_change_proposal_org_work" ON "spec"."change_proposal" USING btree ("org_id","work_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_current_spec_index_org_repo_cap" ON "spec"."current_spec_index" USING btree ("org_id","repo","capability");
--> statement-breakpoint
CREATE INDEX "ix_current_spec_index_org_repo" ON "spec"."current_spec_index" USING btree ("org_id","repo");
