// Versioned product documentation catalog, llms.txt / llms-full.txt generator, and entry.search_docs engine (SF-8 T008, D-8, R-entry-007.S2, TC-MCP-003).
import {
  DocsSearchInputSchema,
  MCP_DEFAULT_EXPOSED_GROUPS,
  MCP_PROTOCOL_VERSION_TARGET,
  MCP_TOOL_GROUPS,
  type DocCategory,
  type DocEntry,
  type DocsSearchHit,
  type DocsSearchInput,
  type DocsSearchResponse,
  type HttpContractDefinition,
  type LlmsDocArtifacts,
} from '@fasrun/plugin-entry-common';
import type { DocsService } from '@fasrun/plugin-entry-node';
import { ALL_RESOURCE_HTTP_CONTRACTS } from './m1-contracts.js';

export const DEFAULT_DOCS_VERSION = '0.4.0';

export interface CreateDocsServiceOptions {
  readonly version?: string;
  readonly contracts?: readonly HttpContractDefinition[];
  readonly extraEntries?: readonly DocEntry[];
}

function summarizeOpenApiContracts(contracts: readonly HttpContractDefinition[]): string {
  const byPlugin = new Map<string, HttpContractDefinition[]>();
  for (const contract of contracts) {
    const list = byPlugin.get(contract.plugin) ?? [];
    list.push(contract);
    byPlugin.set(contract.plugin, list);
  }

  const lines: string[] = [
    'OpenAPI 3.1.0 is aggregated at `GET /api/entry/v1/openapi.json`. All business endpoints use `/api/<plugin>/v1/<resources>`, enforce RBAC permission declarations, and return RFC 9457 Problem Details on errors.',
    '',
  ];
  for (const [plugin, items] of [...byPlugin.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`### Plugin: ${plugin}`);
    for (const item of [...items].sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method))) {
      lines.push(
        `- \`${item.method} ${item.path}\` (\`${item.id}\`) — permission: \`${item.permission}\`, readOnly: \`${String(item.risk.readOnly)}\` — ${item.summary}`,
      );
    }
    lines.push('');
  }
  lines.push(
    '### M4 Team Adoption Endpoints',
    '- `GET/POST /api/governance/v1/budgets`, `POST /api/governance/v1/budget-releases/:id/decide` — hierarchical org > team > project > member budgets & release approvals',
    '- `GET/POST /api/governance/v1/security-policies`, `POST /api/governance/v1/security-policies/proposals/:id/confirm` — dual-control security policies (403 SoD self-confirm block)',
    '- `GET /api/governance/v1/audit`, `POST /api/governance/v1/audit/verify`, `POST /api/governance/v1/audit/export` — org/platform audit chain query, SHA-256 verification & export',
    '- `GET/POST /api/identity/v1/service-accounts`, `POST /api/identity/v1/members/:id/offboard`, `GET/POST/DELETE /api/identity/v1/me/tokens` — service accounts, 5-step offboarding & <=90d PATs',
    '- `GET/POST /api/identity/v1/platform/organizations`, `GET/PUT /api/identity/v1/platform/settings`, `POST /api/identity/v1/platform/releases/:id/approve`, `GET /api/identity/v1/platform/backups` — platform governance',
    '- `POST /api/orchestration/v1/works`, `GET /api/orchestration/v1/works/:id`, `POST /api/orchestration/v1/works/:id/transfer`, `GET/POST /api/orchestration/v1/schedules` — workbench work start, status, transfer & DBOS schedules',
    '- `GET/POST /api/connect/v1/integrations`, `GET/POST /api/connect/v1/mcp-clients` — external integration health & pre-registered MCP client management',
    '- `GET /api/spec/v1/catalog`, `GET/POST /api/spec/v1/drifts` — active spec catalog & 3-source drift detection',
    '- `GET/POST /api/knowledge/v1/{processes,spec-templates,guidelines,fasfile,repo-settings}` — org guidelines, process/spec templates, cached Fasfile & repo autonomy settings',
    '- `GET /api/insight/v1/usage`, `GET/PUT /api/insight/v1/platform/telemetry` — customer usage insights & 3-level product telemetry',
    '- `POST /api/entry/v1/mcp`, `POST /api/entry/v1/mcp/:group`, `GET /api/entry/v1/docs/llms.txt`, `GET /api/entry/v1/docs/llms-full.txt`, `GET /api/entry/v1/docs/search` — stateless MCP 2026-07-28 & versioned docs',
  );
  return lines.join('\n');
}

export function buildVersionedDocEntries(
  version: string,
  contracts: readonly HttpContractDefinition[] = ALL_RESOURCE_HTTP_CONTRACTS,
): readonly DocEntry[] {
  return [
    {
      id: `doc-overview-${version}`,
      slug: 'overview',
      title: 'Fasrun 帆驭 Product Overview & Spec-Driven Control Plane',
      category: 'overview',
      version,
      path: 'docs/llms-full.txt#overview',
      summary:
        '帆驭 (Fasrun) is a spec-driven AI Agent control plane and deterministic runtime guardrail platform governed by Fasfile.',
      keywords: ['fasrun', '帆驭', 'overview', 'spec-driven', 'fasfile', 'control-plane', 'guardrails'],
      content: [
        '帆驭 (Fasrun) 是一套 Spec 驱动的面向软件交付团队的 AI Agent 控制平面与运行时基础设施。它通过 Fasfile 将企业治理公理与安全约束代码化，为自主 Agent 提供确定性执行保障。',
        '',
        'Core architecture:',
        '- Spec-first delivery: every work progresses through requirements -> design -> tasks specification PRs before implementation code PRs.',
        '- Multi-host security boundary: only `FASRUN-CORE-SVC` accesses PostgreSQL (with mandatory `ENABLE + FORCE ROW LEVEL SECURITY`); `FASRUN-CONNECT-SVC`, `FASRUN-NODE-SVC`, and `FASRUN-PORTAL-WEB` never connect to the database directly.',
        '- Deterministic control flow: durable DBOS execution separates untrusted ticket inputs (`DataRef` with `trust: "untrusted"`) from trusted planning context.',
        '- Multi-entry parity: Workbench Web Portal, Stateless Streamable HTTP MCP 2026-07-28, and `fasrun` CLI (`fas`) share identical contracts, RBAC permissions, and audit trails.',
      ].join('\n'),
    },
    {
      id: `doc-capabilities-${version}`,
      slug: 'capabilities',
      title: 'Platform Capabilities (M1–M4 Domain Plugins)',
      category: 'capabilities',
      version,
      path: 'docs/llms-full.txt#capabilities',
      summary:
        'Nine domain plugins covering identity, governance, orchestration, connect, spec, knowledge, environment, insight, and entry.',
      keywords: [
        'capabilities',
        'plugins',
        'governance',
        'identity',
        'orchestration',
        'connect',
        'spec',
        'knowledge',
        'insight',
        'entry',
        'environment',
      ],
      content: [
        'Fasrun organizes domain logic into isolated plugins:',
        '1. `identity` — OIDC/Keycloak, RFC 8628 device auth, RBAC with SoD, <=90-day PATs, service accounts, 5-step member offboarding, platform organization provisioning.',
        '2. `governance` — Hierarchical org/team/project/member budgets (warn_only / hard_limit with downgrade or release todo), dual-control security policies (4 categories), tamper-evident SHA-256 audit hash chains and CSV/JSON export.',
        '3. `orchestration` — Two-phase durable execution, workbench work initiation (B6), DBOS scheduled task rules bound to service accounts & team API, offboarding work transfer, and C1 dispatch queue/budget release.',
        '4. `connect` — Zero-DB external gateway with AES-256-GCM envelope encryption for GitHub, Feishu, Jira Cloud, TokenHub model gateway, and C9 pre-registered MCP clients.',
        '5. `spec` — Active spec directory catalog, spec layer PR lifecycle, `Fasfile` validation, and 3-source drift detection (missing test trace, untracked capability changes, periodic agent audit).',
        '6. `knowledge` — Versioned org guidelines, process templates, append-only spec templates, cached main-branch read-only `Fasfile`, and repository autonomy settings.',
        '7. `environment` — mTLS gRPC node registry (`FASRUN-NODE-SVC`), scheduler concurrency & personal-subscription isolation, worktree execution lifecycle.',
        '8. `insight` — OpenTelemetry execution traces, customer-side usage insights (value & dependency metrics), and 3-level privacy-preserving product telemetry (level 0 default off, level 1 >=5 member threshold, level 2 HMAC pseudonymized).',
        '9. `entry` — Unified HTTP/OpenAPI 3.1, Stateless Streamable HTTP MCP 2026-07-28, separated todos & coalesced notifications, `pg_trgm` metadata search, Agent Skills, and versioned docs retrieval.',
      ].join('\n'),
    },
    {
      id: `doc-openapi-${version}`,
      slug: 'openapi',
      title: 'OpenAPI 3.1 HTTP API Reference Summary',
      category: 'openapi',
      version,
      path: 'docs/llms-full.txt#openapi',
      summary:
        'Resourceful `/api/<plugin>/v1/<resources>` HTTP endpoints, permission annotations, idempotency, and ETag concurrency contracts.',
      keywords: ['openapi', 'http', 'api', 'rest', 'endpoints', 'idempotency', 'etag', 'cursor'],
      content: summarizeOpenApiContracts(contracts),
    },
    {
      id: `doc-auth-${version}`,
      slug: 'authentication',
      title: 'Authentication, OAuth Device Flow, PATs & MCP Client Pre-Registration',
      category: 'auth',
      version,
      path: 'docs/llms-full.txt#authentication',
      summary:
        'How IDE, CLI, and MCP clients authenticate via OAuth 2.0 RFC 8628 device authorization, <=90-day PATs, and pre-registered MCP client enforcement.',
      keywords: ['auth', 'oauth', 'device-auth', 'pat', 'token', 'mcp-client', 'rbac', 'audit', 'delegated'],
      content: [
        '### Supported Authentication Methods',
        '1. **OAuth 2.0 Device Authorization (`fasrun login`)** — Recommended for developers and IDE/MCP clients. Discovers `/.well-known/oauth-authorization-server`, requires explicit human confirmation at `/api/identity/v1/device-auth/confirm`, and stores credentials with mode `0600` in `$FASRUN_CONFIG/credentials.json`.',
        '2. **Personal Access Tokens (PAT, `fas_pat_...`)** — Managed in Personal Settings (B19) via `/api/identity/v1/me/tokens`. Maximum TTL is strictly `<= 90` days (or stricter org policy). Plaintext token is returned once on creation and never stored; DB persists only SHA-256 hash and prefix. Logging out of the web session never revokes active PATs or authorized OAuth clients.',
        '3. **Service Account Tokens** — Scoped to an organization or team for scheduled jobs and CI integrations. Forbidden from interactive login, device auth confirmation, and human-only approval roles.',
        '',
        '### MCP Pre-Registered Client Enforcement & Delegated Audit',
        '- Third-party MCP clients MUST be pre-registered and enabled in C9 (`/api/connect/v1/mcp-clients`). Unregistered or disabled clients are rejected with HTTP `403 unauthorized_client` / `identity.mcp_client_not_registered` and audited.',
        '- Every operation executed via a delegated OAuth client is recorded in both `governance.audit_event` and the work timeline as `"<成员> 经 <客户端名>"` (e.g. `"Alice 经 Claude Desktop"`).',
        '- Pass `X-Fasrun-Org-Id` and optional `X-Fasrun-Team-Id` headers for explicit multi-org / team scope routing; cross-org access without membership returns HTTP `403`.',
      ].join('\n'),
    },
    {
      id: `doc-mcp-${version}`,
      slug: 'mcp',
      title: `MCP ${MCP_PROTOCOL_VERSION_TARGET} Stateless HTTP Endpoint, Tool Groups & Long Tasks`,
      category: 'mcp',
      version,
      path: 'docs/llms-full.txt#mcp',
      summary:
        'Stateless Streamable HTTP MCP 2026-07-28 endpoints, grouped routing, risk annotations, readonly mode, long-running task handles, and human confirmation boundary.',
      keywords: [
        'mcp',
        '2026-07-28',
        'readonly',
        'annotations',
        'groups',
        'admin',
        'task',
        'input_required',
        'untrusted',
      ],
      content: [
        `Fasrun exposes a stateless Streamable HTTP MCP endpoint targeting protocol version \`${MCP_PROTOCOL_VERSION_TARGET}\` (zero sticky sessions, no \`Mcp-Session-Id\`; GET/DELETE return HTTP 405).`,
        '',
        '### Endpoint Grouping',
        `- Default endpoint: \`POST /api/entry/v1/mcp\` — exposes groups: ${MCP_DEFAULT_EXPOSED_GROUPS.map((g) => `\`${g}\``).join(', ')}. **NEVER exposes \`admin\` tools.**`,
        `- Grouped endpoints: \`POST /api/entry/v1/mcp/:group\` for groups: ${MCP_TOOL_GROUPS.map((g) => `\`${g}\``).join(', ')}.`,
        '- `/api/entry/v1/mcp/admin` enforces independent administrative authorization (`entry.mcp_admin_forbidden`, HTTP 403) even for `tools/list`.',
        '',
        '### Risk Attributes & Readonly Mode',
        '- Every MCP tool declares `risk: { readOnly, destructive, idempotent }` exposed via MCP `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`). Omitted risk attributes default conservatively to `{ readOnly: false, destructive: false, idempotent: false }`.',
        '- Sending header `X-Fasrun-Mcp-Readonly: true` or query `?readonly=true` blocks all non-`readOnly` tool calls with HTTP `403` RFC 9457 error `entry.mcp_readonly_blocked` and writes an audit record. Legacy `X-Fasrun-Mcp-Mode: readonly` / `?mode=readonly` is also supported.',
        '',
        '### Long-Running Task Handles, Human Confirmation & Untrusted Data',
        '- `orchestration.start_work` returns a long-running task handle (`McpTaskHandle`) polled via `orchestration.get_task_status` or `orchestration.get_work`. Task status strictly maps `WorkStatus` to `working | input_required | completed | failed | cancelled`.',
        '- Human-approval tools (`spec.approve_spec_layer`, `orchestration.approve_gate`) NEVER approve directly; they return `{ status: "input_required", requiresHumanConfirmation: true, workbenchUrl }`.',
        '- External ticket titles, bodies, logs, and unconfirmed drafts carry `{ value, trust: "untrusted", source }` labels.',
      ].join('\n'),
    },
    {
      id: `doc-cli-${version}`,
      slug: 'cli',
      title: 'CLI (`fasrun` / `fas`) Commands, `--json` Envelope & Exit Codes',
      category: 'cli',
      version,
      path: 'docs/llms-full.txt#cli',
      summary:
        'Non-interactive CLI commands (`fasrun work start`, `fasrun work status`, `fasrun todo answer`) with MCP-aligned `--json` output and deterministic exit codes.',
      keywords: ['cli', 'fasrun', 'fas', 'work', 'start', 'status', 'todo', 'answer', 'json', 'exit-code'],
      content: [
        'The `fasrun` CLI (alias `fas`) is completely non-interactive (never blocks on stdin) and emits a single machine-readable JSON object when `--json` is passed: `{ "ok": true, "command": "<id>", "result": ... }` or `{ "ok": false, "command": "<id>", "error": { "code": "...", "message": "..." } }`.',
        '',
        '### Core Work & Todo Commands (MCP-Aligned Contracts)',
        '- `fasrun work start --project <id> --title <title> [--team <id>] [--repo <owner/repo>] [--work-type feature|bug|maintenance|exploration] [--goal <text>] [--call-mode personal_subscription|team_api] --json` — returns `{ task, work, actorDisplay }` matching MCP `orchestration.start_work`.',
        '- `fasrun work status <workId> --json` — returns `{ id, projectId, teamId, repo, title, workType, status, phase, task, ... }` matching MCP `orchestration.get_work` / `orchestration.get_task_status`.',
        '- `fasrun todo [--status pending|completed|invalidated] [--team <id>] --json` — lists actionable todos.',
        '- `fasrun todo answer <todoId> [--option <optionId>] [--answer <text>] [--adopt-recommended] --json` — resolves a pending todo via CLI channel and returns `{ todoId, workId, gateId, title, status, resolvedBy, resolvedChannel, actorDisplay, syncResults }` matching MCP `entry.answer_todo`.',
        '',
        '### Other Developer & Operator Commands',
        '- `fasrun login`, `fasrun init`, `fasrun check`, `fasrun spec validate`, `fasrun spec archive`, `fasrun plugin new`, `fasrun migrate`, `fasrun seed`, `fasrun setup`, `fasrun node join`.',
        '',
        '### Environment Variables',
        '- `FASRUN_ENDPOINT`: Control plane base URL.',
        '- `FASRUN_API_KEY` (or `FASRUN_TOKEN`): Bearer PAT or access token (overrides saved login credentials).',
        '- `FASRUN_CONFIG`: Directory storing `credentials.json` (mode `0600`).',
      ].join('\n'),
    },
    {
      id: `doc-errors-${version}`,
      slug: 'errors',
      title: 'RFC 9457 Error Codes & Deterministic CLI Exit Codes',
      category: 'errors',
      version,
      path: 'docs/llms-full.txt#errors',
      summary:
        'Standard RFC 9457 Problem Details error codes (`<plugin>.<name>`) and fixed CLI exit codes (`0, 1, 2, 3, 4, 5`).',
      keywords: ['errors', 'rfc9457', 'problem-details', 'exit-code', '401', '403', '404', '409', '422', '503'],
      content: [
        '### HTTP Error Format (RFC 9457 `application/problem+json`)',
        'Every error response includes `{ type, title, status, detail, code, requestId }`:',
        '- `identity.missing_token` / `identity.invalid_token` / `identity.session_revoked` (401)',
        '- `identity.forbidden` / `identity.mcp_client_not_registered` (403)',
        '- `entry.cross_org_forbidden` / `entry.mcp_readonly_blocked` / `entry.mcp_admin_forbidden` / `entry.mcp_client_forbidden` (403)',
        '- `entry.invalid_mcp_group` / `orchestration.validation_failed` (422)',
        '- `governance.budget_exceeds_parent` (422) / `governance.policy_sod_violation` (403)',
        '- `identity.pat_ttl_exceeded` / `identity.retention_below_minimum` / `identity.staging_acceptance_required` (422)',
        '- `knowledge.required_section_removed` / `knowledge.autonomy_exceeds_org_limit` (422)',
        '- `insight.product_event_text_forbidden` (422)',
        '',
        '### Deterministic CLI Exit Codes',
        '- `0` (`OK`): Command succeeded.',
        '- `1` (`CHECK_FAILED`): Local validation or check reported failures (`fasrun check`, `fasrun spec validate`).',
        '- `2` (`USAGE`): Missing/invalid arguments, flags, or request validation error (HTTP 400/422).',
        '- `3` (`CONFIG_OR_AUTH`): Missing configuration (`FASRUN_ENDPOINT`), authentication failure, or permission denied (HTTP 401/403).',
        '- `4` (`NOT_FOUND` / `CONFLICT` / `UNREACHABLE` in login): Resource not found (HTTP 404) or state conflict such as already-resolved todo (HTTP 409/412).',
        '- `5` (`UPSTREAM_UNAVAILABLE` / `OTHER`): Control plane unreachable or upstream 5xx error (HTTP 502/503/504).',
      ].join('\n'),
    },
    {
      id: `doc-skills-${version}`,
      slug: 'skills',
      title: 'Agent Skills Package (`skills/`) for Coding Agents',
      category: 'skills',
      version,
      path: 'docs/llms-full.txt#skills',
      summary:
        'Four Agent Skills specification packages in `skills/`: fasrun-work, fasrun-todo, fasrun-spec, and fasrun-plugin.',
      keywords: ['skills', 'agent-skills', 'fasrun-work', 'fasrun-todo', 'fasrun-spec', 'fasrun-plugin', 'SKILL.md'],
      content: [
        'Fasrun ships four Agent Skills packages under `skills/` ready for standalone distribution (`fasrun/skills`):',
        '- `skills/fasrun-work/SKILL.md` — Start new works, poll long-running task handles via CLI/MCP, respect untrusted data tags and human confirmation gates.',
        '- `skills/fasrun-todo/SKILL.md` — List pending actionable todos, inspect decision cards, answer clarifications via `fasrun todo answer` or `entry.answer_todo`, handle concurrency conflicts.',
        '- `skills/fasrun-spec/SKILL.md` — Author requirements/design/tasks spec layers, validate with `fasrun spec validate`, respect approval boundaries and `fasrun spec archive`.',
        '- `skills/fasrun-plugin/SKILL.md` — Scaffold domain plugins with `fasrun plugin new`, obey 4-layer backend architecture, RLS migrations, and ESLint boundary rules.',
      ].join('\n'),
    },
  ];
}

function tokenizeQuery(raw: string): string[] {
  const lowered = raw.trim().toLowerCase();
  if (!lowered) return [];
  const pieces = lowered
    .split(/[\s/.,:;()[\]{}'"`]+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  return [...new Set([lowered, ...pieces])];
}

function extractSnippet(content: string, terms: readonly string[]): string {
  const lines = content
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (terms.some((term) => lower.includes(term))) {
      return line.length > 220 ? `${line.slice(0, 217)}...` : line;
    }
  }
  const first = lines[0] ?? '';
  return first.length > 220 ? `${first.slice(0, 217)}...` : first;
}

function scoreDocEntry(entry: DocEntry, normalizedQuery: string, terms: readonly string[]): number {
  const titleLower = entry.title.toLowerCase();
  const slugLower = entry.slug.toLowerCase();
  const summaryLower = entry.summary.toLowerCase();
  const contentLower = entry.content.toLowerCase();
  const keywordsLower = entry.keywords.map((k) => k.toLowerCase());

  let score = 0;
  if (slugLower === normalizedQuery) score += 120;
  if (keywordsLower.some((k) => k === normalizedQuery)) score += 50;
  if (titleLower.includes(normalizedQuery)) score += 60;
  if (summaryLower.includes(normalizedQuery)) score += 35;
  if (contentLower.includes(normalizedQuery)) score += 25;

  for (const term of terms) {
    if (term === normalizedQuery) continue;
    if (keywordsLower.some((k) => k === term)) score += 30;
    else if (keywordsLower.some((k) => k.includes(term))) score += 16;
    if (titleLower.includes(term)) score += 20;
    if (summaryLower.includes(term)) score += 12;
    if (contentLower.includes(term)) score += 6;
  }

  return score;
}

export function renderLlmsTxt(version: string, entries: readonly DocEntry[]): string {
  const lines: string[] = [
    '# Fasrun 帆驭',
    '',
    '> 帆驭 (Fasrun) 是一套 Spec 驱动的面向软件交付团队的 AI Agent 控制平面与运行时基础设施。它通过 Fasfile 将企业治理公理与安全约束代码化，为自主 Agent 提供确定性执行保障。',
    '',
    `Version: ${version}`,
    `MCP Protocol Target: ${MCP_PROTOCOL_VERSION_TARGET}`,
    'Full Reference: `docs/llms-full.txt` (`GET /api/entry/v1/docs/llms-full.txt`)',
    'MCP Search Tool: `entry.search_docs` (group: `knowledge`)',
    '',
    '## Documentation Index',
    '',
  ];
  for (const entry of entries) {
    lines.push(`- [${entry.title}](${entry.path}) (${entry.category}): ${entry.summary}`);
  }
  lines.push(
    '',
    '## Agent Skills',
    '',
    '- [fasrun-work](skills/fasrun-work/SKILL.md): Start and follow works via CLI (`fasrun work start/status`) and MCP long-running tasks.',
    '- [fasrun-todo](skills/fasrun-todo/SKILL.md): List and answer actionable todos via `fasrun todo` / `fasrun todo answer` and MCP `entry.answer_todo`.',
    '- [fasrun-spec](skills/fasrun-spec/SKILL.md): Author, validate, review, and archive spec-first change directories (`fasrun spec validate/archive`).',
    '- [fasrun-plugin](skills/fasrun-plugin/SKILL.md): Scaffold and develop Fasrun domain plugins (`fasrun plugin new`) with strict boundary and RLS rules.',
    '',
  );
  return lines.join('\n');
}

export function renderLlmsFullTxt(version: string, entries: readonly DocEntry[]): string {
  const lines: string[] = [
    '# Fasrun 帆驭 — Full Versioned Reference (`llms-full.txt`)',
    '',
    '> 帆驭 (Fasrun) 是一套 Spec 驱动的面向软件交付团队的 AI Agent 控制平面与运行时基础设施。它通过 Fasfile 将企业治理公理与安全约束代码化，为自主 Agent 提供确定性执行保障。',
    '',
    `Version: ${version}`,
    `MCP Protocol Target: ${MCP_PROTOCOL_VERSION_TARGET}`,
    '',
  ];
  for (const entry of entries) {
    lines.push(
      `---`,
      '',
      `## ${entry.title} {#${entry.slug}}`,
      '',
      `Category: \`${entry.category}\` | Version: \`${entry.version}\``,
      '',
      entry.content,
      '',
    );
  }
  return lines.join('\n');
}

export function createDocsService(options: CreateDocsServiceOptions = {}): DocsService {
  const version = options.version ?? DEFAULT_DOCS_VERSION;
  const baseEntries = buildVersionedDocEntries(version, options.contracts ?? ALL_RESOURCE_HTTP_CONTRACTS);
  const allEntries: readonly DocEntry[] = [...baseEntries, ...(options.extraEntries ?? [])];

  return {
    version,

    listEntries(filter?: { readonly category?: DocCategory; readonly version?: string }): readonly DocEntry[] {
      return allEntries.filter((entry) => {
        if (filter?.category && entry.category !== filter.category) return false;
        if (filter?.version && entry.version !== filter.version) return false;
        return true;
      });
    },

    searchDocs(rawInput: DocsSearchInput): DocsSearchResponse {
      const input = DocsSearchInputSchema.parse(rawInput);
      const targetVersion = input.version ?? version;
      const limit = input.limit ?? 8;
      const normalizedQuery = input.query.trim().toLowerCase();
      if (!normalizedQuery) {
        return { query: input.query, version: targetVersion, totalCount: 0, items: [] };
      }
      const terms = tokenizeQuery(input.query);

      const candidates = allEntries.filter((entry) => {
        if (input.category && entry.category !== input.category) return false;
        if (input.version && entry.version !== input.version) return false;
        return true;
      });

      const hits: DocsSearchHit[] = [];
      for (const entry of candidates) {
        const score = scoreDocEntry(entry, normalizedQuery, terms);
        if (score > 0) {
          hits.push({
            id: entry.id,
            slug: entry.slug,
            title: entry.title,
            category: entry.category,
            version: entry.version,
            path: entry.path,
            summary: entry.summary,
            snippet: extractSnippet(entry.content, terms),
            score,
          });
        }
      }

      hits.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
      const sliced = hits.slice(0, limit);
      return {
        query: input.query,
        version: targetVersion,
        totalCount: hits.length,
        items: sliced,
      };
    },

    generateLlmsArtifacts(): LlmsDocArtifacts {
      return {
        version,
        llmsTxt: renderLlmsTxt(version, allEntries),
        llmsFullTxt: renderLlmsFullTxt(version, allEntries),
        entries: allEntries,
      };
    },
  };
}
