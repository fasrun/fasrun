CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE TABLE "entry"."search_document" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"status" text NOT NULL,
	"team_id" text,
	"required_permission" text NOT NULL,
	"content_excluded" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_search_document" PRIMARY KEY("id"),
	CONSTRAINT "ck_search_document_id" CHECK ("entry"."search_document"."id" ~ '^srd_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_search_document_org_id" CHECK ("entry"."search_document"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_search_document_entity_type" CHECK ("entry"."search_document"."entity_type" in ('work', 'execution', 'spec', 'repo', 'member', 'page')),
	CONSTRAINT "ck_search_document_code_length" CHECK (char_length("entry"."search_document"."code") >= 1 and char_length("entry"."search_document"."code") <= 120),
	CONSTRAINT "ck_search_document_title_length" CHECK (char_length("entry"."search_document"."title") >= 1 and char_length("entry"."search_document"."title") <= 300),
	CONSTRAINT "ck_search_document_permission_length" CHECK (char_length("entry"."search_document"."required_permission") >= 1 and char_length("entry"."search_document"."required_permission") <= 120),
	CONSTRAINT "ck_search_document_version_positive" CHECK ("entry"."search_document"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_search_document_org_entity" ON "entry"."search_document" USING btree ("org_id","entity_type","entity_id");
--> statement-breakpoint
CREATE INDEX "ix_search_document_org_type_code" ON "entry"."search_document" USING btree ("org_id","entity_type","code");
--> statement-breakpoint
CREATE INDEX "ix_search_document_title_trgm" ON "entry"."search_document" USING gin ("title" gin_trgm_ops);
--> statement-breakpoint
CREATE TABLE "entry"."user_search_history" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"member_id" text NOT NULL,
	"kind" text NOT NULL,
	"query_text" text,
	"entity_type" text,
	"entity_id" text,
	"entity_title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_user_search_history" PRIMARY KEY("id"),
	CONSTRAINT "ck_user_search_history_id" CHECK ("entry"."user_search_history"."id" ~ '^ush_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_user_search_history_org_id" CHECK ("entry"."user_search_history"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_user_search_history_kind" CHECK ("entry"."user_search_history"."kind" in ('query', 'visit')),
	CONSTRAINT "ck_user_search_history_entity_type" CHECK ("entry"."user_search_history"."entity_type" is null or "entry"."user_search_history"."entity_type" in ('work', 'execution', 'spec', 'repo', 'member', 'page')),
	CONSTRAINT "ck_user_search_history_version_positive" CHECK ("entry"."user_search_history"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_user_search_history_org_member_created" ON "entry"."user_search_history" USING btree ("org_id","member_id","created_at");
