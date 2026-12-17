-- Add structured triage_confidence and triage_confidence_reason columns on orchestration.work (SF-9 T006, D-6, R-knowledge-002).
ALTER TABLE "orchestration"."work" ADD COLUMN "triage_confidence" text;
--> statement-breakpoint
ALTER TABLE "orchestration"."work" ADD COLUMN "triage_confidence_reason" text;
--> statement-breakpoint
ALTER TABLE "orchestration"."work"
  ADD CONSTRAINT "ck_work_triage_confidence"
  CHECK ("triage_confidence" is null or "triage_confidence" in ('high', 'medium', 'low')) NOT VALID;
--> statement-breakpoint
ALTER TABLE "orchestration"."work"
  ADD CONSTRAINT "ck_work_triage_confidence_reason_length"
  CHECK ("triage_confidence_reason" is null or char_length("triage_confidence_reason") <= 1000) NOT VALID;
