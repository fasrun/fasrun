-- Validate triage confidence constraints and add column comments on orchestration.work (SF-9 T006, D-6, R-knowledge-002).
ALTER TABLE "orchestration"."work" VALIDATE CONSTRAINT "ck_work_triage_confidence";
--> statement-breakpoint
ALTER TABLE "orchestration"."work" VALIDATE CONSTRAINT "ck_work_triage_confidence_reason_length";
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."triage_confidence" IS '澄清分级步骤写入的结构化置信度（high / medium / low），用于工作列表与总控调度排序；低置信度强制进入澄清回路，不可信置信度绝不减少校验关卡。';
--> statement-breakpoint
COMMENT ON COLUMN "orchestration"."work"."triage_confidence_reason" IS '澄清分级置信度理由说明（最多 1000 字符）。';
