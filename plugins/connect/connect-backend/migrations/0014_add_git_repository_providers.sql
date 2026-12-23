-- Expand only the repository integration provider set. Issue providers are unchanged.
-- squawk-ignore ban-drop-constraint
ALTER TABLE "connect"."external_integration" DROP CONSTRAINT "ck_external_integration_provider",
  ADD CONSTRAINT "ck_external_integration_provider"
  CHECK ("provider" in ('github', 'gitlab', 'gitee', 'custom', 'jira', 'feishu')) NOT VALID;
--> statement-breakpoint
COMMENT ON COLUMN "connect"."external_integration"."provider" IS '外部系统类别（github | gitlab | gitee | custom | jira | feishu）';
