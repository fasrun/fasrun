-- Only the migration owner reads across schemas. Standalone environment databases may lack orchestration.
ALTER TABLE environment.execution_run ADD COLUMN execution_code text;
--> statement-breakpoint
DO $$
BEGIN
  IF to_regclass('orchestration.work') IS NOT NULL THEN
    UPDATE environment.execution_run r
    SET execution_code = 'EXE-' || w.work_seq || '-' || r.attempt_number
    FROM orchestration.work w
    WHERE r.org_id = w.org_id AND r.work_id = w.id AND r.execution_code IS NULL;
  END IF;
END $$;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM environment.execution_run
)
UPDATE environment.execution_run r SET execution_code = 'EXE-0-' || n.seq
FROM numbered n WHERE r.id = n.id AND r.execution_code IS NULL;
--> statement-breakpoint
-- The backfill already holds ACCESS EXCLUSIVE until commit. Validate constraints atomically before unlocking.
-- squawk-ignore adding-not-nullable-field
ALTER TABLE environment.execution_run ALTER COLUMN execution_code SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE environment.execution_run ADD CONSTRAINT ck_execution_run_code CHECK (execution_code ~ '^EXE-([0-9]+-)?[1-9][0-9]*$');
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE environment.execution_run ADD CONSTRAINT uq_execution_run_org_code UNIQUE (org_id, execution_code);
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_run.execution_code IS '组织内执行编号 EXE-工作序号-尝试次数，供展示和搜索使用';
