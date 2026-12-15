-- Row-level security (ENABLE + FORCE) and full comments for entry search metadata & personal history tables (SF-7 T005, D-5, R-entry-005).
ALTER TABLE "entry"."search_document" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."search_document" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "search_document_org_isolation" ON "entry"."search_document"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "entry"."user_search_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."user_search_history" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "user_search_history_org_isolation" ON "entry"."user_search_history"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "entry"."search_document" IS '跨领域元数据搜索索引表：仅存编号、标题与状态元数据并配 pg_trgm 模糊索引，严禁存工单正文与源代码';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."id" IS '索引文档标识，带 srd_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."entity_type" IS '对象类型（work | execution | spec | repo | member | page）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."entity_id" IS '原始业务对象标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."code" IS '对象编号或前缀（如 SF-7、R-entry-005）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."title" IS '对象展示标题（支持中文 pg_trgm 模糊匹配）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."status" IS '对象当前状态';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."team_id" IS '归属团队标识（用于团队级权限过滤）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."required_permission" IS '查看该对象所需的权限点';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."content_excluded" IS '是否处于内容排除范围（为 true 时搜索绝不返回）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."search_document"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "entry"."user_search_history" IS '个人搜索与最近访问记录表：按组织 RLS 与成员标识严格个人隔离';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."id" IS '历史记录标识，带 ush_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."member_id" IS '归属成员标识（仅本人可见）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."kind" IS '记录类型（query 最近搜索词 | visit 最近访问对象）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."query_text" IS '搜索关键词（kind = query 时填写）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."entity_type" IS '访问对象类型（kind = visit 时填写）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."entity_id" IS '访问对象标识（kind = visit 时填写）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."entity_title" IS '访问对象标题（kind = visit 时填写）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."user_search_history"."version" IS '乐观锁版本号';
