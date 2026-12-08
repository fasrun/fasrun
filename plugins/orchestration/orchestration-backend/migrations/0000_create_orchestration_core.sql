CREATE TABLE "orchestration"."work" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"project_id" text NOT NULL,
	"source_event_key" text NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"phase" text DEFAULT 'front' NOT NULL,
	"trigger_member_id" text NOT NULL,
	"authorization_record_id" text NOT NULL,
	"current_cfv_id" text,
	"replan_count" integer DEFAULT 0 NOT NULL,
	"max_replans" integer DEFAULT 3 NOT NULL,
	"pending_human_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_work" PRIMARY KEY("id"),
	CONSTRAINT "ck_work_id" CHECK ("orchestration"."work"."id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_org_id" CHECK ("orchestration"."work"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_authorization_record_id" CHECK ("orchestration"."work"."authorization_record_id" ~ '^auth_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_project_id_length" CHECK (char_length("orchestration"."work"."project_id") >= 1 and char_length("orchestration"."work"."project_id") <= 128),
	CONSTRAINT "ck_work_source_event_key_length" CHECK (char_length("orchestration"."work"."source_event_key") >= 1 and char_length("orchestration"."work"."source_event_key") <= 256),
	CONSTRAINT "ck_work_title_length" CHECK (char_length("orchestration"."work"."title") >= 1 and char_length("orchestration"."work"."title") <= 500),
	CONSTRAINT "ck_work_status" CHECK ("orchestration"."work"."status" in ('pending', 'front_running', 'waiting_human_gate', 'executing', 'needs_human', 'completed', 'failed', 'cancelled')),
	CONSTRAINT "ck_work_phase" CHECK ("orchestration"."work"."phase" in ('front', 'execution')),
	CONSTRAINT "ck_work_trigger_member_id_length" CHECK (char_length("orchestration"."work"."trigger_member_id") >= 1 and char_length("orchestration"."work"."trigger_member_id") <= 128),
	CONSTRAINT "ck_work_replan_count_nonneg" CHECK ("orchestration"."work"."replan_count" >= 0),
	CONSTRAINT "ck_work_max_replans_nonneg" CHECK ("orchestration"."work"."max_replans" >= 0),
	CONSTRAINT "ck_work_version_positive" CHECK ("orchestration"."work"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_work_org_source_event_key" ON "orchestration"."work" USING btree ("org_id","source_event_key");
--> statement-breakpoint
CREATE INDEX "ix_work_org_status" ON "orchestration"."work" USING btree ("org_id","status");
--> statement-breakpoint
CREATE TABLE "orchestration"."work_discussion_link" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text NOT NULL,
	"discussion_id" text NOT NULL,
	"role" text DEFAULT 'primary' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_work_discussion_link" PRIMARY KEY("id"),
	CONSTRAINT "fk_work_discussion_link_work" FOREIGN KEY ("work_id") REFERENCES "orchestration"."work"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_work_discussion_link_id" CHECK ("orchestration"."work_discussion_link"."id" ~ '^wdl_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_discussion_link_org_id" CHECK ("orchestration"."work_discussion_link"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_discussion_link_work_id" CHECK ("orchestration"."work_discussion_link"."work_id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_discussion_link_discussion_id_length" CHECK (char_length("orchestration"."work_discussion_link"."discussion_id") >= 1 and char_length("orchestration"."work_discussion_link"."discussion_id") <= 256),
	CONSTRAINT "ck_work_discussion_link_role" CHECK ("orchestration"."work_discussion_link"."role" in ('primary', 'context')),
	CONSTRAINT "ck_work_discussion_link_version_positive" CHECK ("orchestration"."work_discussion_link"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_work_discussion_link_org_work_disc" ON "orchestration"."work_discussion_link" USING btree ("org_id","work_id","discussion_id");
--> statement-breakpoint
CREATE INDEX "ix_work_discussion_link_org_work" ON "orchestration"."work_discussion_link" USING btree ("org_id","work_id");
--> statement-breakpoint
CREATE TABLE "orchestration"."control_flow_version" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text NOT NULL,
	"phase" text NOT NULL,
	"version_number" integer NOT NULL,
	"source" text NOT NULL,
	"plan_document" jsonb NOT NULL,
	"validation_ok" boolean DEFAULT true NOT NULL,
	"validation_issues" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"structure_signature" text NOT NULL,
	"change_reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "pk_control_flow_version" PRIMARY KEY("id"),
	CONSTRAINT "fk_control_flow_version_work" FOREIGN KEY ("work_id") REFERENCES "orchestration"."work"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_control_flow_version_id" CHECK ("orchestration"."control_flow_version"."id" ~ '^cfv_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_control_flow_version_org_id" CHECK ("orchestration"."control_flow_version"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_control_flow_version_work_id" CHECK ("orchestration"."control_flow_version"."work_id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_control_flow_version_phase" CHECK ("orchestration"."control_flow_version"."phase" in ('front', 'execution')),
	CONSTRAINT "ck_control_flow_version_number_positive" CHECK ("orchestration"."control_flow_version"."version_number" >= 1),
	CONSTRAINT "ck_control_flow_version_source" CHECK ("orchestration"."control_flow_version"."source" in ('workflow', 'planner', 'cache')),
	CONSTRAINT "ck_control_flow_version_signature_length" CHECK (char_length("orchestration"."control_flow_version"."structure_signature") >= 1 and char_length("orchestration"."control_flow_version"."structure_signature") <= 128),
	CONSTRAINT "ck_control_flow_version_reason_length" CHECK (char_length("orchestration"."control_flow_version"."change_reason") >= 1 and char_length("orchestration"."control_flow_version"."change_reason") <= 500)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_control_flow_version_org_work_ver" ON "orchestration"."control_flow_version" USING btree ("org_id","work_id","version_number");
--> statement-breakpoint
CREATE INDEX "ix_control_flow_version_org_work" ON "orchestration"."control_flow_version" USING btree ("org_id","work_id");
--> statement-breakpoint
CREATE TABLE "orchestration"."step_run" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text NOT NULL,
	"cfv_id" text NOT NULL,
	"step_id" text NOT NULL,
	"step_kind" text NOT NULL,
	"catalog_key" text NOT NULL,
	"catalog_version" text NOT NULL,
	"definition_hash" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"input_refs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"output_refs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"deadline_at" timestamp with time zone,
	"reminder_sent_at" timestamp with time zone,
	"escalated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_step_run" PRIMARY KEY("id"),
	CONSTRAINT "fk_step_run_work" FOREIGN KEY ("work_id") REFERENCES "orchestration"."work"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "fk_step_run_cfv" FOREIGN KEY ("cfv_id") REFERENCES "orchestration"."control_flow_version"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_step_run_id" CHECK ("orchestration"."step_run"."id" ~ '^stp_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_step_run_org_id" CHECK ("orchestration"."step_run"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_step_run_work_id" CHECK ("orchestration"."step_run"."work_id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_step_run_cfv_id" CHECK ("orchestration"."step_run"."cfv_id" ~ '^cfv_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_step_run_step_id_length" CHECK (char_length("orchestration"."step_run"."step_id") >= 1 and char_length("orchestration"."step_run"."step_id") <= 80),
	CONSTRAINT "ck_step_run_step_kind" CHECK ("orchestration"."step_run"."step_kind" in ('system', 'agent', 'human_gate')),
	CONSTRAINT "ck_step_run_catalog_key_length" CHECK (char_length("orchestration"."step_run"."catalog_key") >= 1 and char_length("orchestration"."step_run"."catalog_key") <= 120),
	CONSTRAINT "ck_step_run_catalog_version_length" CHECK (char_length("orchestration"."step_run"."catalog_version") >= 1 and char_length("orchestration"."step_run"."catalog_version") <= 32),
	CONSTRAINT "ck_step_run_definition_hash_length" CHECK (char_length("orchestration"."step_run"."definition_hash") >= 1 and char_length("orchestration"."step_run"."definition_hash") <= 128),
	CONSTRAINT "ck_step_run_idempotency_key_length" CHECK (char_length("orchestration"."step_run"."idempotency_key") >= 1 and char_length("orchestration"."step_run"."idempotency_key") <= 256),
	CONSTRAINT "ck_step_run_status" CHECK ("orchestration"."step_run"."status" in ('pending', 'running', 'waiting_gate', 'completed', 'failed', 'blocked', 'skipped')),
	CONSTRAINT "ck_step_run_version_positive" CHECK ("orchestration"."step_run"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_step_run_org_cfv_step" ON "orchestration"."step_run" USING btree ("org_id","cfv_id","step_id");
--> statement-breakpoint
CREATE INDEX "ix_step_run_org_work" ON "orchestration"."step_run" USING btree ("org_id","work_id");
--> statement-breakpoint
CREATE TABLE "orchestration"."data_object" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text,
	"data_ref" text NOT NULL,
	"storage_key" text NOT NULL,
	"source_label" text NOT NULL,
	"trust" text NOT NULL,
	"is_excluded" boolean DEFAULT false NOT NULL,
	"read_scope" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	CONSTRAINT "pk_data_object" PRIMARY KEY("id"),
	CONSTRAINT "fk_data_object_work" FOREIGN KEY ("work_id") REFERENCES "orchestration"."work"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_data_object_id" CHECK ("orchestration"."data_object"."id" ~ '^dat_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_data_object_org_id" CHECK ("orchestration"."data_object"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_data_object_work_id_format" CHECK ("orchestration"."data_object"."work_id" is null or "orchestration"."data_object"."work_id" ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_data_object_data_ref_prefix" CHECK ("orchestration"."data_object"."data_ref" like 'ref://%'),
	CONSTRAINT "ck_data_object_storage_key_length" CHECK (char_length("orchestration"."data_object"."storage_key") >= 1 and char_length("orchestration"."data_object"."storage_key") <= 256),
	CONSTRAINT "ck_data_object_source_label_length" CHECK (char_length("orchestration"."data_object"."source_label") >= 1 and char_length("orchestration"."data_object"."source_label") <= 200),
	CONSTRAINT "ck_data_object_trust" CHECK ("orchestration"."data_object"."trust" in ('untrusted', 'confirmed')),
	CONSTRAINT "ck_data_object_size_nonneg" CHECK ("orchestration"."data_object"."size_bytes" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_data_object_org_data_ref" ON "orchestration"."data_object" USING btree ("org_id","data_ref");
--> statement-breakpoint
CREATE INDEX "ix_data_object_org_work" ON "orchestration"."data_object" USING btree ("org_id","work_id");
