CREATE TABLE "connect"."writeback_receipt" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"action_kind" text NOT NULL,
	"repo" text NOT NULL,
	"external_object_id" text NOT NULL,
	"external_number" integer,
	"response_summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_writeback_receipt" PRIMARY KEY("id"),
	CONSTRAINT "fk_writeback_receipt_integration" FOREIGN KEY ("integration_id") REFERENCES "connect"."external_integration"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_writeback_receipt_id" CHECK ("connect"."writeback_receipt"."id" ~ '^wbk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_writeback_receipt_org_id" CHECK ("connect"."writeback_receipt"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_writeback_receipt_integration_id" CHECK ("connect"."writeback_receipt"."integration_id" ~ '^int_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_writeback_receipt_idempotency_key_length" CHECK (char_length("connect"."writeback_receipt"."idempotency_key") >= 1 and char_length("connect"."writeback_receipt"."idempotency_key") <= 256),
	CONSTRAINT "ck_writeback_receipt_action_kind" CHECK ("connect"."writeback_receipt"."action_kind" in ('issue_comment', 'pull_request_create', 'pull_request_reviewers')),
	CONSTRAINT "ck_writeback_receipt_repo_length" CHECK (char_length("connect"."writeback_receipt"."repo") >= 1 and char_length("connect"."writeback_receipt"."repo") <= 256),
	CONSTRAINT "ck_writeback_receipt_external_object_length" CHECK (char_length("connect"."writeback_receipt"."external_object_id") >= 1 and char_length("connect"."writeback_receipt"."external_object_id") <= 256),
	CONSTRAINT "ck_writeback_receipt_version_positive" CHECK ("connect"."writeback_receipt"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_writeback_receipt_org_idempotency_key" ON "connect"."writeback_receipt" USING btree ("org_id","idempotency_key");
--> statement-breakpoint
CREATE INDEX "ix_writeback_receipt_org_integration" ON "connect"."writeback_receipt" USING btree ("org_id","integration_id");
--> statement-breakpoint
CREATE TABLE "connect"."reconciliation_cursor" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"repo" text NOT NULL,
	"last_synced_at" timestamp with time zone NOT NULL,
	"last_run_status" text DEFAULT 'idle' NOT NULL,
	"last_run_events_emitted" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_reconciliation_cursor" PRIMARY KEY("id"),
	CONSTRAINT "fk_reconciliation_cursor_integration" FOREIGN KEY ("integration_id") REFERENCES "connect"."external_integration"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_reconciliation_cursor_id" CHECK ("connect"."reconciliation_cursor"."id" ~ '^rec_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_reconciliation_cursor_org_id" CHECK ("connect"."reconciliation_cursor"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_reconciliation_cursor_integration_id" CHECK ("connect"."reconciliation_cursor"."integration_id" ~ '^int_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_reconciliation_cursor_repo_length" CHECK (char_length("connect"."reconciliation_cursor"."repo") >= 1 and char_length("connect"."reconciliation_cursor"."repo") <= 256),
	CONSTRAINT "ck_reconciliation_cursor_status" CHECK ("connect"."reconciliation_cursor"."last_run_status" in ('idle', 'ok', 'failed')),
	CONSTRAINT "ck_reconciliation_cursor_events_nonneg" CHECK ("connect"."reconciliation_cursor"."last_run_events_emitted" >= 0),
	CONSTRAINT "ck_reconciliation_cursor_version_positive" CHECK ("connect"."reconciliation_cursor"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_reconciliation_cursor_org_integration_repo" ON "connect"."reconciliation_cursor" USING btree ("org_id","integration_id","repo");
