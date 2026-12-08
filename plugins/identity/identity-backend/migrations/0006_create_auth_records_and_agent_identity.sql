CREATE TABLE "identity"."authorization_record" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"policy_version" text NOT NULL,
	"scope_type" text NOT NULL,
	"scope_ref_id" text NOT NULL,
	"request_strength" text NOT NULL,
	"matched_rule" text NOT NULL,
	"principal_id" text NOT NULL,
	"source" text NOT NULL,
	"granted_permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"receive_scope" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "pk_authorization_record" PRIMARY KEY("id"),
	CONSTRAINT "ck_authorization_record_id" CHECK ("identity"."authorization_record"."id" ~ '^auth_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_authorization_record_org_id" CHECK ("identity"."authorization_record"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_authorization_record_policy_version_length" CHECK (char_length("identity"."authorization_record"."policy_version") >= 1 and char_length("identity"."authorization_record"."policy_version") <= 64),
	CONSTRAINT "ck_authorization_record_scope_type" CHECK ("identity"."authorization_record"."scope_type" in ('platform', 'organization', 'team', 'project', 'personal')),
	CONSTRAINT "ck_authorization_record_scope_ref_length" CHECK (char_length("identity"."authorization_record"."scope_ref_id") >= 1 and char_length("identity"."authorization_record"."scope_ref_id") <= 128),
	CONSTRAINT "ck_authorization_record_request_strength" CHECK ("identity"."authorization_record"."request_strength" in ('explicit', 'inferred')),
	CONSTRAINT "ck_authorization_record_matched_rule_length" CHECK (char_length("identity"."authorization_record"."matched_rule") >= 1 and char_length("identity"."authorization_record"."matched_rule") <= 128),
	CONSTRAINT "ck_authorization_record_principal_id_length" CHECK (char_length("identity"."authorization_record"."principal_id") >= 1 and char_length("identity"."authorization_record"."principal_id") <= 128),
	CONSTRAINT "ck_authorization_record_source_length" CHECK (char_length("identity"."authorization_record"."source") >= 1 and char_length("identity"."authorization_record"."source") <= 128)
);
--> statement-breakpoint
CREATE INDEX "ix_authorization_record_org_principal" ON "identity"."authorization_record" USING btree ("org_id","principal_id");
--> statement-breakpoint
CREATE INDEX "ix_authorization_record_org_created_id" ON "identity"."authorization_record" USING btree ("org_id","created_at","id");
--> statement-breakpoint
CREATE TABLE "identity"."authorization_revocation" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"authorization_record_id" text NOT NULL,
	"reason" text NOT NULL,
	"revoked_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "pk_authorization_revocation" PRIMARY KEY("id"),
	CONSTRAINT "fk_authorization_revocation_record" FOREIGN KEY ("authorization_record_id") REFERENCES "identity"."authorization_record"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_authorization_revocation_id" CHECK ("identity"."authorization_revocation"."id" ~ '^arv_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_authorization_revocation_org_id" CHECK ("identity"."authorization_revocation"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_authorization_revocation_authorization_record_id" CHECK ("identity"."authorization_revocation"."authorization_record_id" ~ '^auth_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_authorization_revocation_reason_length" CHECK (char_length("identity"."authorization_revocation"."reason") >= 1 and char_length("identity"."authorization_revocation"."reason") <= 500),
	CONSTRAINT "ck_authorization_revocation_revoked_by_length" CHECK (char_length("identity"."authorization_revocation"."revoked_by") >= 1 and char_length("identity"."authorization_revocation"."revoked_by") <= 128)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_authorization_revocation_org_record" ON "identity"."authorization_revocation" USING btree ("org_id","authorization_record_id");
--> statement-breakpoint
CREATE TABLE "identity"."agent_identity" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text NOT NULL,
	"execution_id" text NOT NULL,
	"authorization_record_id" text NOT NULL,
	"trigger_member_id" text NOT NULL,
	"granted_permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_agent_identity" PRIMARY KEY("id"),
	CONSTRAINT "fk_agent_identity_authorization_record" FOREIGN KEY ("authorization_record_id") REFERENCES "identity"."authorization_record"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_agent_identity_id" CHECK ("identity"."agent_identity"."id" ~ '^agt_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_agent_identity_org_id" CHECK ("identity"."agent_identity"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_agent_identity_work_id" CHECK ("identity"."agent_identity"."work_id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_agent_identity_authorization_record_id" CHECK ("identity"."agent_identity"."authorization_record_id" ~ '^auth_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_agent_identity_trigger_member_id" CHECK ("identity"."agent_identity"."trigger_member_id" ~ '^mem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_agent_identity_execution_id_length" CHECK (char_length("identity"."agent_identity"."execution_id") >= 1 and char_length("identity"."agent_identity"."execution_id") <= 128),
	CONSTRAINT "ck_agent_identity_version_positive" CHECK ("identity"."agent_identity"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_agent_identity_org_execution" ON "identity"."agent_identity" USING btree ("org_id","execution_id");
--> statement-breakpoint
CREATE INDEX "ix_agent_identity_org_auth_record" ON "identity"."agent_identity" USING btree ("org_id","authorization_record_id");
--> statement-breakpoint
CREATE INDEX "ix_agent_identity_org_work" ON "identity"."agent_identity" USING btree ("org_id","work_id");
