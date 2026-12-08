-- RLS and Chinese comments for orchestration.plan_cache (SF-5 T013, D-13).

ALTER TABLE "orchestration"."plan_cache" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."plan_cache" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "plan_cache_org_isolation" ON "orchestration"."plan_cache"
  USING ("org_id" = current_setting('fasrun.org_id', true))
  WITH CHECK ("org_id" = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."plan_cache" IS '已校验控制流计划结构缓存，按处理流程版本、规格结构哈希、环境模板版本与策略版本复用';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."id" IS '计划缓存主键（前缀 plc_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."org_id" IS '所属组织主键（前缀 org_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."workflow_version" IS '处理流程版本号';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."spec_structure_hash" IS '与步骤编号无关的规格任务结构哈希';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."env_template_version" IS '执行环境模板版本号';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."policy_version" IS '组织与项目策略版本号';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."structure_signature" IS '计划结构签名（步骤编号无关）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."plan_template" IS '已通过五项校验的控制流计划结构模板（JSONB）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."hit_count" IS '缓存累计命中次数';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."last_hit_at" IS '最近一次缓存命中时间';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."created_at" IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."updated_at" IS '最后更新时间';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."created_by" IS '创建人或系统主体标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."plan_cache"."version" IS '乐观锁版本号';
