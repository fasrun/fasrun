SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
-- Bound scans while replacing the existing equivalent JSON checks in this transaction.
SET LOCAL statement_timeout = '30s';
--> statement-breakpoint
-- Same-statement replacement preserves the existing guarantee and spells out NULL handling.
-- squawk-ignore ban-drop-constraint
ALTER TABLE workflow.workflow_trigger DROP CONSTRAINT ck_workflow_trigger_webhook_secret_envelope, ADD CONSTRAINT ck_workflow_trigger_webhook_secret_envelope CHECK (webhook_secret_envelope IS NULL OR jsonb_typeof(webhook_secret_envelope) = 'object') NOT VALID;
--> statement-breakpoint
-- Atomic upgrade with bounded lock and statement timeouts.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE workflow.workflow_trigger VALIDATE CONSTRAINT ck_workflow_trigger_webhook_secret_envelope;
--> statement-breakpoint
-- Same-statement replacement preserves the existing guarantee and spells out NULL handling.
-- squawk-ignore ban-drop-constraint
ALTER TABLE workflow.workflow_wait_checkpoint DROP CONSTRAINT ck_wait_form, ADD CONSTRAINT ck_wait_form CHECK (form_schema_json IS NULL OR jsonb_typeof(form_schema_json) = 'array') NOT VALID;
--> statement-breakpoint
-- Atomic upgrade with bounded lock and statement timeouts.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE workflow.workflow_wait_checkpoint VALIDATE CONSTRAINT ck_wait_form;
--> statement-breakpoint
-- CONCURRENTLY is unavailable inside the migration transaction. Both lock and scan time are bounded.
-- squawk-ignore require-concurrent-index-deletion
DROP INDEX workflow.ix_wait_due;
--> statement-breakpoint
-- CONCURRENTLY is unavailable inside the migration transaction. Both lock and scan time are bounded.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_wait_due ON workflow.workflow_wait_checkpoint (org_id, resume_at, id) WHERE status = 'waiting' AND wait_kind = 'timer' AND resume_at IS NOT NULL;
--> statement-breakpoint
-- CONCURRENTLY is unavailable inside the migration transaction. Both lock and scan time are bounded.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_trigger_definition ON workflow.workflow_trigger(org_id,team_id,definition_id);
--> statement-breakpoint
CREATE TABLE workflow.webhook_route (
 id text NOT NULL,
 org_id text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by text NOT NULL DEFAULT 'system',
 version integer NOT NULL DEFAULT 1,
 CONSTRAINT pk_webhook_route PRIMARY KEY (id),
 CONSTRAINT ck_webhook_route_id CHECK (id ~ '^wft_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_webhook_route_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT fk_webhook_route_trigger FOREIGN KEY (id) REFERENCES workflow.workflow_trigger(id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE workflow.webhook_route ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workflow.webhook_route FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY webhook_route_org ON workflow.webhook_route USING (org_id = current_setting('fasrun.org_id', true)) WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
CREATE POLICY webhook_route_lookup ON workflow.webhook_route FOR SELECT USING (id = current_setting('fasrun.webhook_trigger_id', true));
--> statement-breakpoint
-- The migration owner backfills existing public endpoints. Application roles remain subject to FORCE RLS.
INSERT INTO workflow.webhook_route (id,org_id) SELECT id,org_id FROM workflow.workflow_trigger WHERE kind='webhook';
--> statement-breakpoint
COMMENT ON TABLE workflow.webhook_route IS '入站签名回调的组织定位索引，不含触发配置';
--> statement-breakpoint
COMMENT ON COLUMN workflow.webhook_route.id IS '外部回调触发器标识';
--> statement-breakpoint
COMMENT ON COLUMN workflow.webhook_route.org_id IS '回调所属组织';
--> statement-breakpoint
COMMENT ON COLUMN workflow.webhook_route.created_at IS '路由登记时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.webhook_route.updated_at IS '路由更新时间';
--> statement-breakpoint
COMMENT ON COLUMN workflow.webhook_route.created_by IS '系统登记来源';
--> statement-breakpoint
COMMENT ON COLUMN workflow.webhook_route.version IS '路由版本';
