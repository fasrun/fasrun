ALTER TABLE orchestration.work ADD COLUMN IF NOT EXISTS description text;
--> statement-breakpoint
COMMENT ON COLUMN orchestration.work.description IS '可编辑的工作说明。未填写时沿用受理信息，不覆盖已确认的规格与执行记录';
