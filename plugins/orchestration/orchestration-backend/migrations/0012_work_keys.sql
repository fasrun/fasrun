-- The migration owner holds the table lock until commit. App roles remain subject to RLS.
ALTER TABLE orchestration.work ADD COLUMN work_seq integer, ADD COLUMN work_key text;
--> statement-breakpoint
WITH numbered AS (
  SELECT id, 1000 + row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS seq
  FROM orchestration.work
)
UPDATE orchestration.work w SET work_seq = n.seq, work_key = 'WRK-' || n.seq
FROM numbered n WHERE w.id = n.id AND w.work_seq IS NULL;
--> statement-breakpoint
-- The backfill already holds ACCESS EXCLUSIVE until commit. Validate constraints atomically before unlocking.
-- squawk-ignore adding-not-nullable-field
ALTER TABLE orchestration.work ALTER COLUMN work_seq SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore adding-not-nullable-field
ALTER TABLE orchestration.work ALTER COLUMN work_key SET NOT NULL;
--> statement-breakpoint
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE orchestration.work ADD CONSTRAINT ck_work_key CHECK (work_seq >= 1001 AND work_key = 'WRK-' || work_seq);
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE orchestration.work ADD CONSTRAINT uq_work_org_work_key UNIQUE (org_id, work_key);
--> statement-breakpoint
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE orchestration.work ADD CONSTRAINT uq_work_org_work_seq UNIQUE (org_id, work_seq);
--> statement-breakpoint
COMMENT ON COLUMN orchestration.work.work_seq IS '组织内递增的工作序号，从 1001 开始';
--> statement-breakpoint
COMMENT ON COLUMN orchestration.work.work_key IS '工作编号 WRK-工作序号，展示和搜索使用';
