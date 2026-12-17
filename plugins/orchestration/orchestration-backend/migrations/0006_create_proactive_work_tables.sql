-- Create orchestration.proactive_policy, orchestration.proactive_rule, orchestration.proactive_observation
-- and allow 'proactive' in orchestration.work.source (SF-9 T003, D-3, R-orchestration-011).
-- squawk-ignore ban-drop-constraint
ALTER TABLE "orchestration"."work" DROP CONSTRAINT "ck_work_source";
--> statement-breakpoint
ALTER TABLE "orchestration"."work" ADD CONSTRAINT "ck_work_source" CHECK ("source" in ('external_ticket', 'workbench', 'scheduled', 'drift_remediation', 'proactive')) NOT VALID;
--> statement-breakpoint
CREATE TABLE "orchestration"."proactive_policy" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"scope_type" text NOT NULL,
	"scope_ref_id" text NOT NULL,
	"mode" text DEFAULT 'observe' NOT NULL,
	"org_admin_confirmed_by" text,
	"org_admin_confirmed_at" timestamp with time zone,
	"audit_request_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_proactive_policy" PRIMARY KEY("id"),
	CONSTRAINT "ck_proactive_policy_id" CHECK ("id" ~ '^prp_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_proactive_policy_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_proactive_policy_scope_type" CHECK ("scope_type" in ('organization', 'team')),
	CONSTRAINT "ck_proactive_policy_scope_ref_id_length" CHECK (char_length("scope_ref_id") >= 1 and char_length("scope_ref_id") <= 128),
	CONSTRAINT "ck_proactive_policy_mode" CHECK ("mode" in ('off', 'observe', 'auto')),
	CONSTRAINT "ck_proactive_policy_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_proactive_policy_org_scope" ON "orchestration"."proactive_policy" USING btree ("org_id","scope_type","scope_ref_id");
--> statement-breakpoint
CREATE TABLE "orchestration"."proactive_rule" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"source_system" text NOT NULL,
	"repo_pattern" text DEFAULT '*' NOT NULL,
	"match_labels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"match_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"process_template_id" text,
	"priority" integer DEFAULT 100 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"pre_authorized_by" text NOT NULL,
	"pre_authorization_record_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_proactive_rule" PRIMARY KEY("id"),
	CONSTRAINT "ck_proactive_rule_id" CHECK ("id" ~ '^prr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_proactive_rule_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_proactive_rule_pre_authorization_record_id" CHECK ("pre_authorization_record_id" ~ '^auth_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_proactive_rule_team_id_length" CHECK (char_length("team_id") >= 1 and char_length("team_id") <= 128),
	CONSTRAINT "ck_proactive_rule_project_id_length" CHECK (char_length("project_id") >= 1 and char_length("project_id") <= 128),
	CONSTRAINT "ck_proactive_rule_name_length" CHECK (char_length("name") >= 1 and char_length("name") <= 200),
	CONSTRAINT "ck_proactive_rule_source_system_length" CHECK (char_length("source_system") >= 1 and char_length("source_system") <= 80),
	CONSTRAINT "ck_proactive_rule_repo_pattern_length" CHECK (char_length("repo_pattern") >= 1 and char_length("repo_pattern") <= 256),
	CONSTRAINT "ck_proactive_rule_priority_range" CHECK ("priority" >= 0 and "priority" <= 1000),
	CONSTRAINT "ck_proactive_rule_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_proactive_rule_org_team_name" ON "orchestration"."proactive_rule" USING btree ("org_id","team_id","name");
--> statement-breakpoint
CREATE INDEX "ix_proactive_rule_org_team_enabled" ON "orchestration"."proactive_rule" USING btree ("org_id","team_id","enabled");
--> statement-breakpoint
CREATE TABLE "orchestration"."proactive_observation" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"rule_id" text NOT NULL,
	"rule_name" text NOT NULL,
	"source_system" text NOT NULL,
	"external_event_id" text NOT NULL,
	"repo" text NOT NULL,
	"title" text NOT NULL,
	"predicted_process_template_id" text,
	"confidence" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"decision_reason" text,
	"converted_work_id" text,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_proactive_observation" PRIMARY KEY("id"),
	CONSTRAINT "ck_proactive_observation_id" CHECK ("id" ~ '^pro_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_proactive_observation_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_proactive_observation_rule_id" CHECK ("rule_id" ~ '^prr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_proactive_observation_team_id_length" CHECK (char_length("team_id") >= 1 and char_length("team_id") <= 128),
	CONSTRAINT "ck_proactive_observation_rule_name_length" CHECK (char_length("rule_name") >= 1 and char_length("rule_name") <= 200),
	CONSTRAINT "ck_proactive_observation_source_system_length" CHECK (char_length("source_system") >= 1 and char_length("source_system") <= 80),
	CONSTRAINT "ck_proactive_observation_external_event_id_length" CHECK (char_length("external_event_id") >= 1 and char_length("external_event_id") <= 200),
	CONSTRAINT "ck_proactive_observation_repo_length" CHECK (char_length("repo") >= 1 and char_length("repo") <= 256),
	CONSTRAINT "ck_proactive_observation_title_length" CHECK (char_length("title") >= 1 and char_length("title") <= 500),
	CONSTRAINT "ck_proactive_observation_confidence" CHECK ("confidence" in ('high', 'medium', 'low')),
	CONSTRAINT "ck_proactive_observation_status" CHECK ("status" in ('pending', 'converted', 'ignored')),
	CONSTRAINT "ck_proactive_observation_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_proactive_observation_org_event" ON "orchestration"."proactive_observation" USING btree ("org_id","source_system","external_event_id");
--> statement-breakpoint
CREATE INDEX "ix_proactive_observation_org_team_status" ON "orchestration"."proactive_observation" USING btree ("org_id","team_id","status");
