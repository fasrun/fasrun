CREATE TABLE "connect"."webhook_inbox" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"provider" text NOT NULL,
	"delivery_id" text NOT NULL,
	"event_type" text NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"payload_summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_webhook_inbox" PRIMARY KEY("id"),
	CONSTRAINT "fk_webhook_inbox_integration" FOREIGN KEY ("integration_id") REFERENCES "connect"."external_integration"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_webhook_inbox_id" CHECK ("connect"."webhook_inbox"."id" ~ '^ibx_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_webhook_inbox_org_id" CHECK ("connect"."webhook_inbox"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_webhook_inbox_integration_id" CHECK ("connect"."webhook_inbox"."integration_id" ~ '^int_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_webhook_inbox_provider" CHECK ("connect"."webhook_inbox"."provider" in ('github', 'gitlab', 'jira')),
	CONSTRAINT "ck_webhook_inbox_delivery_id_length" CHECK (char_length("connect"."webhook_inbox"."delivery_id") >= 1 and char_length("connect"."webhook_inbox"."delivery_id") <= 256),
	CONSTRAINT "ck_webhook_inbox_event_type_length" CHECK (char_length("connect"."webhook_inbox"."event_type") >= 1 and char_length("connect"."webhook_inbox"."event_type") <= 120),
	CONSTRAINT "ck_webhook_inbox_status" CHECK ("connect"."webhook_inbox"."status" in ('received', 'processed', 'failed')),
	CONSTRAINT "ck_webhook_inbox_version_positive" CHECK ("connect"."webhook_inbox"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_webhook_inbox_org_integration_delivery" ON "connect"."webhook_inbox" USING btree ("org_id","integration_id","delivery_id");
--> statement-breakpoint
CREATE INDEX "ix_webhook_inbox_org_received" ON "connect"."webhook_inbox" USING btree ("org_id","received_at");
--> statement-breakpoint
CREATE TABLE "connect"."work_item" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"provider" text NOT NULL,
	"repo" text NOT NULL,
	"external_id" text NOT NULL,
	"external_number" integer NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body_data_ref" text NOT NULL,
	"author_external_id" text NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"assignees" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"labels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"head_branch" text,
	"base_branch" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_work_item" PRIMARY KEY("id"),
	CONSTRAINT "fk_work_item_integration" FOREIGN KEY ("integration_id") REFERENCES "connect"."external_integration"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_work_item_id" CHECK ("connect"."work_item"."id" ~ '^itm_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_item_org_id" CHECK ("connect"."work_item"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_item_integration_id" CHECK ("connect"."work_item"."integration_id" ~ '^int_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_work_item_provider" CHECK ("connect"."work_item"."provider" in ('github', 'gitlab', 'jira')),
	CONSTRAINT "ck_work_item_repo_length" CHECK (char_length("connect"."work_item"."repo") >= 1 and char_length("connect"."work_item"."repo") <= 256),
	CONSTRAINT "ck_work_item_external_id_length" CHECK (char_length("connect"."work_item"."external_id") >= 1 and char_length("connect"."work_item"."external_id") <= 256),
	CONSTRAINT "ck_work_item_external_number_positive" CHECK ("connect"."work_item"."external_number" >= 1),
	CONSTRAINT "ck_work_item_kind" CHECK ("connect"."work_item"."kind" in ('issue', 'pull_request')),
	CONSTRAINT "ck_work_item_title_length" CHECK (char_length("connect"."work_item"."title") >= 1 and char_length("connect"."work_item"."title") <= 500),
	CONSTRAINT "ck_work_item_body_data_ref_prefix" CHECK ("connect"."work_item"."body_data_ref" like 'ref://%'),
	CONSTRAINT "ck_work_item_author_length" CHECK (char_length("connect"."work_item"."author_external_id") >= 1 and char_length("connect"."work_item"."author_external_id") <= 200),
	CONSTRAINT "ck_work_item_state" CHECK ("connect"."work_item"."state" in ('open', 'closed', 'merged')),
	CONSTRAINT "ck_work_item_version_positive" CHECK ("connect"."work_item"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_work_item_org_integration_external" ON "connect"."work_item" USING btree ("org_id","integration_id","repo","kind","external_id");
--> statement-breakpoint
CREATE INDEX "ix_work_item_org_repo_number" ON "connect"."work_item" USING btree ("org_id","repo","external_number");
--> statement-breakpoint
CREATE TABLE "connect"."discussion" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"work_item_id" text NOT NULL,
	"external_thread_id" text NOT NULL,
	"topic" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_discussion" PRIMARY KEY("id"),
	CONSTRAINT "fk_discussion_integration" FOREIGN KEY ("integration_id") REFERENCES "connect"."external_integration"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "fk_discussion_work_item" FOREIGN KEY ("work_item_id") REFERENCES "connect"."work_item"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_discussion_id" CHECK ("connect"."discussion"."id" ~ '^dsc_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_discussion_org_id" CHECK ("connect"."discussion"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_discussion_integration_id" CHECK ("connect"."discussion"."integration_id" ~ '^int_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_discussion_work_item_id" CHECK ("connect"."discussion"."work_item_id" ~ '^itm_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_discussion_external_thread_length" CHECK (char_length("connect"."discussion"."external_thread_id") >= 1 and char_length("connect"."discussion"."external_thread_id") <= 256),
	CONSTRAINT "ck_discussion_topic_length" CHECK (char_length("connect"."discussion"."topic") >= 1 and char_length("connect"."discussion"."topic") <= 500),
	CONSTRAINT "ck_discussion_version_positive" CHECK ("connect"."discussion"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_discussion_org_work_item_thread" ON "connect"."discussion" USING btree ("org_id","work_item_id","external_thread_id");
--> statement-breakpoint
CREATE TABLE "connect"."discussion_message" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"discussion_id" text NOT NULL,
	"external_message_id" text NOT NULL,
	"author_external_id" text NOT NULL,
	"message_kind" text DEFAULT 'comment' NOT NULL,
	"review_state" text,
	"body_data_ref" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_discussion_message" PRIMARY KEY("id"),
	CONSTRAINT "fk_discussion_message_discussion" FOREIGN KEY ("discussion_id") REFERENCES "connect"."discussion"("id") ON DELETE no action ON UPDATE no action,
	CONSTRAINT "ck_discussion_message_id" CHECK ("connect"."discussion_message"."id" ~ '^msg_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_discussion_message_org_id" CHECK ("connect"."discussion_message"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_discussion_message_discussion_id" CHECK ("connect"."discussion_message"."discussion_id" ~ '^dsc_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_discussion_message_external_id_length" CHECK (char_length("connect"."discussion_message"."external_message_id") >= 1 and char_length("connect"."discussion_message"."external_message_id") <= 256),
	CONSTRAINT "ck_discussion_message_author_length" CHECK (char_length("connect"."discussion_message"."author_external_id") >= 1 and char_length("connect"."discussion_message"."author_external_id") <= 200),
	CONSTRAINT "ck_discussion_message_kind" CHECK ("connect"."discussion_message"."message_kind" in ('comment', 'review')),
	CONSTRAINT "ck_discussion_message_review_state" CHECK ("connect"."discussion_message"."review_state" is null or "connect"."discussion_message"."review_state" in ('APPROVED', 'CHANGES_REQUESTED', 'COMMENTED')),
	CONSTRAINT "ck_discussion_message_body_data_ref_prefix" CHECK ("connect"."discussion_message"."body_data_ref" like 'ref://%'),
	CONSTRAINT "ck_discussion_message_version_positive" CHECK ("connect"."discussion_message"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_discussion_message_org_discussion_external" ON "connect"."discussion_message" USING btree ("org_id","discussion_id","external_message_id");
--> statement-breakpoint
CREATE INDEX "ix_discussion_message_org_discussion" ON "connect"."discussion_message" USING btree ("org_id","discussion_id");
