ALTER TABLE "identity"."member_preference" ADD COLUMN "options" jsonb NOT NULL DEFAULT '{}'::jsonb;
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."options" IS 'Member onboarding progress and mail delivery preferences, scoped by org and member';
