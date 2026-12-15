-- Create connect.mcp_client_registration for C9 MCP OAuth client pre-registration and widen writeback_receipt.action_kind for Jira issue transitions (SF-8 T005, D-5, R-connect-008).
CREATE TABLE "connect"."mcp_client_registration" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "client_id" text NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "allowed_scopes" jsonb DEFAULT '["work.view"]'::jsonb NOT NULL,
  "allowed_groups" jsonb DEFAULT '["work","spec","todo","knowledge","data"]'::jsonb NOT NULL,
  "redirect_uris" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "disabled_at" timestamp with time zone,
  "disabled_by" text,
  "last_used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_mcp_client_registration" PRIMARY KEY("id"),
  CONSTRAINT "ck_mcp_client_registration_id" CHECK ("id" ~ '^mcr_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_mcp_client_registration_org_id" CHECK ("org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_mcp_client_registration_client_id_length" CHECK (char_length("client_id") >= 2 and char_length("client_id") <= 120),
  CONSTRAINT "ck_mcp_client_registration_name_length" CHECK (char_length("name") >= 1 and char_length("name") <= 120),
  CONSTRAINT "ck_mcp_client_registration_version_positive" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_mcp_client_registration_org_client_id" ON "connect"."mcp_client_registration" USING btree ("org_id","client_id");
--> statement-breakpoint
CREATE INDEX "ix_mcp_client_registration_org_enabled" ON "connect"."mcp_client_registration" USING btree ("org_id","enabled");
--> statement-breakpoint
-- squawk-ignore ban-drop-constraint
ALTER TABLE "connect"."writeback_receipt" DROP CONSTRAINT "ck_writeback_receipt_action_kind";
--> statement-breakpoint
ALTER TABLE "connect"."writeback_receipt"
  ADD CONSTRAINT "ck_writeback_receipt_action_kind"
  CHECK ("action_kind" in ('issue_comment', 'issue_transition', 'pull_request_create', 'pull_request_reviewers', 'code_pull_request_create', 'pull_request_enqueue_merge_queue', 'pull_request_serial_rebase_merge')) NOT VALID;
