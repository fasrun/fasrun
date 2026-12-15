-- Validate widened Feishu check constraints in a separate transaction without blocking reads or writes (SF-7 T003, D-3).
ALTER TABLE "connect"."external_integration" VALIDATE CONSTRAINT "ck_external_integration_provider";
--> statement-breakpoint
ALTER TABLE "connect"."integration_secret" VALIDATE CONSTRAINT "ck_integration_secret_kind";
