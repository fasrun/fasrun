-- Enable mandatory org RLS and add table/column comments for all five knowledge tables (SF-8 T006, D-6).
ALTER TABLE "knowledge"."process_template" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."process_template" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_process_template_org_isolation" ON "knowledge"."process_template"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "knowledge"."spec_template" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."spec_template" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_spec_template_org_isolation" ON "knowledge"."spec_template"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "knowledge"."org_guideline" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."org_guideline" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_org_guideline_org_isolation" ON "knowledge"."org_guideline"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "knowledge"."fasfile_cache" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."fasfile_cache" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_fasfile_cache_org_isolation" ON "knowledge"."fasfile_cache"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "knowledge"."repo_setting" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knowledge"."repo_setting" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_repo_setting_org_isolation" ON "knowledge"."repo_setting"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "knowledge"."process_template" IS 'Versioned organization workflow process templates with applicable work types, gate timeouts, and replan caps.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."id" IS 'Primary key with prc_ prefix.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."org_id" IS 'Owning organization ID (org_) enforced by RLS.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."template_key" IS 'Stable machine key identifying this process template lineage.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."template_version" IS 'Monotonically increasing version number for template_key.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."name" IS 'Human-readable display name shown in B9 and B6.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."description" IS 'Optional explanation of when to select this process template.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."applicable_work_types" IS 'JSON array of work types (feature, bug, maintenance, exploration).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."front_phase_definition" IS 'Structured JSON describing front-phase steps and review gates.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."gate_timeout_hours" IS 'Default human gate SLA timeout in hours.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."max_replans" IS 'Maximum replans allowed before human escalation.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."is_builtin_default" IS 'Whether this template is a pre-seeded 2.17 built-in default.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."created_at" IS 'Creation timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."updated_at" IS 'Last modification timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."created_by" IS 'Actor ID who created this process template version.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."process_template"."version" IS 'Optimistic concurrency version counter.';
--> statement-breakpoint
COMMENT ON TABLE "knowledge"."spec_template" IS 'Versioned additive-only spec templates for requirements, design, and tasks layers.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."id" IS 'Primary key with spt_ prefix.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."org_id" IS 'Owning organization ID (org_) enforced by RLS.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."layer" IS 'Spec layer: requirements, design, or tasks.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."template_version" IS 'Monotonically increasing version number per (org_id, layer).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."name" IS 'Human-readable template title.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."sections" IS 'Ordered JSON array of section headings (must include all required sections).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."body_markdown" IS 'Full Markdown body of the template preserving required sections and ID rules.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."created_at" IS 'Creation timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."updated_at" IS 'Last modification timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."created_by" IS 'Actor ID who saved this spec template version.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."spec_template"."version" IS 'Optimistic concurrency version counter.';
--> statement-breakpoint
COMMENT ON TABLE "knowledge"."org_guideline" IS 'Organization and team engineering guidelines maintained in B9.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."id" IS 'Primary key with ogl_ prefix.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."org_id" IS 'Owning organization ID (org_) enforced by RLS.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."slug" IS 'Unique slug per organization identifying this guideline.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."title" IS 'Human-readable guideline title.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."category" IS 'Guideline category (e.g. engineering, security, testing).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."content_markdown" IS 'Markdown content of the organization guideline.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."team_id" IS 'Optional team scope ID; NULL indicates org-wide guideline.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."created_at" IS 'Creation timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."updated_at" IS 'Last modification timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."created_by" IS 'Actor ID who authored this guideline.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."org_guideline"."version" IS 'Optimistic concurrency version counter.';
--> statement-breakpoint
COMMENT ON TABLE "knowledge"."fasfile_cache" IS 'Read-only parsed cache of main-branch Fasfile keyed by (org_id, repo, commit_sha); never editable directly in the portal.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."id" IS 'Primary key with ffc_ prefix.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."org_id" IS 'Owning organization ID (org_) enforced by RLS.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."repo" IS 'Repository identifier owning this Fasfile.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."branch" IS 'Source branch name (typically main).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."commit_sha" IS 'Git commit SHA from which the Fasfile was parsed.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."raw_content" IS 'Raw read-only text of the repository Fasfile.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."parsed_summary" IS 'Parsed structured Fasfile constraints summary.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."source_url" IS 'Direct repository URL to view this Fasfile commit.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."pr_review_url" IS 'Optional URL to open or review PRs modifying this Fasfile.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."synced_at" IS 'Timestamp when this Fasfile revision was cached.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."created_at" IS 'Creation timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."updated_at" IS 'Last modification timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."created_by" IS 'Actor or sync service ID that cached this revision.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."fasfile_cache"."version" IS 'Optimistic concurrency version counter.';
--> statement-breakpoint
COMMENT ON TABLE "knowledge"."repo_setting" IS 'Repository project settings linking default process template, execution environment template, and bounded autonomy level (L1-L3).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."id" IS 'Primary key with rps_ prefix.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."org_id" IS 'Owning organization ID (org_) enforced by RLS.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."repo" IS 'Unique repository identifier within the organization.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."team_id" IS 'Optional owning team ID for this repository.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."default_process_template_id" IS 'Default process template ID (prc_) used when starting work on this repo.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."default_env_template_id" IS 'Default execution environment template ID configured in C11.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."autonomy_level" IS 'Repository autonomy level (L1, L2, L3), bounded by the organization ceiling.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."created_at" IS 'Creation timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."updated_at" IS 'Last modification timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."created_by" IS 'Actor ID who configured this repository setting.';
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."version" IS 'Optimistic concurrency version counter.';
