CREATE TABLE "governance"."budget_policy" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"scope_type" text NOT NULL,
	"scope_ref_id" text NOT NULL,
	"parent_policy_id" text,
	"currency" text DEFAULT 'USD' NOT NULL,
	"monthly_limit" numeric(18, 6) NOT NULL,
	"mode" text DEFAULT 'warn_only' NOT NULL,
	"warn_threshold_pct" integer DEFAULT 80 NOT NULL,
	"hard_threshold_pct" integer DEFAULT 100 NOT NULL,
	"downgrade_model_profile" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_budget_policy" PRIMARY KEY("id"),
	CONSTRAINT "ck_budget_policy_id" CHECK ("governance"."budget_policy"."id" ~ '^bdg_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_budget_policy_org_id" CHECK ("governance"."budget_policy"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_budget_policy_scope_type" CHECK ("governance"."budget_policy"."scope_type" in ('organization', 'team', 'project', 'member')),
	CONSTRAINT "ck_budget_policy_scope_ref_id_length" CHECK (char_length("governance"."budget_policy"."scope_ref_id") >= 1 and char_length("governance"."budget_policy"."scope_ref_id") <= 200),
	CONSTRAINT "ck_budget_policy_currency_length" CHECK (char_length("governance"."budget_policy"."currency") >= 3 and char_length("governance"."budget_policy"."currency") <= 10),
	CONSTRAINT "ck_budget_policy_monthly_limit_positive" CHECK ("governance"."budget_policy"."monthly_limit" > 0),
	CONSTRAINT "ck_budget_policy_mode" CHECK ("governance"."budget_policy"."mode" in ('warn_only', 'hard_limit')),
	CONSTRAINT "ck_budget_policy_warn_pct" CHECK ("governance"."budget_policy"."warn_threshold_pct" >= 1 and "governance"."budget_policy"."warn_threshold_pct" <= 100),
	CONSTRAINT "ck_budget_policy_hard_pct" CHECK ("governance"."budget_policy"."hard_threshold_pct" >= 1 and "governance"."budget_policy"."hard_threshold_pct" <= 100),
	CONSTRAINT "ck_budget_policy_created_by_length" CHECK (char_length("governance"."budget_policy"."created_by") >= 1 and char_length("governance"."budget_policy"."created_by") <= 200)
);
--> statement-breakpoint
CREATE TABLE "governance"."budget_release" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text NOT NULL,
	"execution_id" text NOT NULL,
	"budget_policy_id" text NOT NULL,
	"requested_by" text NOT NULL,
	"approved_by" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_budget_release" PRIMARY KEY("id"),
	CONSTRAINT "fk_budget_release_budget_policy_id" FOREIGN KEY ("budget_policy_id") REFERENCES "governance"."budget_policy"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_budget_release_id" CHECK ("governance"."budget_release"."id" ~ '^brl_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_budget_release_org_id" CHECK ("governance"."budget_release"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_budget_release_work_id_length" CHECK (char_length("governance"."budget_release"."work_id") >= 1 and char_length("governance"."budget_release"."work_id") <= 200),
	CONSTRAINT "ck_budget_release_execution_id_length" CHECK (char_length("governance"."budget_release"."execution_id") >= 1 and char_length("governance"."budget_release"."execution_id") <= 200),
	CONSTRAINT "ck_budget_release_requested_by_length" CHECK (char_length("governance"."budget_release"."requested_by") >= 1 and char_length("governance"."budget_release"."requested_by") <= 200),
	CONSTRAINT "ck_budget_release_status" CHECK ("governance"."budget_release"."status" in ('pending', 'approved', 'rejected')),
	CONSTRAINT "ck_budget_release_created_by_length" CHECK (char_length("governance"."budget_release"."created_by") >= 1 and char_length("governance"."budget_release"."created_by") <= 200)
);
--> statement-breakpoint
CREATE TABLE "governance"."security_policy" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"category" text NOT NULL,
	"scope_type" text DEFAULT 'organization' NOT NULL,
	"scope_ref_id" text NOT NULL,
	"name" text NOT NULL,
	"rule_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"proposed_by" text NOT NULL,
	"confirmed_by" text NOT NULL,
	"confirmed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_security_policy" PRIMARY KEY("id"),
	CONSTRAINT "ck_security_policy_id" CHECK ("governance"."security_policy"."id" ~ '^pol_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_security_policy_org_id" CHECK ("governance"."security_policy"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_security_policy_category" CHECK ("governance"."security_policy"."category" in ('content_exclusion', 'model_provider', 'mcp_tool', 'network_egress')),
	CONSTRAINT "ck_security_policy_scope_type" CHECK ("governance"."security_policy"."scope_type" in ('organization', 'team', 'project')),
	CONSTRAINT "ck_security_policy_scope_ref_id_length" CHECK (char_length("governance"."security_policy"."scope_ref_id") >= 1 and char_length("governance"."security_policy"."scope_ref_id") <= 200),
	CONSTRAINT "ck_security_policy_name_length" CHECK (char_length("governance"."security_policy"."name") >= 1 and char_length("governance"."security_policy"."name") <= 200),
	CONSTRAINT "ck_security_policy_status" CHECK ("governance"."security_policy"."status" in ('active', 'superseded')),
	CONSTRAINT "ck_security_policy_proposed_by_length" CHECK (char_length("governance"."security_policy"."proposed_by") >= 1 and char_length("governance"."security_policy"."proposed_by") <= 200),
	CONSTRAINT "ck_security_policy_confirmed_by_length" CHECK (char_length("governance"."security_policy"."confirmed_by") >= 1 and char_length("governance"."security_policy"."confirmed_by") <= 200),
	CONSTRAINT "ck_security_policy_sod_distinct" CHECK ("governance"."security_policy"."proposed_by" <> "governance"."security_policy"."confirmed_by"),
	CONSTRAINT "ck_security_policy_created_by_length" CHECK (char_length("governance"."security_policy"."created_by") >= 1 and char_length("governance"."security_policy"."created_by") <= 200)
);
--> statement-breakpoint
CREATE TABLE "governance"."security_policy_proposal" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"target_policy_id" text,
	"category" text NOT NULL,
	"scope_type" text DEFAULT 'organization' NOT NULL,
	"scope_ref_id" text NOT NULL,
	"name" text NOT NULL,
	"rule_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'proposed' NOT NULL,
	"proposed_by" text NOT NULL,
	"confirmed_by" text,
	"confirmed_at" timestamp with time zone,
	"decision_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_security_policy_proposal" PRIMARY KEY("id"),
	CONSTRAINT "fk_security_policy_proposal_target_policy_id" FOREIGN KEY ("target_policy_id") REFERENCES "governance"."security_policy"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_security_policy_proposal_id" CHECK ("governance"."security_policy_proposal"."id" ~ '^prp_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_security_policy_proposal_org_id" CHECK ("governance"."security_policy_proposal"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_security_policy_proposal_category" CHECK ("governance"."security_policy_proposal"."category" in ('content_exclusion', 'model_provider', 'mcp_tool', 'network_egress')),
	CONSTRAINT "ck_security_policy_proposal_scope_type" CHECK ("governance"."security_policy_proposal"."scope_type" in ('organization', 'team', 'project')),
	CONSTRAINT "ck_security_policy_proposal_scope_ref_id_length" CHECK (char_length("governance"."security_policy_proposal"."scope_ref_id") >= 1 and char_length("governance"."security_policy_proposal"."scope_ref_id") <= 200),
	CONSTRAINT "ck_security_policy_proposal_name_length" CHECK (char_length("governance"."security_policy_proposal"."name") >= 1 and char_length("governance"."security_policy_proposal"."name") <= 200),
	CONSTRAINT "ck_security_policy_proposal_status" CHECK ("governance"."security_policy_proposal"."status" in ('proposed', 'confirmed', 'rejected')),
	CONSTRAINT "ck_security_policy_proposal_proposed_by_length" CHECK (char_length("governance"."security_policy_proposal"."proposed_by") >= 1 and char_length("governance"."security_policy_proposal"."proposed_by") <= 200),
	CONSTRAINT "ck_security_policy_proposal_created_by_length" CHECK (char_length("governance"."security_policy_proposal"."created_by") >= 1 and char_length("governance"."security_policy_proposal"."created_by") <= 200)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_budget_policy_org_scope" ON "governance"."budget_policy" USING btree ("org_id","scope_type","scope_ref_id");
--> statement-breakpoint
CREATE INDEX "ix_budget_policy_org_created_id" ON "governance"."budget_policy" USING btree ("org_id","created_at","id");
--> statement-breakpoint
CREATE INDEX "ix_budget_release_org_status" ON "governance"."budget_release" USING btree ("org_id","status");
--> statement-breakpoint
CREATE INDEX "ix_budget_release_org_created_id" ON "governance"."budget_release" USING btree ("org_id","created_at","id");
--> statement-breakpoint
CREATE INDEX "ix_security_policy_org_category_status" ON "governance"."security_policy" USING btree ("org_id","category","status");
--> statement-breakpoint
CREATE INDEX "ix_security_policy_org_created_id" ON "governance"."security_policy" USING btree ("org_id","created_at","id");
--> statement-breakpoint
CREATE INDEX "ix_security_policy_proposal_org_status" ON "governance"."security_policy_proposal" USING btree ("org_id","status");
--> statement-breakpoint
CREATE INDEX "ix_security_policy_proposal_org_created_id" ON "governance"."security_policy_proposal" USING btree ("org_id","created_at","id");
