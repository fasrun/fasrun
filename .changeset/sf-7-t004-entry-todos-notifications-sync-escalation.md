---
'@fasrun/plugin-entry-common': minor
'@fasrun/plugin-entry-node': minor
'@fasrun/plugin-entry-backend': minor
---

Add separated `todo_item`, `notification`, `notification_preference`, `notification_outbox`, and `team_pending_limit` schema/migrations with RLS, atomic 3-way channel resolution with 409 deduplication, pre-deadline reminders and L1/L2 escalation, 5-minute non-urgent notification coalescing, team pending-decision cap enforcement, org-scoped SSE event stream, and MCP tools `entry.list_todos` / `entry.list_notifications` (SF-7 T004).
