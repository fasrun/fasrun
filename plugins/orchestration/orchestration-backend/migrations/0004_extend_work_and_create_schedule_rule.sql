ALTER TABLE "orchestration"."work" ADD COLUMN "work_type" text DEFAULT 'feature' NOT NULL;
--> statement-breakpoint
ALTER TABLE "orchestration"."work" ADD COLUMN "source" text DEFAULT 'external_ticket' NOT NULL;
--> statement-breakpoint
ALTER TABLE "orchestration"."work" ADD COLUMN "call_mode" text DEFAULT 'team_api' NOT NULL;
--> statement-breakpoint
ALTER TABLE "orchestration"."work" ADD COLUMN "team_id" text;
--> statement-breakpoint
ALTER TABLE "orchestration"."work" ADD COLUMN "repo" text;
--> statement-breakpoint
ALTER TABLE "orchestration"."work" ADD COLUMN "process_template_id" text;
--> statement-breakpoint
ALTER TABLE "orchestration"."work" ADD COLUMN "schedule_rule_id" text;
--> statement-breakpoint
ALTER TABLE "orchestration"."work" ADD COLUMN "dispatch_priority" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "orchestration"."work"
  ADD CONSTRAINT "ck_work_work_type"
  CHECK ("work_type" in ('feature', 'bug', 'maintenance', 'exploration')) NOT VALID;
--> statement-breakpoint
ALTER TABLE "orchestration"."work"
  ADD CONSTRAINT "ck_work_source"
  CHECK ("source" in ('external_ticket', 'workbench', 'scheduled', 'drift_remediation')) NOT VALID;
--> statement-breakpoint
ALTER TABLE "orchestration"."work"
  ADD CONSTRAINT "ck_work_call_mode"
  CHECK ("call_mode" in ('personal_subscription', 'team_api')) NOT VALID;
--> statement-breakpoint
CREATE TABLE "orchestration"."schedule_rule" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"project_id" text NOT NULL,
	"repo" text NOT NULL,
	"name" text NOT NULL,
	"cron_expr" text NOT NULL,
	"timezone" text DEFAULT 'Asia/Shanghai' NOT NULL,
	"process_template_id" text,
	"service_account_id" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"pre_authorized_by" text NOT NULL,
	"pre_authorization_record_id" text NOT NULL,
	"last_triggered_at" timestamp with time zone,
	"last_work_id" text,
	"last_skip_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_schedule_rule" PRIMARY KEY("id"),
	CONSTRAINT "ck_schedule_rule_id" CHECK ("orchestration"."schedule_rule"."id" ~ '^scr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_schedule_rule_org_id" CHECK ("orchestration"."schedule_rule"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_schedule_rule_team_id" CHECK ("orchestration"."schedule_rule"."team_id" ~ '^tem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_schedule_rule_service_account_id" CHECK ("orchestration"."schedule_rule"."service_account_id" ~ '^sac_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_schedule_rule_pre_authorization_record_id" CHECK ("orchestration"."schedule_rule"."pre_authorization_record_id" ~ '^auth_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_schedule_rule_project_id_length" CHECK (char_length("orchestration"."schedule_rule"."project_id") >= 1 and char_length("orchestration"."schedule_rule"."project_id") <= 128),
	CONSTRAINT "ck_schedule_rule_repo_length" CHECK (char_length("orchestration"."schedule_rule"."repo") >= 1 and char_length("orchestration"."schedule_rule"."repo") <= 256),
	CONSTRAINT "ck_schedule_rule_name_length" CHECK (char_length("orchestration"."schedule_rule"."name") >= 1 and char_length("orchestration"."schedule_rule"."name") <= 200),
	CONSTRAINT "ck_schedule_rule_cron_expr_length" CHECK (char_length("orchestration"."schedule_rule"."cron_expr") >= 5 and char_length("orchestration"."schedule_rule"."cron_expr") <= 100),
	CONSTRAINT "ck_schedule_rule_timezone_length" CHECK (char_length("orchestration"."schedule_rule"."timezone") >= 1 and char_length("orchestration"."schedule_rule"."timezone") <= 80),
	CONSTRAINT "ck_schedule_rule_pre_authorized_by_length" CHECK (char_length("orchestration"."schedule_rule"."pre_authorized_by") >= 1 and char_length("orchestration"."schedule_rule"."pre_authorized_by") <= 128),
	CONSTRAINT "ck_schedule_rule_version_positive" CHECK ("orchestration"."schedule_rule"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_schedule_rule_org_team_name" ON "orchestration"."schedule_rule" USING btree ("org_id","team_id","name");
--> statement-breakpoint
CREATE INDEX "ix_schedule_rule_org_enabled" ON "orchestration"."schedule_rule" USING btree ("org_id","enabled");
