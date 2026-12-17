-- Create connect.webhook_subscription and connect.webhook_delivery tables for CloudEvents 1.0 HMAC external webhook delivery (SF-9 T005, D-5, R-connect-009.S2).
CREATE TABLE "connect"."webhook_subscription" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "name" text NOT NULL,
  "target_url" text NOT NULL,
  "event_types" jsonb DEFAULT '["dev.fasrun.work.status.changed"]'::jsonb NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "secret_master_key_id" text NOT NULL,
  "secret_encrypted_dek" text NOT NULL,
  "secret_dek_iv" text NOT NULL,
  "secret_dek_auth_tag" text NOT NULL,
  "secret_ciphertext" text NOT NULL,
  "secret_iv" text NOT NULL,
  "secret_auth_tag" text NOT NULL,
  "secret_fingerprint" text NOT NULL,
  "max_attempts" integer DEFAULT 5 NOT NULL,
  "initial_backoff_ms" integer DEFAULT 1000 NOT NULL,
  "disabled_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_webhook_subscription" PRIMARY KEY ("id"),
  CONSTRAINT "ck_webhook_subscription_id" CHECK ("id" ~ '^whs_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_webhook_subscription_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_webhook_subscription_name_length" CHECK (char_length("name") >= 1 and char_length("name") <= 120),
  CONSTRAINT "ck_webhook_subscription_target_url_length" CHECK (char_length("target_url") >= 8 and char_length("target_url") <= 2048),
  CONSTRAINT "ck_webhook_subscription_master_key_id_length" CHECK (char_length("secret_master_key_id") >= 1 and char_length("secret_master_key_id") <= 64),
  CONSTRAINT "ck_webhook_subscription_encrypted_dek_nonempty" CHECK (char_length("secret_encrypted_dek") >= 1),
  CONSTRAINT "ck_webhook_subscription_dek_iv_nonempty" CHECK (char_length("secret_dek_iv") >= 1),
  CONSTRAINT "ck_webhook_subscription_dek_auth_tag_nonempty" CHECK (char_length("secret_dek_auth_tag") >= 1),
  CONSTRAINT "ck_webhook_subscription_ciphertext_nonempty" CHECK (char_length("secret_ciphertext") >= 1),
  CONSTRAINT "ck_webhook_subscription_iv_nonempty" CHECK (char_length("secret_iv") >= 1),
  CONSTRAINT "ck_webhook_subscription_auth_tag_nonempty" CHECK (char_length("secret_auth_tag") >= 1),
  CONSTRAINT "ck_webhook_subscription_fingerprint_length" CHECK (char_length("secret_fingerprint") >= 1 and char_length("secret_fingerprint") <= 128),
  CONSTRAINT "ck_webhook_subscription_max_attempts_range" CHECK ("max_attempts" >= 1 and "max_attempts" <= 20),
  CONSTRAINT "ck_webhook_subscription_initial_backoff_range" CHECK ("initial_backoff_ms" >= 10 and "initial_backoff_ms" <= 60000),
  CONSTRAINT "ck_webhook_subscription_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_webhook_subscription_org_name" ON "connect"."webhook_subscription" USING btree ("org_id", "name");
--> statement-breakpoint
CREATE INDEX "ix_webhook_subscription_org_enabled" ON "connect"."webhook_subscription" USING btree ("org_id", "enabled");
--> statement-breakpoint
CREATE TABLE "connect"."webhook_delivery" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "subscription_id" text NOT NULL,
  "event_id" text NOT NULL,
  "event_type" text NOT NULL,
  "work_id" text,
  "cloudevent_payload" jsonb NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "max_attempts" integer DEFAULT 5 NOT NULL,
  "last_status_code" integer,
  "last_error" text,
  "next_attempt_at" timestamp with time zone,
  "delivered_at" timestamp with time zone,
  "workflow_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_webhook_delivery" PRIMARY KEY ("id"),
  CONSTRAINT "fk_webhook_delivery_subscription" FOREIGN KEY ("subscription_id") REFERENCES "connect"."webhook_subscription"("id"),
  CONSTRAINT "ck_webhook_delivery_id" CHECK ("id" ~ '^whd_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_webhook_delivery_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_webhook_delivery_subscription_id" CHECK ("subscription_id" ~ '^whs_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_webhook_delivery_event_id_length" CHECK (char_length("event_id") >= 1 and char_length("event_id") <= 128),
  CONSTRAINT "ck_webhook_delivery_event_type_length" CHECK (char_length("event_type") >= 1 and char_length("event_type") <= 128),
  CONSTRAINT "ck_webhook_delivery_status" CHECK ("status" in ('pending', 'retrying', 'delivered', 'failed')),
  CONSTRAINT "ck_webhook_delivery_attempt_count_nonneg" CHECK ("attempt_count" >= 0),
  CONSTRAINT "ck_webhook_delivery_max_attempts_range" CHECK ("max_attempts" >= 1 and "max_attempts" <= 20),
  CONSTRAINT "ck_webhook_delivery_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_webhook_delivery_org_sub_event" ON "connect"."webhook_delivery" USING btree ("org_id", "subscription_id", "event_id");
--> statement-breakpoint
CREATE INDEX "ix_webhook_delivery_org_status" ON "connect"."webhook_delivery" USING btree ("org_id", "status");
