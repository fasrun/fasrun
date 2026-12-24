-- Atomic backfill under the table lock taken by ADD COLUMN.
ALTER TABLE environment.execution_node ADD COLUMN node_seq integer, ADD COLUMN node_code text;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, 0 + row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM environment.execution_node src
)
UPDATE environment.execution_node t SET node_seq=n.seq, node_code='NOD-' || lpad(n.seq::text, greatest(3,length(n.seq::text)), '0')
FROM numbered n WHERE t.id=n.id AND t.node_seq IS NULL;
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE environment.execution_node ALTER COLUMN node_seq SET NOT NULL;
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_node.node_seq IS 'Organization sequence for NOD';
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE environment.execution_node ALTER COLUMN node_code SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE environment.execution_node ADD CONSTRAINT uq_execution_node_org_code UNIQUE (org_id, node_code);
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_node.node_code IS 'Stable NOD display code';
--> statement-breakpoint
ALTER TABLE environment.execution_env_template ADD COLUMN template_seq integer, ADD COLUMN template_code text;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, 0 + row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM environment.execution_env_template src
)
UPDATE environment.execution_env_template t SET template_seq=n.seq, template_code='ENV-' || lpad(n.seq::text, greatest(3,length(n.seq::text)), '0')
FROM numbered n WHERE t.id=n.id AND t.template_seq IS NULL;
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE environment.execution_env_template ALTER COLUMN template_seq SET NOT NULL;
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_env_template.template_seq IS 'Organization sequence for ENV';
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE environment.execution_env_template ALTER COLUMN template_code SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE environment.execution_env_template ADD CONSTRAINT uq_env_template_org_code UNIQUE (org_id, template_code);
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_env_template.template_code IS 'Stable ENV display code';
