// CLI client library for `fasrun work start`, `fasrun work status`, and `fasrun todo answer` with MCP-aligned contracts and fixed exit codes (SF-8 T008, D-8, R-entry-007.S2, TC-MCP-003).
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  mapWorkStatusToMcpTaskStatus,
  type McpTaskHandle,
  type McpTodoAnswerResult,
  type McpWorkStartResult,
  type McpWorkStatusResult,
  type UntrustedTaggedValue,
} from '@fasrun/plugin-entry-common';
import { CliError, CliErrorCodes } from '../errors.js';

interface StoredCredentials {
  readonly endpoint?: string;
  readonly access_token?: string;
  readonly accessToken?: string;
}

export interface ControlPlaneClientOptions {
  readonly endpoint?: string;
  readonly token?: string;
  readonly orgId?: string;
  readonly teamId?: string;
}

export interface WorkStartOptions extends ControlPlaneClientOptions {
  readonly projectId: string;
  readonly title: string;
  readonly repo?: string;
  readonly workType?: 'feature' | 'bug' | 'maintenance' | 'exploration';
  readonly goal?: string;
  readonly callMode?: 'personal_subscription' | 'team_api';
  readonly processTemplateId?: string;
}

export interface WorkStatusOptions extends ControlPlaneClientOptions {
  readonly workId: string;
}

export interface TodoAnswerOptions extends ControlPlaneClientOptions {
  readonly todoId: string;
  readonly optionId?: string;
  readonly answer?: string;
  readonly decision?: 'approve' | 'reject' | 'adopt_recommendation' | 'answer';
  readonly adoptRecommended?: boolean;
}

function readStoredCredentials(env: NodeJS.ProcessEnv): StoredCredentials | null {
  const configDir = env.FASRUN_CONFIG ?? join(homedir(), '.config', 'fasrun');
  const credsPath = join(configDir, 'credentials.json');
  if (!existsSync(credsPath)) return null;
  try {
    return JSON.parse(readFileSync(credsPath, 'utf8')) as StoredCredentials;
  } catch {
    return null;
  }
}

export function resolveControlPlaneConnection(
  options: ControlPlaneClientOptions,
  env: NodeJS.ProcessEnv = process.env,
): { readonly endpoint: string; readonly headers: Record<string, string> } {
  const stored = readStoredCredentials(env);
  const rawEndpoint = (options.endpoint ?? env.FASRUN_ENDPOINT ?? stored?.endpoint ?? '').trim();
  if (!rawEndpoint) {
    throw new CliError(
      CliErrorCodes.CONFIG_INVALID,
      'Missing control plane endpoint: set --endpoint, FASRUN_ENDPOINT, or run `fasrun login` first',
    );
  }
  const endpoint = rawEndpoint.replace(/\/+$/, '');
  const token = (
    options.token ??
    env.FASRUN_API_KEY ??
    env.FASRUN_TOKEN ??
    stored?.access_token ??
    stored?.accessToken ??
    ''
  ).trim();

  const headers: Record<string, string> = { accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (options.orgId) headers['x-fasrun-org-id'] = options.orgId;
  if (options.teamId) headers['x-fasrun-team-id'] = options.teamId;
  return { endpoint, headers };
}

async function mapHttpFailure(res: Response, actionLabel: string): Promise<never> {
  const raw = await res.text().catch(() => '');
  let detail = raw;
  try {
    const parsed = JSON.parse(raw) as { detail?: string; message?: string; title?: string; code?: string };
    detail = parsed.detail ?? parsed.message ?? parsed.title ?? raw;
  } catch {
    // Keep raw text when response is not JSON.
  }

  if (res.status === 400 || res.status === 422) {
    throw new CliError(CliErrorCodes.USAGE, `${actionLabel} failed (HTTP ${String(res.status)}): ${detail}`);
  }
  if (res.status === 401 || res.status === 403) {
    throw new CliError(
      CliErrorCodes.AUTH_DENIED,
      `Authentication or permission denied for ${actionLabel} (HTTP ${String(res.status)}): ${detail}`,
    );
  }
  if (res.status === 404) {
    throw new CliError(CliErrorCodes.NOT_FOUND, `${actionLabel} target not found (HTTP 404): ${detail}`);
  }
  if (res.status === 409 || res.status === 412) {
    throw new CliError(CliErrorCodes.CONFLICT, `${actionLabel} conflict (HTTP ${String(res.status)}): ${detail}`);
  }
  throw new CliError(
    CliErrorCodes.UPSTREAM_UNAVAILABLE,
    `${actionLabel} upstream error (HTTP ${String(res.status)}): ${detail}`,
  );
}

function buildTaskHandleFromWork(
  work: {
    readonly id: string;
    readonly status: string;
    readonly createdAt?: string;
    readonly updatedAt?: string;
  },
  endpoint: string,
): McpTaskHandle {
  const status = mapWorkStatusToMcpTaskStatus(work.status);
  const now = new Date().toISOString();
  return {
    taskId: work.id,
    status,
    workStatus: work.status,
    pollIntervalMs: status === 'working' ? 2000 : 5000,
    ...(status === 'input_required'
      ? { workbenchUrl: `${endpoint.replace(/\/$/, '')}/workbench/works/${encodeURIComponent(work.id)}` }
      : {}),
    createdAt: work.createdAt ?? now,
    updatedAt: work.updatedAt ?? now,
  };
}

/**
 * Starts a work via `POST /api/orchestration/v1/works` and returns the canonical MCP `orchestration.start_work` shape.
 */
export async function runWorkStartCommand(
  options: WorkStartOptions,
  env: NodeJS.ProcessEnv = process.env,
  fetchFn: typeof fetch = fetch,
): Promise<McpWorkStartResult> {
  const projectId = options.projectId.trim();
  const title = options.title.trim();
  if (!projectId) {
    throw new CliError(CliErrorCodes.USAGE, '--project is required and cannot be empty');
  }
  if (!title) {
    throw new CliError(CliErrorCodes.USAGE, '--title is required and cannot be empty');
  }

  const { endpoint, headers } = resolveControlPlaneConnection(options, env);
  const url = `${endpoint}/api/orchestration/v1/works`;
  const payload = {
    teamId: options.teamId?.trim() || options.orgId?.trim() || 'default',
    projectId,
    repo: options.repo?.trim() || `org/${projectId}`,
    workType: options.workType ?? 'feature',
    title,
    goal: options.goal?.trim() || title,
    callMode: options.callMode ?? 'personal_subscription',
    ...(options.processTemplateId ? { processTemplateId: options.processTemplateId } : {}),
  };

  let res: Response;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    throw new CliError(
      CliErrorCodes.UPSTREAM_UNAVAILABLE,
      `Failed to reach ${url}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!res.ok) {
    await mapHttpFailure(res, 'work start');
  }

  const body = (await res.json()) as {
    task?: McpTaskHandle;
    actorDisplay?: string;
    work?: {
      id: string;
      projectId: string;
      teamId?: string | null;
      repo?: string | null;
      title: string;
      workType?: string;
      status: string;
      phase: string;
      createdBy?: string;
      createdAt?: string;
      updatedAt?: string;
    };
  };

  const work = body.work;
  if (!work) {
    throw new CliError(CliErrorCodes.UPSTREAM_UNAVAILABLE, 'Control plane returned malformed work start response');
  }

  return {
    task: body.task ?? buildTaskHandleFromWork(work, endpoint),
    work: {
      id: work.id,
      projectId: work.projectId,
      ...(work.teamId !== undefined ? { teamId: work.teamId } : {}),
      ...(work.repo !== undefined ? { repo: work.repo } : {}),
      title: work.title,
      ...(work.workType !== undefined ? { workType: work.workType } : {}),
      status: work.status,
      phase: work.phase,
    },
    actorDisplay: body.actorDisplay ?? work.createdBy ?? 'cli',
  };
}

/**
 * Fetches work & long-running task handle status via `GET /api/orchestration/v1/works/:id` matching MCP `orchestration.get_work`.
 */
export async function runWorkStatusCommand(
  options: WorkStatusOptions,
  env: NodeJS.ProcessEnv = process.env,
  fetchFn: typeof fetch = fetch,
): Promise<McpWorkStatusResult> {
  const workId = options.workId.trim();
  if (!workId) {
    throw new CliError(CliErrorCodes.USAGE, 'workId argument is required');
  }

  const { endpoint, headers } = resolveControlPlaneConnection(options, env);
  const url = `${endpoint}/api/orchestration/v1/works/${encodeURIComponent(workId)}`;

  let res: Response;
  try {
    res = await fetchFn(url, { method: 'GET', headers });
  } catch (error) {
    throw new CliError(
      CliErrorCodes.UPSTREAM_UNAVAILABLE,
      `Failed to reach ${url}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!res.ok) {
    await mapHttpFailure(res, `work status ${workId}`);
  }

  const body = (await res.json()) as {
    id: string;
    projectId: string;
    teamId?: string | null;
    repo?: string | null;
    title: string;
    workType?: string;
    status: string;
    phase: string;
    task?: McpTaskHandle;
    ticketTitle?: UntrustedTaggedValue;
    ticketBody?: UntrustedTaggedValue;
    externalFields?: UntrustedTaggedValue;
    createdAt?: string;
    updatedAt?: string;
  };

  return {
    id: body.id,
    projectId: body.projectId,
    ...(body.teamId !== undefined ? { teamId: body.teamId } : {}),
    ...(body.repo !== undefined ? { repo: body.repo } : {}),
    title: body.title,
    ...(body.workType !== undefined ? { workType: body.workType } : {}),
    status: body.status,
    phase: body.phase,
    task: body.task ?? buildTaskHandleFromWork(body, endpoint),
    ...(body.ticketTitle !== undefined ? { ticketTitle: body.ticketTitle } : {}),
    ...(body.ticketBody !== undefined ? { ticketBody: body.ticketBody } : {}),
    ...(body.externalFields !== undefined ? { externalFields: body.externalFields } : {}),
  };
}

/**
 * Answers/resolves a pending todo via `POST /api/entry/v1/todos/:id/resolve` matching MCP `entry.answer_todo`.
 */
export async function runTodoAnswerCommand(
  options: TodoAnswerOptions,
  env: NodeJS.ProcessEnv = process.env,
  fetchFn: typeof fetch = fetch,
): Promise<McpTodoAnswerResult> {
  const todoId = options.todoId.trim();
  if (!todoId) {
    throw new CliError(CliErrorCodes.USAGE, 'todoId argument is required');
  }
  const hasPayload =
    Boolean(options.optionId?.trim()) ||
    Boolean(options.answer?.trim()) ||
    Boolean(options.adoptRecommended) ||
    Boolean(options.decision);
  if (!hasPayload) {
    throw new CliError(
      CliErrorCodes.USAGE,
      'Provide at least one of --option, --answer, --decision, or --adopt-recommended',
    );
  }

  const { endpoint, headers } = resolveControlPlaneConnection(options, env);
  const url = `${endpoint}/api/entry/v1/todos/${encodeURIComponent(todoId)}/resolve`;
  const decision = options.decision ?? (options.adoptRecommended ? 'adopt_recommendation' : 'answer');

  const bodyPayload: Record<string, unknown> = {
    channel: 'cli',
    decision,
    ...(options.optionId?.trim() ? { selectedOptionId: options.optionId.trim() } : {}),
    ...(options.answer !== undefined ? { answerText: options.answer } : {}),
    ...(options.adoptRecommended ? { adoptedRecommendation: true } : {}),
  };

  let res: Response;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    });
  } catch (error) {
    throw new CliError(
      CliErrorCodes.UPSTREAM_UNAVAILABLE,
      `Failed to reach ${url}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!res.ok) {
    await mapHttpFailure(res, `todo answer ${todoId}`);
  }

  const data = (await res.json()) as Partial<McpTodoAnswerResult> & {
    todo?: {
      id: string;
      workId: string;
      gateId: string;
      title: string;
      status: string;
      resolvedBy?: string | null;
      resolvedByName?: string | null;
      resolvedChannel?: string | null;
    };
    resolvedTodos?: Array<{
      id: string;
      workId: string;
      gateId: string;
      title: string;
      status: string;
      resolvedBy?: string | null;
      resolvedByName?: string | null;
      resolvedChannel?: string | null;
    }>;
  };

  const primary = data.todo ?? data.resolvedTodos?.find((t) => t.id === todoId) ?? data.resolvedTodos?.[0];
  return {
    todoId: data.todoId ?? primary?.id ?? todoId,
    workId: data.workId ?? primary?.workId ?? '',
    gateId: data.gateId ?? primary?.gateId ?? '',
    title: data.title ?? primary?.title ?? todoId,
    status: data.status ?? primary?.status ?? 'completed',
    resolvedBy: data.resolvedBy ?? primary?.resolvedByName ?? primary?.resolvedBy ?? null,
    resolvedChannel: data.resolvedChannel ?? primary?.resolvedChannel ?? 'cli',
    actorDisplay: data.actorDisplay ?? data.resolvedBy ?? primary?.resolvedByName ?? 'cli',
    syncResults: data.syncResults ?? [],
  };
}
