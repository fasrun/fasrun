-- Validate widened writeback_receipt constraint, enable mandatory org RLS, and add table/column comments for connect.mcp_client_registration (SF-8 T005, D-5).
ALTER TABLE "connect"."writeback_receipt" VALIDATE CONSTRAINT "ck_writeback_receipt_action_kind";
--> statement-breakpoint
ALTER TABLE "connect"."mcp_client_registration" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connect"."mcp_client_registration" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_mcp_client_registration_org_isolation" ON "connect"."mcp_client_registration"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "connect"."mcp_client_registration" IS 'Pre-registered MCP OAuth clients managed in C9; unregistered or disabled clients are rejected at token issuance.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."id" IS 'Primary key with mcr_ prefix.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."org_id" IS 'Owning organization ID (org_) enforced by RLS.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."client_id" IS 'OAuth 2.0 client_id presented by the MCP client during device/OAuth token flows.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."name" IS 'Human-readable display name shown in C9 and delegated audit entries.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."description" IS 'Optional administrator notes about the registered MCP client.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."allowed_scopes" IS 'JSON array of permission scopes the MCP client is allowed to request.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."allowed_groups" IS 'JSON array of MCP tool groups (work, spec, todo, knowledge, data, admin) permitted for this client.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."redirect_uris" IS 'Optional JSON array of allowed OAuth redirect URIs.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."enabled" IS 'Whether this MCP client is active and permitted to obtain OAuth tokens.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."disabled_at" IS 'Timestamp when the MCP client was disabled, or NULL when active.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."disabled_by" IS 'Member or admin ID who disabled this MCP client.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."last_used_at" IS 'Last timestamp when this MCP client obtained or used an OAuth token.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."created_at" IS 'Creation timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."updated_at" IS 'Last modification timestamp (UTC).';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."created_by" IS 'Actor ID who registered this MCP client.';
--> statement-breakpoint
COMMENT ON COLUMN "connect"."mcp_client_registration"."version" IS 'Optimistic concurrency version counter.';
