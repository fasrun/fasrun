-- M5 daily multi-dimensional attribution (usage_attribution_daily), lightweight work feedback (work_feedback), and product_event.feedback_rating enum column (SF-9 T007, D-7, R-insight-005).
CREATE TABLE "insight"."usage_attribution_daily" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"project_id" text NOT NULL,
	"repo" text NOT NULL,
	"trigger_member_id" text NOT NULL,
	"trigger_role_code" text NOT NULL,
	"ticket_key" text DEFAULT '' NOT NULL,
	"ticket_ref" text,
	"metric_date" text NOT NULL,
	"received_work_count" integer DEFAULT 0 NOT NULL,
	"spec_confirmed_work_count" integer DEFAULT 0 NOT NULL,
	"execution_completed_work_count" integer DEFAULT 0 NOT NULL,
	"accepted_work_count" integer DEFAULT 0 NOT NULL,
	"completed_work_count" integer DEFAULT 0 NOT NULL,
	"system_completed_work_count" integer DEFAULT 0 NOT NULL,
	"merged_pr_count" integer DEFAULT 0 NOT NULL,
	"estimated_saved_hours" numeric DEFAULT '0' NOT NULL,
	"team_api_cost_usd" numeric(18, 6) DEFAULT '0' NOT NULL,
	"personal_subscription_calls" integer DEFAULT 0 NOT NULL,
	"entry_channel_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"work_type_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"active_member_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"activity_entries" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_usage_attribution_daily" PRIMARY KEY("id"),
	CONSTRAINT "ck_usage_attribution_daily_id" CHECK ("id" ~ '^uad_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_usage_attribution_daily_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_usage_attribution_daily_team_id" CHECK ("team_id" ~ '^tem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_usage_attribution_daily_project_id_length" CHECK (char_length("project_id") >= 1 and char_length("project_id") <= 128),
	CONSTRAINT "ck_usage_attribution_daily_repo_length" CHECK (char_length("repo") >= 1 and char_length("repo") <= 200),
	CONSTRAINT "ck_usage_attribution_daily_trigger_member_length" CHECK (char_length("trigger_member_id") >= 1 and char_length("trigger_member_id") <= 64),
	CONSTRAINT "ck_usage_attribution_daily_trigger_role_length" CHECK (char_length("trigger_role_code") >= 1 and char_length("trigger_role_code") <= 64),
	CONSTRAINT "ck_usage_attribution_daily_ticket_key_length" CHECK (char_length("ticket_key") <= 128),
	CONSTRAINT "ck_usage_attribution_daily_ticket_ref_length" CHECK ("ticket_ref" is null or char_length("ticket_ref") <= 128),
	CONSTRAINT "ck_usage_attribution_daily_metric_date" CHECK ("metric_date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
	CONSTRAINT "ck_usage_attribution_daily_counts_non_negative" CHECK ("received_work_count" >= 0 and "spec_confirmed_work_count" >= 0 and "execution_completed_work_count" >= 0 and "accepted_work_count" >= 0 and "completed_work_count" >= 0 and "system_completed_work_count" >= 0 and "merged_pr_count" >= 0 and "personal_subscription_calls" >= 0),
	CONSTRAINT "ck_usage_attribution_daily_hours_non_negative" CHECK ("estimated_saved_hours" >= 0),
	CONSTRAINT "ck_usage_attribution_daily_cost_non_negative" CHECK ("team_api_cost_usd" >= 0),
	CONSTRAINT "ck_usage_attribution_daily_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_usage_attribution_daily_key" ON "insight"."usage_attribution_daily" USING btree ("org_id","team_id","project_id","repo","trigger_member_id","ticket_key","metric_date");
--> statement-breakpoint
CREATE INDEX "ix_usage_attribution_daily_org_date" ON "insight"."usage_attribution_daily" USING btree ("org_id","metric_date");
--> statement-breakpoint
CREATE INDEX "ix_usage_attribution_daily_org_team_date" ON "insight"."usage_attribution_daily" USING btree ("org_id","team_id","metric_date");
--> statement-breakpoint
CREATE TABLE "insight"."work_feedback" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"work_id" text NOT NULL,
	"member_id" text NOT NULL,
	"rating" text NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_work_feedback" PRIMARY KEY("id"),
	CONSTRAINT "ck_work_feedback_id" CHECK ("id" ~ '^wfb_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_feedback_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_feedback_team_id" CHECK ("team_id" ~ '^tem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_feedback_work_id" CHECK ("work_id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_feedback_member_id_length" CHECK (char_length("member_id") >= 1 and char_length("member_id") <= 64),
	CONSTRAINT "ck_work_feedback_rating" CHECK ("rating" in ('satisfied', 'unsatisfied')),
	CONSTRAINT "ck_work_feedback_comment_length" CHECK ("comment" is null or char_length("comment") <= 500),
	CONSTRAINT "ck_work_feedback_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_work_feedback_org_work_member" ON "insight"."work_feedback" USING btree ("org_id","work_id","member_id");
--> statement-breakpoint
CREATE INDEX "ix_work_feedback_org_team_created" ON "insight"."work_feedback" USING btree ("org_id","team_id","created_at");
--> statement-breakpoint
CREATE INDEX "ix_work_feedback_org_work" ON "insight"."work_feedback" USING btree ("org_id","work_id");
--> statement-breakpoint
ALTER TABLE "insight"."product_event" ADD COLUMN "feedback_rating" text;
--> statement-breakpoint
ALTER TABLE "insight"."product_event" ADD CONSTRAINT "ck_product_event_feedback_rating" CHECK ("feedback_rating" is null or "feedback_rating" in ('satisfied', 'unsatisfied')) NOT VALID;
