-- Atomic backfill under the table lock taken by ADD COLUMN.
ALTER TABLE connect.external_integration ADD COLUMN connector_seq integer, ADD COLUMN connector_code text;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, 0 + row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM connect.external_integration src
)
UPDATE connect.external_integration t SET connector_seq=n.seq, connector_code='CON-' || lpad(n.seq::text, greatest(3,length(n.seq::text)), '0')
FROM numbered n WHERE t.id=n.id AND t.connector_seq IS NULL;
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE connect.external_integration ALTER COLUMN connector_seq SET NOT NULL;
--> statement-breakpoint
COMMENT ON COLUMN connect.external_integration.connector_seq IS 'Organization sequence for CON';
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE connect.external_integration ALTER COLUMN connector_code SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE connect.external_integration ADD CONSTRAINT uq_external_integration_org_code UNIQUE (org_id, connector_code);
--> statement-breakpoint
COMMENT ON COLUMN connect.external_integration.connector_code IS 'Stable CON display code';
