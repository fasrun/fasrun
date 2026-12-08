CREATE TABLE "connect"."external_integration" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"provider" text NOT NULL,
	"name" text NOT NULL,
	"scope" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"health_status" text DEFAULT 'unknown' NOT NULL,
	"disabled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_external_integration" PRIMARY KEY("id"),
	CONSTRAINT "ck_external_integration_id" CHECK ("connect"."external_integration"."id" ~ '^int_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_external_integration_org_id" CHECK ("connect"."external_integration"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_external_integration_provider" CHECK ("connect"."external_integration"."provider" in ('github', 'gitlab', 'jira')),
	CONSTRAINT "ck_external_integration_name_length" CHECK (char_length("connect"."external_integration"."name") >= 1 and char_length("connect"."external_integration"."name") <= 120),
	CONSTRAINT "ck_external_integration_health_status" CHECK ("connect"."external_integration"."health_status" in ('healthy', 'degraded', 'disabled', 'unknown')),
	CONSTRAINT "ck_external_integration_version_positive" CHECK ("connect"."external_integration"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_external_integration_org_name" ON "connect"."external_integration" USING btree ("org_id","name");
--> statement-breakpoint
CREATE INDEX "ix_external_integration_org_provider" ON "connect"."external_integration" USING btree ("org_id","provider");
--> statement-breakpoint
CREATE TABLE "connect"."integration_secret" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"secret_kind" text NOT NULL,
	"master_key_id" text NOT NULL,
	"encrypted_dek" text NOT NULL,
	"dek_iv" text NOT NULL,
	"dek_auth_tag" text NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"key_fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_integration_secret" PRIMARY KEY("id"),
	CONSTRAINT "fk_integration_secret_integration" FOREIGN KEY ("integration_id") REFERENCES "connect"."external_integration"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_integration_secret_id" CHECK ("connect"."integration_secret"."id" ~ '^sec_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_integration_secret_org_id" CHECK ("connect"."integration_secret"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_integration_secret_integration_id" CHECK ("connect"."integration_secret"."integration_id" ~ '^int_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_integration_secret_kind" CHECK ("connect"."integration_secret"."secret_kind" in ('private_key', 'webhook_secret', 'access_token')),
	CONSTRAINT "ck_integration_secret_master_key_id_length" CHECK (char_length("connect"."integration_secret"."master_key_id") >= 1 and char_length("connect"."integration_secret"."master_key_id") <= 64),
	CONSTRAINT "ck_integration_secret_encrypted_dek_nonempty" CHECK (char_length("connect"."integration_secret"."encrypted_dek") >= 1),
	CONSTRAINT "ck_integration_secret_dek_iv_nonempty" CHECK (char_length("connect"."integration_secret"."dek_iv") >= 1),
	CONSTRAINT "ck_integration_secret_dek_auth_tag_nonempty" CHECK (char_length("connect"."integration_secret"."dek_auth_tag") >= 1),
	CONSTRAINT "ck_integration_secret_ciphertext_nonempty" CHECK (char_length("connect"."integration_secret"."ciphertext") >= 1),
	CONSTRAINT "ck_integration_secret_iv_nonempty" CHECK (char_length("connect"."integration_secret"."iv") >= 1),
	CONSTRAINT "ck_integration_secret_auth_tag_nonempty" CHECK (char_length("connect"."integration_secret"."auth_tag") >= 1),
	CONSTRAINT "ck_integration_secret_fingerprint_length" CHECK (char_length("connect"."integration_secret"."key_fingerprint") >= 1 and char_length("connect"."integration_secret"."key_fingerprint") <= 128),
	CONSTRAINT "ck_integration_secret_version_positive" CHECK ("connect"."integration_secret"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_integration_secret_org_integration_kind" ON "connect"."integration_secret" USING btree ("org_id","integration_id","secret_kind");
--> statement-breakpoint
CREATE INDEX "ix_integration_secret_org_integration" ON "connect"."integration_secret" USING btree ("org_id","integration_id");
