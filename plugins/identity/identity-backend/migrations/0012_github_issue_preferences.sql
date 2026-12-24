ALTER TABLE "identity"."external_account_link"
  ADD COLUMN "issues_enabled" boolean NOT NULL DEFAULT true,
  ADD COLUMN "issues_repository" text;
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."issues_enabled" IS 'Member opt-in for GitHub Issues intake within the configured integration scope';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."external_account_link"."issues_repository" IS 'Optional owner/repository filter for this verified GitHub identity';
