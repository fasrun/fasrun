-- Widen connect.external_integration.provider and connect.integration_secret.secret_kind allowlists for Feishu adapter (SF-7 T003, D-3, R-connect-007).
-- squawk-ignore ban-drop-constraint
ALTER TABLE "connect"."external_integration" DROP CONSTRAINT "ck_external_integration_provider";
--> statement-breakpoint
ALTER TABLE "connect"."external_integration"
  ADD CONSTRAINT "ck_external_integration_provider"
  CHECK ("provider" in ('github', 'gitlab', 'jira', 'feishu')) NOT VALID;
--> statement-breakpoint
-- squawk-ignore ban-drop-constraint
ALTER TABLE "connect"."integration_secret" DROP CONSTRAINT "ck_integration_secret_kind";
--> statement-breakpoint
ALTER TABLE "connect"."integration_secret"
  ADD CONSTRAINT "ck_integration_secret_kind"
  CHECK ("secret_kind" in ('private_key', 'webhook_secret', 'access_token', 'app_secret', 'verification_token', 'encrypt_key')) NOT VALID;
