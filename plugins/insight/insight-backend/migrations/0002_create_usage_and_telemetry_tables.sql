-- Customer-side usage insights (usage_daily_rollup, hours_baseline) and 3-level product telemetry (product_event, telemetry_config, telemetry_report) (SF-8 T007, D-7, R-insight-003, R-insight-004).
CREATE TABLE "insight"."usage_daily_rollup" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"project_id" text NOT NULL,
	"metric_date" text NOT NULL,
	"completed_work_count" integer DEFAULT 0 NOT NULL,
	"system_completed_count" integer DEFAULT 0 NOT NULL,
	"total_closed_work_count" integer DEFAULT 0 NOT NULL,
	"needs_human_count" integer DEFAULT 0 NOT NULL,
	"human_takeover_count" integer DEFAULT 0 NOT NULL,
	"merged_pr_count" integer DEFAULT 0 NOT NULL,
	"spec_confirmed_count" integer DEFAULT 0 NOT NULL,
	"spec_modified_after_confirm_count" integer DEFAULT 0 NOT NULL,
	"estimated_saved_hours" numeric DEFAULT '0' NOT NULL,
	"team_api_cost_usd" numeric DEFAULT '0' NOT NULL,
	"personal_subscription_calls" integer DEFAULT 0 NOT NULL,
	"active_member_count" integer DEFAULT 0 NOT NULL,
	"active_member_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"entry_channel_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"work_type_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"gate_response_samples" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"attribution_entries" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_usage_daily_rollup" PRIMARY KEY("id"),
	CONSTRAINT "ck_usage_daily_rollup_id" CHECK ("id" ~ '^udr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_usage_daily_rollup_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_usage_daily_rollup_team_id" CHECK ("team_id" ~ '^tem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_usage_daily_rollup_project_id_length" CHECK (char_length("project_id") >= 1 and char_length("project_id") <= 128),
	CONSTRAINT "ck_usage_daily_rollup_metric_date" CHECK ("metric_date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
	CONSTRAINT "ck_usage_daily_rollup_counts_non_negative" CHECK ("completed_work_count" >= 0 and "system_completed_count" >= 0 and "total_closed_work_count" >= 0 and "needs_human_count" >= 0 and "human_takeover_count" >= 0 and "merged_pr_count" >= 0 and "spec_confirmed_count" >= 0 and "spec_modified_after_confirm_count" >= 0 and "personal_subscription_calls" >= 0 and "active_member_count" >= 0),
	CONSTRAINT "ck_usage_daily_rollup_hours_non_negative" CHECK ("estimated_saved_hours" >= 0),
	CONSTRAINT "ck_usage_daily_rollup_cost_non_negative" CHECK ("team_api_cost_usd" >= 0),
	CONSTRAINT "ck_usage_daily_rollup_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "insight"."hours_baseline" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_type" text NOT NULL,
	"work_scale" text NOT NULL,
	"baseline_hours" numeric NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_hours_baseline" PRIMARY KEY("id"),
	CONSTRAINT "ck_hours_baseline_id" CHECK ("id" ~ '^hbl_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_hours_baseline_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_hours_baseline_work_type" CHECK ("work_type" in ('feature', 'bug', 'maintenance', 'exploration')),
	CONSTRAINT "ck_hours_baseline_work_scale" CHECK ("work_scale" in ('xs', 's', 'm', 'l', 'xl')),
	CONSTRAINT "ck_hours_baseline_hours_positive" CHECK ("baseline_hours" > 0 and "baseline_hours" <= 200),
	CONSTRAINT "ck_hours_baseline_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "insight"."product_event" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"event_name" text NOT NULL,
	"actor_id" text,
	"team_id" text,
	"work_id" text,
	"channel" text NOT NULL,
	"work_type" text,
	"work_scale" text,
	"role_code" text,
	"result_code" text DEFAULT 'ok' NOT NULL,
	"duration_ms" integer,
	"token_count" integer,
	"numeric_value" numeric,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "pk_product_event" PRIMARY KEY("id"),
	CONSTRAINT "ck_product_event_id" CHECK ("id" ~ '^pev_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_product_event_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_product_event_name_length" CHECK (char_length("event_name") >= 1 and char_length("event_name") <= 64),
	CONSTRAINT "ck_product_event_actor_id_length" CHECK ("actor_id" is null or char_length("actor_id") <= 64),
	CONSTRAINT "ck_product_event_team_id_length" CHECK ("team_id" is null or char_length("team_id") <= 64),
	CONSTRAINT "ck_product_event_work_id_length" CHECK ("work_id" is null or char_length("work_id") <= 64),
	CONSTRAINT "ck_product_event_channel" CHECK ("channel" in ('workbench', 'jira', 'github', 'feishu', 'cli', 'mcp', 'schedule', 'api')),
	CONSTRAINT "ck_product_event_work_type" CHECK ("work_type" is null or "work_type" in ('feature', 'bug', 'maintenance', 'exploration')),
	CONSTRAINT "ck_product_event_work_scale" CHECK ("work_scale" is null or "work_scale" in ('xs', 's', 'm', 'l', 'xl')),
	CONSTRAINT "ck_product_event_role_code" CHECK ("role_code" is null or "role_code" in ('org_admin', 'team_lead', 'member', 'viewer', 'platform_admin', 'platform_auditor', 'operator', 'service_account')),
	CONSTRAINT "ck_product_event_result_code" CHECK ("result_code" in ('ok', 'needs_human', 'rejected', 'failed', 'cancelled')),
	CONSTRAINT "ck_product_event_duration_non_negative" CHECK ("duration_ms" is null or "duration_ms" >= 0),
	CONSTRAINT "ck_product_event_token_non_negative" CHECK ("token_count" is null or "token_count" >= 0),
	CONSTRAINT "ck_product_event_numeric_non_negative" CHECK ("numeric_value" is null or "numeric_value" >= 0)
);
--> statement-breakpoint
CREATE TABLE "insight"."telemetry_config" (
	"id" text NOT NULL,
	"config_key" text NOT NULL,
	"level" integer DEFAULT 0 NOT NULL,
	"endpoint" text DEFAULT 'https://telemetry.fasrun.dev' NOT NULL,
	"data_agreement_ref" text,
	"data_agreement_signed_at" timestamp with time zone,
	"hmac_key_ref" text NOT NULL,
	"deployment_mode" text DEFAULT 'self_hosted' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_telemetry_config" PRIMARY KEY("id"),
	CONSTRAINT "ck_telemetry_config_id" CHECK ("id" ~ '^tlc_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_telemetry_config_key_length" CHECK (char_length("config_key") >= 1 and char_length("config_key") <= 64),
	CONSTRAINT "ck_telemetry_config_level" CHECK ("level" in (0, 1, 2)),
	CONSTRAINT "ck_telemetry_config_endpoint" CHECK ("endpoint" = 'https://telemetry.fasrun.dev'),
	CONSTRAINT "ck_telemetry_config_agreement_length" CHECK ("data_agreement_ref" is null or char_length("data_agreement_ref") <= 128),
	CONSTRAINT "ck_telemetry_config_hmac_key_ref_length" CHECK (char_length("hmac_key_ref") >= 1 and char_length("hmac_key_ref") <= 128),
	CONSTRAINT "ck_telemetry_config_deployment_mode" CHECK ("deployment_mode" in ('self_hosted', 'fasrun_team')),
	CONSTRAINT "ck_telemetry_config_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "insight"."telemetry_report" (
	"id" text NOT NULL,
	"level" integer NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"endpoint" text DEFAULT 'https://telemetry.fasrun.dev' NOT NULL,
	"payload" jsonb,
	"suppressed_group_count" integer DEFAULT 0 NOT NULL,
	"event_count" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_telemetry_report" PRIMARY KEY("id"),
	CONSTRAINT "ck_telemetry_report_id" CHECK ("id" ~ '^tlr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_telemetry_report_level" CHECK ("level" in (0, 1, 2)),
	CONSTRAINT "ck_telemetry_report_status" CHECK ("status" in ('preview', 'sent', 'dropped_unreachable', 'skipped_disabled')),
	CONSTRAINT "ck_telemetry_report_endpoint" CHECK ("endpoint" = 'https://telemetry.fasrun.dev'),
	CONSTRAINT "ck_telemetry_report_suppressed_non_negative" CHECK ("suppressed_group_count" >= 0),
	CONSTRAINT "ck_telemetry_report_event_count_non_negative" CHECK ("event_count" >= 0),
	CONSTRAINT "ck_telemetry_report_error_code_length" CHECK ("error_code" is null or char_length("error_code") <= 128),
	CONSTRAINT "ck_telemetry_report_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_usage_daily_rollup_org_team_proj_date" ON "insight"."usage_daily_rollup" USING btree ("org_id","team_id","project_id","metric_date");
--> statement-breakpoint
CREATE INDEX "ix_usage_daily_rollup_org_date" ON "insight"."usage_daily_rollup" USING btree ("org_id","metric_date");
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hours_baseline_org_type_scale" ON "insight"."hours_baseline" USING btree ("org_id","work_type","work_scale");
--> statement-breakpoint
CREATE INDEX "ix_product_event_org_occurred" ON "insight"."product_event" USING btree ("org_id","occurred_at");
--> statement-breakpoint
CREATE INDEX "ix_product_event_org_name_occurred" ON "insight"."product_event" USING btree ("org_id","event_name","occurred_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_telemetry_config_key" ON "insight"."telemetry_config" USING btree ("config_key");
--> statement-breakpoint
CREATE INDEX "ix_telemetry_report_created" ON "insight"."telemetry_report" USING btree ("created_at");
