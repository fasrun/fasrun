CREATE TABLE "identity"."role_assignment" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"member_id" text NOT NULL,
	"role_code" text NOT NULL,
	"scope_type" text NOT NULL,
	"scope_ref_id" text NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_role_assignment" PRIMARY KEY("id"),
	CONSTRAINT "fk_role_assignment_member" FOREIGN KEY ("member_id") REFERENCES "identity"."member"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_role_assignment_id" CHECK ("identity"."role_assignment"."id" ~ '^ras_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_role_assignment_org_id" CHECK ("identity"."role_assignment"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_role_assignment_member_id" CHECK ("identity"."role_assignment"."member_id" ~ '^mem_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_role_assignment_role_code_length" CHECK (char_length("identity"."role_assignment"."role_code") >= 1 and char_length("identity"."role_assignment"."role_code") <= 64),
	CONSTRAINT "ck_role_assignment_scope_type" CHECK ("identity"."role_assignment"."scope_type" in ('platform', 'organization', 'team', 'project', 'personal')),
	CONSTRAINT "ck_role_assignment_scope_ref_length" CHECK (char_length("identity"."role_assignment"."scope_ref_id") >= 1 and char_length("identity"."role_assignment"."scope_ref_id") <= 128),
	CONSTRAINT "ck_role_assignment_version_positive" CHECK ("identity"."role_assignment"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_role_assignment_org_member_role_scope" ON "identity"."role_assignment" USING btree ("org_id","member_id","role_code","scope_type","scope_ref_id");
--> statement-breakpoint
CREATE INDEX "ix_role_assignment_org_member" ON "identity"."role_assignment" USING btree ("org_id","member_id");
--> statement-breakpoint
CREATE TABLE "identity"."permission_rule" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"rule_key" text NOT NULL,
	"permission" text NOT NULL,
	"granted_roles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dynamic_domains" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"additional_check" jsonb,
	"additional_check_note" text,
	"is_builtin" boolean DEFAULT false NOT NULL,
	"is_customized" boolean DEFAULT false NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_permission_rule" PRIMARY KEY("id"),
	CONSTRAINT "ck_permission_rule_id" CHECK ("identity"."permission_rule"."id" ~ '^prm_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_permission_rule_org_id" CHECK ("identity"."permission_rule"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_permission_rule_key_length" CHECK (char_length("identity"."permission_rule"."rule_key") >= 1 and char_length("identity"."permission_rule"."rule_key") <= 120),
	CONSTRAINT "ck_permission_rule_permission_length" CHECK (char_length("identity"."permission_rule"."permission") >= 1 and char_length("identity"."permission_rule"."permission") <= 120),
	CONSTRAINT "ck_permission_rule_version_positive" CHECK ("identity"."permission_rule"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_permission_rule_org_key" ON "identity"."permission_rule" USING btree ("org_id","rule_key");
--> statement-breakpoint
CREATE INDEX "ix_permission_rule_org_permission" ON "identity"."permission_rule" USING btree ("org_id","permission");
