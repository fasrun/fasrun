-- Mandatory org RLS policy and table/column comments for spec.archived_design_index (SF-9 T006, D-6, R-spec-010).
ALTER TABLE "spec"."archived_design_index" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "spec"."archived_design_index" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "rls_archived_design_index_org_isolation" ON "spec"."archived_design_index"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "spec"."archived_design_index" IS '已归档 design.md 按能力域索引表，供规划同一能力域新工作时加载历史设计决策作为可信只读参考输入。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."id" IS '主键（adi_ 前缀 ULID）。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."org_id" IS '所属组织 ID（org_ 前缀），受强制 RLS 约束。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."repo" IS '归档所属仓库全名（默认 default）。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."change_id" IS '归档变更编号（如 SF-9）。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."change_name" IS '归档变更目录原名（如 SF-9-extensibility-and-insights）。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."archived_date" IS '归档日期（YYYY-MM-DD）。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."archive_path" IS '归档后目录相对路径（changes/archive/<date>-<change>）。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."design_path" IS '归档后 design.md 相对路径。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."capabilities" IS '本次归档涉及的能力域名称列表 JSON 数组。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."design_items" IS '提取的 D-* 设计条目编号、标题与决策摘要 JSON 数组。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."summary" IS '本次归档设计的整体决策摘要。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."data_ref" IS '归档设计的不可变数据引用（ref://spec/archived_design/...）。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."created_at" IS '创建时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."updated_at" IS '最后更新时间（UTC）。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."created_by" IS '执行归档的主体标识。';
--> statement-breakpoint
COMMENT ON COLUMN "spec"."archived_design_index"."version" IS '乐观锁版本号。';
