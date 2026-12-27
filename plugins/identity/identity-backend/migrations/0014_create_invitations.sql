CREATE TABLE "identity"."invitation" (
  "id" text NOT NULL,
  "org_id" text NOT NULL,
  "source" text NOT NULL,
  "email" text,
  "invitee_name" text,
  "external_provider" text,
  "external_user_id" text,
  "team_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "role_code" text DEFAULT 'member' NOT NULL,
  "token_hash" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "expires_at" timestamptz DEFAULT (now()+interval'7 days') NOT NULL,
  "max_uses" integer DEFAULT 1 NOT NULL,
  "used_count" integer DEFAULT 0 NOT NULL,
  "allowed_domains" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "parent_id" text,
  "invited_by" text NOT NULL,
  "accepted_member_id" text,
  "last_sent_at" timestamptz,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  "created_by" text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  CONSTRAINT "pk_invitation" PRIMARY KEY("id"),
  CONSTRAINT "ck_invitation_id" CHECK ("identity"."invitation"."id" ~ '^inv_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_invitation_org_id" CHECK ("identity"."invitation"."org_id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT "ck_invitation_source" CHECK (source in ('email','directory','link')),
  CONSTRAINT "ck_invitation_email" CHECK ((source = 'link' and email is null) or (source <> 'link' and email is not null and email = lower(trim(email)))),
  CONSTRAINT "ck_invitation_status" CHECK (status in ('pending','accepted','revoked','expired')),
  CONSTRAINT "ck_invitation_uses" CHECK (max_uses >= 1 and used_count >= 0 and used_count <= max_uses),
  CONSTRAINT "ck_invitation_version_positive" CHECK (version >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_invitation_org_token" ON "identity"."invitation" USING btree ("org_id","token_hash");
--> statement-breakpoint
ALTER TABLE "identity"."invitation" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE "identity"."invitation" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY "invitation_org_isolation" ON "identity"."invitation"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "identity"."invitation" IS 'Tenant-scoped invitation grants with bounded redemption';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."id" IS 'Invitation identifier';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."org_id" IS 'Owning organization';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."source" IS 'Invitation delivery method';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."email" IS 'Canonical destination mailbox';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."invitee_name" IS 'Suggested display name';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."external_provider" IS 'Enterprise directory provider';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."external_user_id" IS 'Verified directory identifier';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."team_ids" IS 'Destination teams';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."role_code" IS 'Tenant role to grant';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."token_hash" IS 'SHA-256 digest of the one-time bearer secret';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."status" IS 'Lifecycle state';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."expires_at" IS 'Acceptance deadline';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."max_uses" IS 'Redemption limit';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."used_count" IS 'Successful redemptions';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."allowed_domains" IS 'Permitted enterprise domains';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."invited_by" IS 'Issuing administrator';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."accepted_member_id" IS 'Last recipient';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."last_sent_at" IS 'Most recent issuance';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."created_at" IS 'Creation timestamp';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."updated_at" IS 'Last modification timestamp';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."created_by" IS 'Creator';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."version" IS 'Revision';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."invitation"."parent_id" IS 'Controlled link checked again at mailbox confirmation';
