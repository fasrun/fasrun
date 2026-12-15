CREATE TABLE "entry"."todo_item" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"work_id" text NOT NULL,
	"gate_id" text NOT NULL,
	"team_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"assignee_member_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"decision_card" jsonb NOT NULL,
	"change_summary_since_last_view" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"resolved_by" text,
	"resolved_by_name" text,
	"resolved_channel" text,
	"resolved_at" timestamp with time zone,
	"resolution_payload" jsonb,
	"deadline_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"escalation_level" integer DEFAULT 0 NOT NULL,
	"escalated_to_member_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"external_card_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_todo_item" PRIMARY KEY("id"),
	CONSTRAINT "ck_todo_item_id" CHECK ("entry"."todo_item"."id" ~ '^tod_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_todo_item_org_id" CHECK ("entry"."todo_item"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_todo_item_kind" CHECK ("entry"."todo_item"."kind" in ('spec_review', 'code_review', 'acceptance', 'merge_approval', 'waiting_input', 'needs_human', 'release_approval', 'plugin_review', 'policy_confirm')),
	CONSTRAINT "ck_todo_item_title_length" CHECK (char_length("entry"."todo_item"."title") >= 1 and char_length("entry"."todo_item"."title") <= 300),
	CONSTRAINT "ck_todo_item_status" CHECK ("entry"."todo_item"."status" in ('pending', 'completed', 'invalidated')),
	CONSTRAINT "ck_todo_item_resolved_channel" CHECK ("entry"."todo_item"."resolved_channel" is null or "entry"."todo_item"."resolved_channel" in ('workbench', 'feishu', 'github')),
	CONSTRAINT "ck_todo_item_escalation_level" CHECK ("entry"."todo_item"."escalation_level" >= 0 and "entry"."todo_item"."escalation_level" <= 2),
	CONSTRAINT "ck_todo_item_version_positive" CHECK ("entry"."todo_item"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_todo_item_org_gate" ON "entry"."todo_item" USING btree ("org_id","gate_id");
--> statement-breakpoint
CREATE INDEX "ix_todo_item_org_team_status" ON "entry"."todo_item" USING btree ("org_id","team_id","status");
--> statement-breakpoint
CREATE INDEX "ix_todo_item_org_status_deadline" ON "entry"."todo_item" USING btree ("org_id","status","deadline_at");
--> statement-breakpoint
CREATE TABLE "entry"."notification" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"recipient_member_id" text NOT NULL,
	"topic" text NOT NULL,
	"severity" text DEFAULT 'info' NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"work_id" text,
	"read_at" timestamp with time zone,
	"saved_at" timestamp with time zone,
	"channel_delivery_status" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_notification" PRIMARY KEY("id"),
	CONSTRAINT "ck_notification_id" CHECK ("entry"."notification"."id" ~ '^ntf_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_notification_org_id" CHECK ("entry"."notification"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_notification_severity" CHECK ("entry"."notification"."severity" in ('info', 'warning', 'error')),
	CONSTRAINT "ck_notification_title_length" CHECK (char_length("entry"."notification"."title") >= 1 and char_length("entry"."notification"."title") <= 300),
	CONSTRAINT "ck_notification_summary_length" CHECK (char_length("entry"."notification"."summary") >= 1 and char_length("entry"."notification"."summary") <= 2000),
	CONSTRAINT "ck_notification_version_positive" CHECK ("entry"."notification"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_notification_org_recipient_created" ON "entry"."notification" USING btree ("org_id","recipient_member_id","created_at");
--> statement-breakpoint
CREATE TABLE "entry"."notification_preference" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"member_id" text NOT NULL,
	"event_type" text NOT NULL,
	"channels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mandatory" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_notification_preference" PRIMARY KEY("id"),
	CONSTRAINT "ck_notification_preference_id" CHECK ("entry"."notification_preference"."id" ~ '^npr_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_notification_preference_org_id" CHECK ("entry"."notification_preference"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_notification_preference_event_type_length" CHECK (char_length("entry"."notification_preference"."event_type") >= 1 and char_length("entry"."notification_preference"."event_type") <= 120),
	CONSTRAINT "ck_notification_preference_version_positive" CHECK ("entry"."notification_preference"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_notification_preference_org_member_event" ON "entry"."notification_preference" USING btree ("org_id","member_id","event_type");
--> statement-breakpoint
CREATE TABLE "entry"."notification_outbox" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"recipient_member_id" text NOT NULL,
	"channel" text NOT NULL,
	"coalesce_key" text,
	"urgent" boolean DEFAULT false NOT NULL,
	"payload" jsonb NOT NULL,
	"notification_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_notification_outbox" PRIMARY KEY("id"),
	CONSTRAINT "ck_notification_outbox_id" CHECK ("entry"."notification_outbox"."id" ~ '^nob_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_notification_outbox_org_id" CHECK ("entry"."notification_outbox"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_notification_outbox_status" CHECK ("entry"."notification_outbox"."status" in ('pending', 'sent', 'failed')),
	CONSTRAINT "ck_notification_outbox_attempts_nonneg" CHECK ("entry"."notification_outbox"."attempts" >= 0),
	CONSTRAINT "ck_notification_outbox_version_positive" CHECK ("entry"."notification_outbox"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_notification_outbox_org_status_next" ON "entry"."notification_outbox" USING btree ("org_id","status","next_attempt_at");
--> statement-breakpoint
CREATE INDEX "ix_notification_outbox_org_coalesce" ON "entry"."notification_outbox" USING btree ("org_id","coalesce_key");
--> statement-breakpoint
CREATE TABLE "entry"."team_pending_limit" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"team_id" text NOT NULL,
	"member_count" integer DEFAULT 1 NOT NULL,
	"max_pending_decisions" integer DEFAULT 5 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_team_pending_limit" PRIMARY KEY("id"),
	CONSTRAINT "ck_team_pending_limit_id" CHECK ("entry"."team_pending_limit"."id" ~ '^tpl_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_team_pending_limit_org_id" CHECK ("entry"."team_pending_limit"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_team_pending_limit_member_count_positive" CHECK ("entry"."team_pending_limit"."member_count" >= 1),
	CONSTRAINT "ck_team_pending_limit_max_positive" CHECK ("entry"."team_pending_limit"."max_pending_decisions" >= 1),
	CONSTRAINT "ck_team_pending_limit_version_positive" CHECK ("entry"."team_pending_limit"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_team_pending_limit_org_team" ON "entry"."team_pending_limit" USING btree ("org_id","team_id");
