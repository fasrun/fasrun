-- Create spec.archived_design_index table for capability-indexed historical design references (SF-9 T006, D-6, R-spec-010).
CREATE TABLE "spec"."archived_design_index" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "repo" text DEFAULT 'default' NOT NULL,
  "change_id" text NOT NULL,
  "change_name" text NOT NULL,
  "archived_date" text NOT NULL,
  "archive_path" text NOT NULL,
  "design_path" text NOT NULL,
  "capabilities" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "design_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "summary" text NOT NULL,
  "data_ref" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_archived_design_index" PRIMARY KEY ("id"),
  CONSTRAINT "ck_archived_design_index_id" CHECK ("id" ~ '^adi_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_archived_design_index_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_archived_design_index_repo_length" CHECK (char_length("repo") >= 1 and char_length("repo") <= 256),
  CONSTRAINT "ck_archived_design_index_change_id_length" CHECK (char_length("change_id") >= 1 and char_length("change_id") <= 128),
  CONSTRAINT "ck_archived_design_index_archived_date_format" CHECK ("archived_date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT "ck_archived_design_index_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_archived_design_index_org_repo_archive_path" ON "spec"."archived_design_index" USING btree ("org_id", "repo", "archive_path");
--> statement-breakpoint
CREATE INDEX "ix_archived_design_index_org_repo_date" ON "spec"."archived_design_index" USING btree ("org_id", "repo", "archived_date");
