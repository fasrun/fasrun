---
"@fasrun/plugin-entry-common": minor
"@fasrun/plugin-entry-backend": minor
---

Implement stateless Streamable HTTP MCP 2026-07-28 server (`POST /api/entry/v1/mcp` and `/api/entry/v1/mcp/:group`) backed by `@modelcontextprotocol/sdk` (MIT) with tool group filtering (excluding `admin` from default endpoint), readonly mode enforcement, explicit untrusted data tagging, long-running MCP task handles synchronized with work status, human-confirmation `input_required` boundary, and OAuth delegated audit (`<member> 经 <client>`) (`SF-5 T017`).
