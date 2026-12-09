CREATE TABLE "connect"."model_call_record" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text NOT NULL,
	"execution_run_id" text NOT NULL,
	"call_mode" text DEFAULT 'team_api' NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"scoped_key_id" text,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"estimated_cost_cents" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_model_call_record" PRIMARY KEY("id"),
	CONSTRAINT "ck_model_call_record_id" CHECK ("connect"."model_call_record"."id" ~ '^mcr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_model_call_record_org_id" CHECK ("connect"."model_call_record"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_model_call_record_work_id" CHECK ("connect"."model_call_record"."work_id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_model_call_record_execution_run_id" CHECK ("connect"."model_call_record"."execution_run_id" ~ '^run_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_model_call_record_call_mode" CHECK ("connect"."model_call_record"."call_mode" in ('personal_subscription', 'team_api')),
	CONSTRAINT "ck_model_call_record_provider_length" CHECK (char_length("connect"."model_call_record"."provider") >= 1 and char_length("connect"."model_call_record"."provider") <= 64),
	CONSTRAINT "ck_model_call_record_model_length" CHECK (char_length("connect"."model_call_record"."model") >= 1 and char_length("connect"."model_call_record"."model") <= 128),
	CONSTRAINT "ck_model_call_record_prompt_tokens_nonneg" CHECK ("connect"."model_call_record"."prompt_tokens" >= 0),
	CONSTRAINT "ck_model_call_record_completion_tokens_nonneg" CHECK ("connect"."model_call_record"."completion_tokens" >= 0),
	CONSTRAINT "ck_model_call_record_cost_nonneg" CHECK ("connect"."model_call_record"."estimated_cost_cents" >= 0),
	CONSTRAINT "ck_model_call_record_status" CHECK ("connect"."model_call_record"."status" in ('active', 'completed', 'revoked', 'rejected')),
	CONSTRAINT "ck_model_call_record_version_positive" CHECK ("connect"."model_call_record"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_model_call_record_org_work" ON "connect"."model_call_record" USING btree ("org_id","work_id");
--> statement-breakpoint
CREATE INDEX "ix_model_call_record_org_run" ON "connect"."model_call_record" USING btree ("org_id","execution_run_id");
