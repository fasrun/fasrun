---
"@fasrun/plugin-environment-backend": minor
---

Add SF-6 T004 ordered executor chain controller (`[claude-code, codex, agy]`) with separated infrastructure retries (max 3, preserving attempt count), `needs_human` escalation, `ActiveExecutionTimer` excluding `waiting_input` pauses, and `NodeExecutionRunner` isolated git worktree / `fasrun/<workId>/attempt-<n>` branch resume / pre-post hooks / zero-commit failure / cancel-preserving-branch / human takeover lifecycle (`TC-DSP-004`, `TC-DSP-005`).
