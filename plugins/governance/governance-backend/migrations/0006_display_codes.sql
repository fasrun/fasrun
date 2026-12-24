-- Atomic backfill under the table lock taken by ADD COLUMN.
ALTER TABLE governance.security_policy_proposal ADD COLUMN proposal_seq integer, ADD COLUMN proposal_code text;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, 1000 + row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM governance.security_policy_proposal src
)
UPDATE governance.security_policy_proposal t SET proposal_seq=n.seq, proposal_code='PRP-' || n.seq
FROM numbered n WHERE t.id=n.id AND t.proposal_seq IS NULL;
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE governance.security_policy_proposal ALTER COLUMN proposal_seq SET NOT NULL;
--> statement-breakpoint
COMMENT ON COLUMN governance.security_policy_proposal.proposal_seq IS 'Organization sequence for PRP';
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE governance.security_policy_proposal ALTER COLUMN proposal_code SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE governance.security_policy_proposal ADD CONSTRAINT uq_security_policy_proposal_org_code UNIQUE (org_id, proposal_code);
--> statement-breakpoint
COMMENT ON COLUMN governance.security_policy_proposal.proposal_code IS 'Stable PRP display code';
--> statement-breakpoint
ALTER TABLE governance.plugin_review_request ADD COLUMN review_seq integer, ADD COLUMN review_code text;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, 1000 + row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM governance.plugin_review_request src
)
UPDATE governance.plugin_review_request t SET review_seq=n.seq, review_code='REV-' || n.seq
FROM numbered n WHERE t.id=n.id AND t.review_seq IS NULL;
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE governance.plugin_review_request ALTER COLUMN review_seq SET NOT NULL;
--> statement-breakpoint
COMMENT ON COLUMN governance.plugin_review_request.review_seq IS 'Organization sequence for REV';
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE governance.plugin_review_request ALTER COLUMN review_code SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE governance.plugin_review_request ADD CONSTRAINT uq_plugin_review_request_org_code UNIQUE (org_id, review_code);
--> statement-breakpoint
COMMENT ON COLUMN governance.plugin_review_request.review_code IS 'Stable REV display code';
