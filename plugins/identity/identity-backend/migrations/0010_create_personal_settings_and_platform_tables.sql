ALTER TABLE "identity"."organization" ADD COLUMN "archived_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "identity"."organization" ADD COLUMN "retention_cleanup_after" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "identity"."organization" ADD COLUMN "max_pat_days" integer DEFAULT 90 NOT NULL;
--> statement-breakpoint
ALTER TABLE "identity"."organization"
  ADD CONSTRAINT "ck_organization_max_pat_days"
  CHECK ("max_pat_days" >= 1 and "max_pat_days" <= 90) NOT VALID;
--> statement-breakpoint
CREATE TABLE "identity"."member_preference" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"member_id" text NOT NULL,
	"timezone" text DEFAULT 'Asia/Shanghai' NOT NULL,
	"theme" text DEFAULT 'system' NOT NULL,
	"default_org_id" text,
	"default_team_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_member_preference" PRIMARY KEY("id"),
	CONSTRAINT "fk_member_preference_member" FOREIGN KEY ("member_id") REFERENCES "identity"."member"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_member_preference_id" CHECK ("identity"."member_preference"."id" ~ '^mpr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_member_preference_org_id" CHECK ("identity"."member_preference"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_member_preference_member_id" CHECK ("identity"."member_preference"."member_id" ~ '^mem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_member_preference_timezone_length" CHECK (char_length("identity"."member_preference"."timezone") >= 1 and char_length("identity"."member_preference"."timezone") <= 80),
	CONSTRAINT "ck_member_preference_theme" CHECK ("identity"."member_preference"."theme" in ('light', 'dark', 'system')),
	CONSTRAINT "ck_member_preference_version_positive" CHECK ("identity"."member_preference"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_member_preference_org_member" ON "identity"."member_preference" USING btree ("org_id","member_id");
--> statement-breakpoint
CREATE TABLE "identity"."personal_access_token" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"member_id" text NOT NULL,
	"name" text NOT NULL,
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
	CONSTRAINT "pk_personal_access_token" PRIMARY KEY("id"),
	CONSTRAINT "fk_personal_access_token_member" FOREIGN KEY ("member_id") REFERENCES "identity"."member"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_personal_access_token_id" CHECK ("identity"."personal_access_token"."id" ~ '^pat_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_personal_access_token_org_id" CHECK ("identity"."personal_access_token"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_personal_access_token_member_id" CHECK ("identity"."personal_access_token"."member_id" ~ '^mem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_personal_access_token_name_length" CHECK (char_length("identity"."personal_access_token"."name") >= 1 and char_length("identity"."personal_access_token"."name") <= 120),
	CONSTRAINT "ck_personal_access_token_prefix_length" CHECK (char_length("identity"."personal_access_token"."token_prefix") >= 1 and char_length("identity"."personal_access_token"."token_prefix") <= 48),
	CONSTRAINT "ck_personal_access_token_hash_length" CHECK (char_length("identity"."personal_access_token"."token_hash") = 64),
	CONSTRAINT "ck_personal_access_token_version_positive" CHECK ("identity"."personal_access_token"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_personal_access_token_org_hash" ON "identity"."personal_access_token" USING btree ("org_id","token_hash");
--> statement-breakpoint
CREATE INDEX "ix_personal_access_token_org_member" ON "identity"."personal_access_token" USING btree ("org_id","member_id");
--> statement-breakpoint
CREATE TABLE "identity"."authorized_client" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"member_id" text NOT NULL,
	"client_id" text NOT NULL,
	"client_name" text NOT NULL,
	"scopes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_authorized_client" PRIMARY KEY("id"),
	CONSTRAINT "fk_authorized_client_member" FOREIGN KEY ("member_id") REFERENCES "identity"."member"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_authorized_client_id" CHECK ("identity"."authorized_client"."id" ~ '^acl_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_authorized_client_org_id" CHECK ("identity"."authorized_client"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_authorized_client_member_id" CHECK ("identity"."authorized_client"."member_id" ~ '^mem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_authorized_client_client_id_length" CHECK (char_length("identity"."authorized_client"."client_id") >= 1 and char_length("identity"."authorized_client"."client_id") <= 128),
	CONSTRAINT "ck_authorized_client_client_name_length" CHECK (char_length("identity"."authorized_client"."client_name") >= 1 and char_length("identity"."authorized_client"."client_name") <= 200),
	CONSTRAINT "ck_authorized_client_version_positive" CHECK ("identity"."authorized_client"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_authorized_client_org_member_client" ON "identity"."authorized_client" USING btree ("org_id","member_id","client_id");
--> statement-breakpoint
CREATE INDEX "ix_authorized_client_org_member" ON "identity"."authorized_client" USING btree ("org_id","member_id");
--> statement-breakpoint
CREATE TABLE "identity"."platform_setting" (
	"id" text NOT NULL,
	"setting_key" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_platform_setting" PRIMARY KEY("id"),
	CONSTRAINT "ck_platform_setting_id" CHECK ("identity"."platform_setting"."id" ~ '^pls_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_platform_setting_key_length" CHECK (char_length("identity"."platform_setting"."setting_key") >= 1 and char_length("identity"."platform_setting"."setting_key") <= 120),
	CONSTRAINT "ck_platform_setting_version_positive" CHECK ("identity"."platform_setting"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_platform_setting_key" ON "identity"."platform_setting" USING btree ("setting_key");
--> statement-breakpoint
CREATE TABLE "identity"."platform_release_record" (
	"id" text NOT NULL,
	"component_version" text NOT NULL,
	"release_type" text NOT NULL,
	"min_node_version" text NOT NULL,
	"max_node_version" text,
	"staging_acceptance_status" text DEFAULT 'not_run' NOT NULL,
	"staging_acceptance_ref" text,
	"staging_accepted_at" timestamp with time zone,
	"approval_status" text DEFAULT 'draft' NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_platform_release_record" PRIMARY KEY("id"),
	CONSTRAINT "ck_platform_release_record_id" CHECK ("identity"."platform_release_record"."id" ~ '^plr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_platform_release_record_version_length" CHECK (char_length("identity"."platform_release_record"."component_version") >= 1 and char_length("identity"."platform_release_record"."component_version") <= 64),
	CONSTRAINT "ck_platform_release_record_type" CHECK ("identity"."platform_release_record"."release_type" in ('patch', 'minor', 'major')),
	CONSTRAINT "ck_platform_release_record_min_node_length" CHECK (char_length("identity"."platform_release_record"."min_node_version") >= 1 and char_length("identity"."platform_release_record"."min_node_version") <= 64),
	CONSTRAINT "ck_platform_release_record_staging_status" CHECK ("identity"."platform_release_record"."staging_acceptance_status" in ('not_run', 'failed', 'passed')),
	CONSTRAINT "ck_platform_release_record_approval_status" CHECK ("identity"."platform_release_record"."approval_status" in ('draft', 'approved', 'rolled_out', 'rejected')),
	CONSTRAINT "ck_platform_release_record_notes_length" CHECK (char_length("identity"."platform_release_record"."notes") <= 2000),
	CONSTRAINT "ck_platform_release_record_version_positive" CHECK ("identity"."platform_release_record"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_platform_release_record_created" ON "identity"."platform_release_record" USING btree ("created_at","id");
--> statement-breakpoint
CREATE TABLE "identity"."platform_backup_status" (
	"id" text NOT NULL,
	"last_full_backup_at" timestamp with time zone,
	"wal_archive_healthy" boolean DEFAULT true NOT NULL,
	"wal_archive_failed_count" integer DEFAULT 0 NOT NULL,
	"object_storage_last_backup_at" timestamp with time zone,
	"last_drill_at" timestamp with time zone,
	"last_drill_status" text DEFAULT 'not_run' NOT NULL,
	"offline_key_custodians" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_platform_backup_status" PRIMARY KEY("id"),
	CONSTRAINT "ck_platform_backup_status_id" CHECK ("identity"."platform_backup_status"."id" ~ '^pbs_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_platform_backup_status_wal_failed_nonneg" CHECK ("identity"."platform_backup_status"."wal_archive_failed_count" >= 0),
	CONSTRAINT "ck_platform_backup_status_drill_status" CHECK ("identity"."platform_backup_status"."last_drill_status" in ('not_run', 'passed', 'failed')),
	CONSTRAINT "ck_platform_backup_status_notes_length" CHECK (char_length("identity"."platform_backup_status"."notes") <= 2000),
	CONSTRAINT "ck_platform_backup_status_version_positive" CHECK ("identity"."platform_backup_status"."version" >= 1)
);
