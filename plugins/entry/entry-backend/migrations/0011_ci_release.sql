SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
-- Replace the check atomically. Existing rows satisfy the wider constraint.
-- squawk-ignore ban-drop-constraint
ALTER TABLE entry.todo_item DROP CONSTRAINT ck_todo_item_kind;
--> statement-breakpoint
ALTER TABLE entry.todo_item ADD CONSTRAINT ck_todo_item_kind CHECK (kind in ('spec_review', 'code_review', 'acceptance', 'merge_approval', 'waiting_input', 'needs_human', 'release_approval', 'plugin_review', 'policy_confirm', 'work_transfer', 'ci_release')) NOT VALID;
