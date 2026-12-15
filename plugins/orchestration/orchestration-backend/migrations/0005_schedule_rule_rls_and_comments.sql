-- Row-level security (ENABLE + FORCE) and full comments for orchestration.schedule_rule and new orchestration.work columns (SF-8 T004, D-4, R-orchestration-010).
ALTER TABLE "orchestration"."schedule_rule" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orchestration"."schedule_rule" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "schedule_rule_org_isolation" ON "orchestration"."schedule_rule"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."work_type" IS '工作类型（feature | bug | maintenance | exploration），用于工作台发起与使用洞察统计';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."source" IS '工作来源（external_ticket | workbench | scheduled | drift_remediation）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."call_mode" IS '模型调用方式（personal_subscription | team_api），定时任务强制为 team_api';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."team_id" IS '所属团队标识（可选）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."repo" IS '目标代码仓库（owner/repo，可选）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."process_template_id" IS '关联处理流程模板标识（可选）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."schedule_rule_id" IS '触发该工作的定时任务规则标识（仅定时工作非空）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."dispatch_priority" IS '总控调度排队优先级（数值越高越先派发，默认 0）';
--> statement-breakpoint
COMMENT ON TABLE "orchestration"."schedule_rule" IS '定时任务规则表：由团队负责人预先授权，DBOS 按 cron 以服务账号与团队 API 触发';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."id" IS '定时规则标识，带 scr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."team_id" IS '所属团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."project_id" IS '目标项目标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."repo" IS '目标代码仓库（owner/repo）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."name" IS '定时规则名称（团队内唯一）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."cron_expr" IS '标准 5 字段 cron 表达式';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."timezone" IS '触发时区（IANA 名称，默认 Asia/Shanghai）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."process_template_id" IS '默认处理流程模板标识（可选）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."service_account_id" IS '执行触发所用的服务账号标识（sac_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."enabled" IS '规则是否启用';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."pre_authorized_by" IS '创建并预先授权该规则的团队负责人标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."pre_authorization_record_id" IS '规则关联的不可变预先授权记录标识（auth_）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."last_triggered_at" IS '最近一次触发时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."last_work_id" IS '最近一次触发创建的工作标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."last_skip_reason" IS '最近一次跳过或暂停触发的原因（如 previous_work_still_active、paused_by_pending_limit）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."schedule_rule"."version" IS '乐观锁版本号';
