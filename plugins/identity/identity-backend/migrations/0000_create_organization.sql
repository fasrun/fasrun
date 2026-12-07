CREATE SCHEMA IF NOT EXISTS "identity";
--> statement-breakpoint
CREATE TABLE "identity"."organization" (
	"id" text NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"deactivated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_organization" PRIMARY KEY("id"),
	CONSTRAINT "uq_organization_slug" UNIQUE("slug"),
	CONSTRAINT "ck_organization_id" CHECK ("identity"."organization"."id" ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
	CONSTRAINT "ck_organization_org_id_self" CHECK ("identity"."organization"."org_id" = "identity"."organization"."id"),
	CONSTRAINT "ck_organization_name_length" CHECK (char_length("identity"."organization"."name") >= 1 and char_length("identity"."organization"."name") <= 200),
	CONSTRAINT "ck_organization_slug_length" CHECK (char_length("identity"."organization"."slug") >= 1 and char_length("identity"."organization"."slug") <= 100),
	CONSTRAINT "ck_organization_version_positive" CHECK ("identity"."organization"."version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "ix_organization_org_created_id" ON "identity"."organization" USING btree ("org_id","created_at","id");
