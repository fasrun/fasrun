ALTER TABLE "spec"."change_proposal" ADD COLUMN "requested_delta" jsonb;
--> statement-breakpoint
COMMENT ON COLUMN "spec"."change_proposal"."requested_delta" IS 'Member-requested changes awaiting the normal work and PR review process';
--> statement-breakpoint
ALTER TABLE "spec"."current_spec_index" ADD COLUMN "test_report" jsonb;
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."test_report" IS 'Default branch scenario results tied to a specific repository commit';
