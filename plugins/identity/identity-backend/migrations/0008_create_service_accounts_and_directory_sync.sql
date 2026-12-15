CREATE TABLE "identity"."service_account" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"scope_type" text NOT NULL,
	"scope_ref_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"deactivated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_service_account" PRIMARY KEY("id"),
	CONSTRAINT "ck_service_account_id" CHECK ("identity"."service_account"."id" ~ '^sac_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_service_account_org_id" CHECK ("identity"."service_account"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_service_account_scope_type" CHECK ("identity"."service_account"."scope_type" in ('organization', 'team')),
	CONSTRAINT "ck_service_account_scope_ref_length" CHECK (char_length("identity"."service_account"."scope_ref_id") >= 1 and char_length("identity"."service_account"."scope_ref_id") <= 128),
	CONSTRAINT "ck_service_account_name_length" CHECK (char_length("identity"."service_account"."name") >= 1 and char_length("identity"."service_account"."name") <= 200),
	CONSTRAINT "ck_service_account_description_length" CHECK (char_length("identity"."service_account"."description") <= 1000),
	CONSTRAINT "ck_service_account_version_positive" CHECK ("identity"."service_account"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_service_account_org_scope_name" ON "identity"."service_account" USING btree ("org_id","scope_type","scope_ref_id","name");
--> statement-breakpoint
CREATE INDEX "ix_service_account_org_scope" ON "identity"."service_account" USING btree ("org_id","scope_type","scope_ref_id");
--> statement-breakpoint
CREATE TABLE "identity"."service_account_token" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"service_account_id" text NOT NULL,
	"token_prefix" text NOT NULL,
	"token_hash" text NOT NULL,
	"scopes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_service_account_token" PRIMARY KEY("id"),
	CONSTRAINT "fk_service_account_token_account" FOREIGN KEY ("service_account_id") REFERENCES "identity"."service_account"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_service_account_token_id" CHECK ("identity"."service_account_token"."id" ~ '^sat_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_service_account_token_org_id" CHECK ("identity"."service_account_token"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_service_account_token_service_account_id" CHECK ("identity"."service_account_token"."service_account_id" ~ '^sac_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_service_account_token_prefix_length" CHECK (char_length("identity"."service_account_token"."token_prefix") >= 1 and char_length("identity"."service_account_token"."token_prefix") <= 48),
	CONSTRAINT "ck_service_account_token_hash_length" CHECK (char_length("identity"."service_account_token"."token_hash") = 64),
	CONSTRAINT "ck_service_account_token_version_positive" CHECK ("identity"."service_account_token"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_service_account_token_org_hash" ON "identity"."service_account_token" USING btree ("org_id","token_hash");
--> statement-breakpoint
CREATE INDEX "ix_service_account_token_org_account" ON "identity"."service_account_token" USING btree ("org_id","service_account_id");
--> statement-breakpoint
CREATE TABLE "identity"."directory_sync_run" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"provider" text NOT NULL,
	"added_count" integer DEFAULT 0 NOT NULL,
	"deactivated_count" integer DEFAULT 0 NOT NULL,
	"pending_link_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'completed' NOT NULL,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_directory_sync_run" PRIMARY KEY("id"),
	CONSTRAINT "ck_directory_sync_run_id" CHECK ("identity"."directory_sync_run"."id" ~ '^dsr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_directory_sync_run_org_id" CHECK ("identity"."directory_sync_run"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_directory_sync_run_provider_length" CHECK (char_length("identity"."directory_sync_run"."provider") >= 1 and char_length("identity"."directory_sync_run"."provider") <= 64),
	CONSTRAINT "ck_directory_sync_run_added_nonneg" CHECK ("identity"."directory_sync_run"."added_count" >= 0),
	CONSTRAINT "ck_directory_sync_run_deactivated_nonneg" CHECK ("identity"."directory_sync_run"."deactivated_count" >= 0),
	CONSTRAINT "ck_directory_sync_run_pending_nonneg" CHECK ("identity"."directory_sync_run"."pending_link_count" >= 0),
	CONSTRAINT "ck_directory_sync_run_status" CHECK ("identity"."directory_sync_run"."status" in ('completed', 'partial', 'failed')),
	CONSTRAINT "ck_directory_sync_run_version_positive" CHECK ("identity"."directory_sync_run"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_directory_sync_run_org_created" ON "identity"."directory_sync_run" USING btree ("org_id","created_at","id");
