CREATE TABLE "entry"."assistant_conversation" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"owner_member_id" text NOT NULL,
	"surface" text NOT NULL,
	"title" text NOT NULL,
	"context_ref" jsonb NOT NULL,
	"retention_expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_assistant_conversation" PRIMARY KEY("id"),
	CONSTRAINT "ck_assistant_conversation_id" CHECK ("entry"."assistant_conversation"."id" ~ '^asc_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_assistant_conversation_org_id" CHECK ("entry"."assistant_conversation"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_assistant_conversation_surface" CHECK ("entry"."assistant_conversation"."surface" in ('workbench', 'admin')),
	CONSTRAINT "ck_assistant_conversation_title_length" CHECK (char_length("entry"."assistant_conversation"."title") >= 1 and char_length("entry"."assistant_conversation"."title") <= 300),
	CONSTRAINT "ck_assistant_conversation_version_positive" CHECK ("entry"."assistant_conversation"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_assistant_conversation_org_owner_updated" ON "entry"."assistant_conversation" USING btree ("org_id","owner_member_id","updated_at");
--> statement-breakpoint
CREATE INDEX "ix_assistant_conversation_org_retention" ON "entry"."assistant_conversation" USING btree ("org_id","retention_expires_at");
--> statement-breakpoint
CREATE TABLE "entry"."assistant_message" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"owner_member_id" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pending_action_card" jsonb,
	"untrusted_context_blocked" boolean DEFAULT false NOT NULL,
	"model_provider" text,
	"model_id" text,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"estimated_cost_usd" numeric(18, 6) DEFAULT '0.000000' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_assistant_message" PRIMARY KEY("id"),
	CONSTRAINT "fk_assistant_message_conversation" FOREIGN KEY ("conversation_id") REFERENCES "entry"."assistant_conversation"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "ck_assistant_message_id" CHECK ("entry"."assistant_message"."id" ~ '^asm_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_assistant_message_org_id" CHECK ("entry"."assistant_message"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_assistant_message_conversation_id" CHECK ("entry"."assistant_message"."conversation_id" ~ '^asc_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_assistant_message_role" CHECK ("entry"."assistant_message"."role" in ('user', 'assistant')),
	CONSTRAINT "ck_assistant_message_tokens_non_negative" CHECK ("entry"."assistant_message"."prompt_tokens" >= 0 and "entry"."assistant_message"."completion_tokens" >= 0),
	CONSTRAINT "ck_assistant_message_cost_non_negative" CHECK ("entry"."assistant_message"."estimated_cost_usd" >= 0),
	CONSTRAINT "ck_assistant_message_version_positive" CHECK ("entry"."assistant_message"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_assistant_message_org_conversation_created" ON "entry"."assistant_message" USING btree ("org_id","conversation_id","created_at");
--> statement-breakpoint
CREATE INDEX "ix_assistant_message_org_owner" ON "entry"."assistant_message" USING btree ("org_id","owner_member_id");
