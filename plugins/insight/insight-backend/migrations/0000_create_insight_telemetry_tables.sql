CREATE SCHEMA IF NOT EXISTS "insight";
--> statement-breakpoint
CREATE TABLE "insight"."trace_span" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"trace_id" text NOT NULL,
	"span_id" text NOT NULL,
	"parent_span_id" text,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'ok' NOT NULL,
	"work_id" text,
	"execution_id" text,
	"control_flow_version" text,
	"step_id" text,
	"team_id" text,
	"start_time_ms" bigint NOT NULL,
	"end_time_ms" bigint NOT NULL,
	"duration_ms" bigint NOT NULL,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"events" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_trace_span" PRIMARY KEY("id"),
	CONSTRAINT "ck_trace_span_id" CHECK ("id" ~ '^spn_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_trace_span_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_trace_span_kind" CHECK ("kind" in ('step_run', 'gate_wait', 'model_call', 'workflow', 'internal')),
	CONSTRAINT "ck_trace_span_status" CHECK ("status" in ('ok', 'error', 'unset')),
	CONSTRAINT "ck_trace_span_duration_non_negative" CHECK ("duration_ms" >= 0),
	CONSTRAINT "ck_trace_span_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_trace_span_org_trace_span" ON "insight"."trace_span" USING btree ("org_id","trace_id","span_id");
--> statement-breakpoint
CREATE INDEX "ix_trace_span_org_work_start" ON "insight"."trace_span" USING btree ("org_id","work_id","start_time_ms");
--> statement-breakpoint
CREATE INDEX "ix_trace_span_org_team_start" ON "insight"."trace_span" USING btree ("org_id","team_id","start_time_ms");
--> statement-breakpoint
CREATE TABLE "insight"."telemetry_log" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"logged_at" timestamp with time zone NOT NULL,
	"level" text NOT NULL,
	"component" text NOT NULL,
	"plugin" text NOT NULL,
	"trace_id" text NOT NULL,
	"span_id" text NOT NULL,
	"work_id" text,
	"execution_id" text,
	"step_id" text,
	"team_id" text,
	"message" text NOT NULL,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_telemetry_log" PRIMARY KEY("id"),
	CONSTRAINT "ck_telemetry_log_id" CHECK ("id" ~ '^tlg_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_telemetry_log_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_telemetry_log_level" CHECK ("level" in ('debug', 'info', 'warn', 'error', 'fatal')),
	CONSTRAINT "ck_telemetry_log_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_telemetry_log_org_trace_logged" ON "insight"."telemetry_log" USING btree ("org_id","trace_id","logged_at");
--> statement-breakpoint
CREATE INDEX "ix_telemetry_log_org_work_logged" ON "insight"."telemetry_log" USING btree ("org_id","work_id","logged_at");
--> statement-breakpoint
CREATE TABLE "insight"."metric_sample" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"value" numeric NOT NULL,
	"unit" text DEFAULT 'ms' NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"work_id" text,
	"execution_id" text,
	"team_id" text,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_metric_sample" PRIMARY KEY("id"),
	CONSTRAINT "ck_metric_sample_id" CHECK ("id" ~ '^mtr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_metric_sample_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_metric_sample_name_length" CHECK (char_length("name") >= 1 and char_length("name") <= 120),
	CONSTRAINT "ck_metric_sample_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_metric_sample_org_name_recorded" ON "insight"."metric_sample" USING btree ("org_id","name","recorded_at");
