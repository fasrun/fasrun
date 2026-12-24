-- Atomic backfill under the table lock taken by ADD COLUMN.
ALTER TABLE orchestration.proactive_observation ADD COLUMN observation_seq integer, ADD COLUMN observation_code text;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, 1000 + row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM orchestration.proactive_observation src
)
UPDATE orchestration.proactive_observation t SET observation_seq=n.seq, observation_code='OBS-' || n.seq
FROM numbered n WHERE t.id=n.id AND t.observation_seq IS NULL;
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE orchestration.proactive_observation ALTER COLUMN observation_seq SET NOT NULL;
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_observation.observation_seq IS 'Organization sequence for OBS';
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE orchestration.proactive_observation ALTER COLUMN observation_code SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE orchestration.proactive_observation ADD CONSTRAINT uq_proactive_observation_org_code UNIQUE (org_id, observation_code);
--> statement-breakpoint
COMMENT ON COLUMN orchestration.proactive_observation.observation_code IS 'Stable OBS display code';
