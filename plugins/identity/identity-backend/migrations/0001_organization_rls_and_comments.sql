-- Row-level security (ENABLE + FORCE) and table/column comments for identity.organization (tech plan 2.4, SF-1 D-7).
ALTER TABLE "identity"."organization" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."organization" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "organization_org_isolation" ON "identity"."organization"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "identity"."organization" IS '组织：Fasrun 的顶层租户与工作空间边界';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."id" IS '组织标识，带 org_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."org_id" IS '所属组织标识，对组织表自身等于 id';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."name" IS '组织名称（1-200 字符）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."slug" IS '组织唯一短标识（1-100 字符）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."deactivated_at" IS '停用时间（UTC），为空表示启用';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."created_by" IS '创建者标识（成员、agent 身份或插件）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."version" IS '乐观锁版本号';
