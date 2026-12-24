-- Atomic backfill under the table lock taken by ADD COLUMN.
ALTER TABLE entry.todo_item ADD COLUMN todo_code text;
--> statement-breakpoint
DO $$
BEGIN
  IF to_regclass('orchestration.work') IS NOT NULL THEN
    WITH numbered AS (
      SELECT t.id, w.work_seq, row_number() OVER (PARTITION BY t.org_id, t.work_id ORDER BY t.created_at, t.id) AS seq
      FROM entry.todo_item t JOIN orchestration.work w ON w.id=t.work_id AND w.org_id=t.org_id
    )
    UPDATE entry.todo_item t SET todo_code='TDO-' || n.work_seq || '-' || n.seq
    FROM numbered n WHERE t.id=n.id AND t.todo_code IS NULL;
  END IF;
END $$;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM entry.todo_item WHERE todo_code IS NULL
)
UPDATE entry.todo_item t SET todo_code='TDO-0-' || n.seq FROM numbered n WHERE t.id=n.id;
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE entry.todo_item ALTER COLUMN todo_code SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE entry.todo_item ADD CONSTRAINT uq_todo_item_org_code UNIQUE (org_id, todo_code);
--> statement-breakpoint
COMMENT ON COLUMN entry.todo_item.todo_code IS 'Stable TDO display code';
