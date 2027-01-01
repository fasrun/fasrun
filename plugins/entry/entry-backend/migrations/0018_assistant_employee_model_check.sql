SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
-- Bound scans while replacing the existing equivalent JSON checks in this transaction.
SET LOCAL statement_timeout = '30s';
--> statement-breakpoint
-- Same-statement replacement preserves the existing guarantee and spells out NULL handling.
-- squawk-ignore ban-drop-constraint
ALTER TABLE entry.assistant_employee DROP CONSTRAINT ck_assistant_employee_model_json, ADD CONSTRAINT ck_assistant_employee_model_json CHECK (model_json IS NULL OR jsonb_typeof(model_json) = 'object') NOT VALID;
--> statement-breakpoint
-- Atomic upgrade with bounded lock and statement timeouts.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE entry.assistant_employee VALIDATE CONSTRAINT ck_assistant_employee_model_json;
