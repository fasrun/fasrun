-- Atomic backfill under the table lock taken by ADD COLUMN.
ALTER TABLE knowledge.change_proposal ADD COLUMN proposal_seq integer, ADD COLUMN proposal_code text;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, coalesce((SELECT max(p.proposal_seq) FROM governance.security_policy_proposal p WHERE p.org_id=src.org_id),1000) + row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM knowledge.change_proposal src
)
UPDATE knowledge.change_proposal t SET proposal_seq=n.seq, proposal_code='PRP-' || n.seq
FROM numbered n WHERE t.id=n.id AND t.proposal_seq IS NULL;
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE knowledge.change_proposal ALTER COLUMN proposal_seq SET NOT NULL;
--> statement-breakpoint
COMMENT ON COLUMN knowledge.change_proposal.proposal_seq IS 'Organization sequence for PRP';
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE knowledge.change_proposal ALTER COLUMN proposal_code SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE knowledge.change_proposal ADD CONSTRAINT uq_change_proposal_org_code UNIQUE (org_id, proposal_code);
--> statement-breakpoint
COMMENT ON COLUMN knowledge.change_proposal.proposal_code IS 'Stable PRP display code';
