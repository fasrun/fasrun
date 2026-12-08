CREATE TABLE "identity"."team" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"sync_source" text DEFAULT 'manual' NOT NULL,
	"deactivated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_team" PRIMARY KEY("id"),
	CONSTRAINT "ck_team_id" CHECK ("identity"."team"."id" ~ '^tem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_team_org_id" CHECK ("identity"."team"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_team_name_length" CHECK (char_length("identity"."team"."name") >= 1 and char_length("identity"."team"."name") <= 200),
	CONSTRAINT "ck_team_slug_length" CHECK (char_length("identity"."team"."slug") >= 1 and char_length("identity"."team"."slug") <= 100),
	CONSTRAINT "ck_team_sync_source" CHECK ("identity"."team"."sync_source" in ('manual', 'idp', 'scim')),
	CONSTRAINT "ck_team_version_positive" CHECK ("identity"."team"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_team_org_slug" ON "identity"."team" USING btree ("org_id","slug");
--> statement-breakpoint
CREATE INDEX "ix_team_org_created_id" ON "identity"."team" USING btree ("org_id","created_at","id");
--> statement-breakpoint
CREATE TABLE "identity"."member" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"source" text DEFAULT 'idp' NOT NULL,
	"external_subject" text,
	"deactivated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_member" PRIMARY KEY("id"),
	CONSTRAINT "ck_member_id" CHECK ("identity"."member"."id" ~ '^mem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_member_org_id" CHECK ("identity"."member"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_member_name_length" CHECK (char_length("identity"."member"."name") >= 1 and char_length("identity"."member"."name") <= 200),
	CONSTRAINT "ck_member_email_length" CHECK (char_length("identity"."member"."email") >= 3 and char_length("identity"."member"."email") <= 320),
	CONSTRAINT "ck_member_source" CHECK ("identity"."member"."source" in ('idp', 'invite', 'local')),
	CONSTRAINT "ck_member_version_positive" CHECK ("identity"."member"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_member_org_email" ON "identity"."member" USING btree ("org_id","email");
--> statement-breakpoint
CREATE INDEX "ix_member_org_external_subject" ON "identity"."member" USING btree ("org_id","external_subject");
--> statement-breakpoint
CREATE INDEX "ix_member_org_created_id" ON "identity"."member" USING btree ("org_id","created_at","id");
--> statement-breakpoint
CREATE TABLE "identity"."team_member" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"member_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_team_member" PRIMARY KEY("id"),
	CONSTRAINT "fk_team_member_team" FOREIGN KEY ("team_id") REFERENCES "identity"."team"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "fk_team_member_member" FOREIGN KEY ("member_id") REFERENCES "identity"."member"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_team_member_id" CHECK ("identity"."team_member"."id" ~ '^tmb_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_team_member_org_id" CHECK ("identity"."team_member"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_team_member_team_id" CHECK ("identity"."team_member"."team_id" ~ '^tem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_team_member_member_id" CHECK ("identity"."team_member"."member_id" ~ '^mem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_team_member_version_positive" CHECK ("identity"."team_member"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_team_member_org_team_member" ON "identity"."team_member" USING btree ("org_id","team_id","member_id");
--> statement-breakpoint
CREATE INDEX "ix_team_member_org_member" ON "identity"."team_member" USING btree ("org_id","member_id");
--> statement-breakpoint
CREATE TABLE "identity"."external_account_link" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"member_id" text,
	"provider" text NOT NULL,
	"external_user_id" text NOT NULL,
	"external_username" text,
	"status" text DEFAULT 'pending_confirmation' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_external_account_link" PRIMARY KEY("id"),
	CONSTRAINT "fk_external_account_link_member" FOREIGN KEY ("member_id") REFERENCES "identity"."member"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_external_account_link_id" CHECK ("identity"."external_account_link"."id" ~ '^eal_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_external_account_link_org_id" CHECK ("identity"."external_account_link"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_external_account_link_provider_length" CHECK (char_length("identity"."external_account_link"."provider") >= 1 and char_length("identity"."external_account_link"."provider") <= 64),
	CONSTRAINT "ck_external_account_link_ext_id_length" CHECK (char_length("identity"."external_account_link"."external_user_id") >= 1 and char_length("identity"."external_account_link"."external_user_id") <= 200),
	CONSTRAINT "ck_external_account_link_status" CHECK ("identity"."external_account_link"."status" in ('linked', 'pending_confirmation')),
	CONSTRAINT "ck_external_account_link_version_positive" CHECK ("identity"."external_account_link"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_external_account_link_org_provider_user" ON "identity"."external_account_link" USING btree ("org_id","provider","external_user_id");
--> statement-breakpoint
CREATE INDEX "ix_external_account_link_org_member" ON "identity"."external_account_link" USING btree ("org_id","member_id");
--> statement-breakpoint
CREATE TABLE "identity"."local_admin_account" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"totp_secret_encrypted" text NOT NULL,
	"deactivated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_local_admin_account" PRIMARY KEY("id"),
	CONSTRAINT "ck_local_admin_account_id" CHECK ("identity"."local_admin_account"."id" ~ '^lad_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_local_admin_account_org_id" CHECK ("identity"."local_admin_account"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_local_admin_account_username_length" CHECK (char_length("identity"."local_admin_account"."username") >= 1 and char_length("identity"."local_admin_account"."username") <= 100),
	CONSTRAINT "ck_local_admin_account_version_positive" CHECK ("identity"."local_admin_account"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_local_admin_account_org_username" ON "identity"."local_admin_account" USING btree ("org_id","username");
