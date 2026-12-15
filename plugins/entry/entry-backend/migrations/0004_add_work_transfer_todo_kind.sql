-- Widen entry.todo_item.kind check constraint to include work_transfer for member offboarding transfer todos (SF-8 T002, D-2, R-identity-007.S2).
-- squawk-ignore ban-drop-constraint
ALTER TABLE "entry"."todo_item" DROP CONSTRAINT "ck_todo_item_kind";
--> statement-breakpoint
ALTER TABLE "entry"."todo_item"
  ADD CONSTRAINT "ck_todo_item_kind"
  CHECK ("kind" in ('spec_review', 'code_review', 'acceptance', 'merge_approval', 'waiting_input', 'needs_human', 'release_approval', 'plugin_review', 'policy_confirm', 'work_transfer')) NOT VALID;
