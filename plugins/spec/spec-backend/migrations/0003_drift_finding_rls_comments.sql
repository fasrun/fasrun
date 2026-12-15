-- Enable mandatory org RLS and add table/column comments for spec.drift_finding (SF-8 T006, D-6).
ALTER TABLE "spec"."drift_finding" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "spec"."drift_finding" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_drift_finding_org_isolation" ON "spec"."drift_finding"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "spec"."drift_finding" IS 'Structured spec drift findings from missing_test_trace, untracked_spec_change, and periodic_agent_audit; requires explicit human confirmation before creating a fix work.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."id" IS 'Primary key with drf_ prefix.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."org_id" IS 'Owning organization ID (org_) enforced by RLS.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."repo" IS 'Repository identifier (e.g. org/repo) scanned for spec drift.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."capability" IS 'Capability directory name under specs/<capability>/spec.md.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."source_kind" IS 'Drift source: missing_test_trace, untracked_spec_change, or periodic_agent_audit.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."severity" IS 'Severity rating: low, medium, or high.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."status" IS 'Lifecycle state: open, work_created, dismissed, or resolved.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."requirement_id" IS 'Optional requirement ID (R-<cap>-<nnn>) linked to this drift finding.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."scenario_id" IS 'Optional scenario ID (R-<cap>-<nnn>.S<n>) linked to this drift finding.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."title" IS 'Concise human-readable title shown in B8 drift panel.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."summary" IS 'Detailed diagnostic summary explaining the drift.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."evidence" IS 'Structured JSON evidence (commits, files, missing scenarios, audit details).';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."linked_work_id" IS 'Work ID created after a human explicitly confirmed fixing this drift.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."detected_at" IS 'Timestamp when the drift finding was detected.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."resolved_at" IS 'Timestamp when the drift finding was resolved or converted to work.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."created_at" IS 'Creation timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."updated_at" IS 'Last modification timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."created_by" IS 'Actor ID that recorded the drift scan.';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."drift_finding"."version" IS 'Optimistic concurrency version counter.';
