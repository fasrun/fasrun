-- Atomic backfill under the table lock taken by ADD COLUMN.
ALTER TABLE spec.drift_finding ADD COLUMN drift_seq integer, ADD COLUMN drift_code text;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, 1000 + row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM spec.drift_finding src
)
UPDATE spec.drift_finding t SET drift_seq=n.seq, drift_code='DRF-' || n.seq
FROM numbered n WHERE t.id=n.id AND t.drift_seq IS NULL;
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE spec.drift_finding ALTER COLUMN drift_seq SET NOT NULL;
--> statement-breakpoint
COMMENT ON COLUMN spec.drift_finding.drift_seq IS 'Organization sequence for DRF';
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE spec.drift_finding ALTER COLUMN drift_code SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE spec.drift_finding ADD CONSTRAINT uq_drift_finding_org_code UNIQUE (org_id, drift_code);
--> statement-breakpoint
COMMENT ON COLUMN spec.drift_finding.drift_code IS 'Stable DRF display code';
