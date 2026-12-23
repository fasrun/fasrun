-- NULL distinguishes snapshots from before the catalog index from a verified empty scan.
ALTER TABLE "spec"."current_spec_index"
  ADD COLUMN "requirement_count" integer,
  ADD COLUMN "scenario_count" integer,
  ADD COLUMN "covered_scenario_count" integer,
  ADD COLUMN "search_entries" jsonb;
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."requirement_count" IS 'Requirements at spec_version';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."scenario_count" IS 'Scenarios at spec_version';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."covered_scenario_count" IS 'Scenarios with test traces, NULL if not collected';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."current_spec_index"."search_entries" IS 'Requirement search documents, without test sources';
