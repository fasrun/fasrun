-- Create spec.drift_finding table for three-source drift detection (SF-8 T006, D-6, R-spec-009).
CREATE TABLE "spec"."drift_finding" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "repo" text NOT NULL,
  "capability" text NOT NULL,
  "source_kind" text NOT NULL,
  "severity" text DEFAULT 'medium' NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "requirement_id" text,
  "scenario_id" text,
  "title" text NOT NULL,
  "summary" text NOT NULL,
  "evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "linked_work_id" text,
  "detected_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_drift_finding" PRIMARY KEY("id"),
  CONSTRAINT "ck_drift_finding_id" CHECK ("id" ~ '^drf_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_drift_finding_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_drift_finding_repo_length" CHECK (char_length("repo") >= 1 and char_length("repo") <= 256),
  CONSTRAINT "ck_drift_finding_capability_length" CHECK (char_length("capability") >= 1 and char_length("capability") <= 120),
  CONSTRAINT "ck_drift_finding_source_kind" CHECK ("source_kind" in ('missing_test_trace', 'untracked_spec_change', 'periodic_agent_audit')),
  CONSTRAINT "ck_drift_finding_severity" CHECK ("severity" in ('low', 'medium', 'high')),
  CONSTRAINT "ck_drift_finding_status" CHECK ("status" in ('open', 'work_created', 'dismissed', 'resolved')),
  CONSTRAINT "ck_drift_finding_title_length" CHECK (char_length("title") >= 1 and char_length("title") <= 240),
  CONSTRAINT "ck_drift_finding_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_drift_finding_org_repo_status" ON "spec"."drift_finding" USING btree ("org_id","repo","status");
--> statement-breakpoint
CREATE INDEX "ix_drift_finding_org_capability" ON "spec"."drift_finding" USING btree ("org_id","capability");
