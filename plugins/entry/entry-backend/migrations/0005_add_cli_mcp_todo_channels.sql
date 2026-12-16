-- Widen entry.todo_item.resolved_channel check constraint to include cli and mcp resolution channels (SF-8 T008, D-8, R-entry-007.S2).
-- squawk-ignore ban-drop-constraint
ALTER TABLE "entry"."todo_item" DROP CONSTRAINT "ck_todo_item_resolved_channel";
--> statement-breakpoint
ALTER TABLE "entry"."todo_item"
  ADD CONSTRAINT "ck_todo_item_resolved_channel"
  CHECK ("resolved_channel" is null or "resolved_channel" in ('workbench', 'feishu', 'github', 'cli', 'mcp')) NOT VALID;
