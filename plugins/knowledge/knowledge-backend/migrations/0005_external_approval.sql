ALTER TABLE "knowledge"."repo_setting" ADD COLUMN "auto_merge_on_external_approval" boolean NOT NULL DEFAULT true;
--> statement-breakpoint
COMMENT ON COLUMN "knowledge"."repo_setting"."auto_merge_on_external_approval" IS 'GitHub 已绑定独立审批人批准当前提交后自动完成合并门禁';
