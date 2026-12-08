CREATE SCHEMA IF NOT EXISTS "governance";
--> statement-breakpoint
CREATE TABLE "governance"."audit_event" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"seq" bigint NOT NULL,
	"action" text NOT NULL,
	"actor_id" text NOT NULL,
	"actor_display" text,
	"request_id" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"prev_hash" text NOT NULL,
	"event_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "pk_audit_event" PRIMARY KEY("id"),
	CONSTRAINT "ck_audit_event_id" CHECK ("governance"."audit_event"."id" ~ '^aud_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_audit_event_org_id" CHECK ("governance"."audit_event"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_audit_event_seq_positive" CHECK ("governance"."audit_event"."seq" >= 1),
	CONSTRAINT "ck_audit_event_action_length" CHECK (char_length("governance"."audit_event"."action") >= 1 and char_length("governance"."audit_event"."action") <= 200),
	CONSTRAINT "ck_audit_event_actor_id_length" CHECK (char_length("governance"."audit_event"."actor_id") >= 1 and char_length("governance"."audit_event"."actor_id") <= 200),
	CONSTRAINT "ck_audit_event_request_id_length" CHECK (char_length("governance"."audit_event"."request_id") >= 1 and char_length("governance"."audit_event"."request_id") <= 200),
	CONSTRAINT "ck_audit_event_prev_hash_hex" CHECK ("governance"."audit_event"."prev_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_audit_event_event_hash_hex" CHECK ("governance"."audit_event"."event_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_audit_event_org_seq" ON "governance"."audit_event" USING btree ("org_id","seq");
--> statement-breakpoint
CREATE INDEX "ix_audit_event_org_created_id" ON "governance"."audit_event" USING btree ("org_id","created_at","id");
