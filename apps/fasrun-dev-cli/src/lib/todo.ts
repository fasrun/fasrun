// CLI client for `fasrun todo` listing and resolving todos via /api/entry/v1/todos (SF-7 T010, D-4, D-9, TC-PLATFORM-067).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CliError, CliErrorCodes } from '../errors.js';

export interface TodoCliItem {
  readonly id: string;
  readonly workId?: string;
  readonly kind: string;
  readonly title: string;
  readonly status: string;
  readonly escalationLevel?: number;
  readonly deadlineAt?: string | null;
  readonly resolvedByName?: string | null;
  readonly resolvedChannel?: string | null;
}

export interface TodoCommandOptions {
  readonly endpoint?: string;
  readonly token?: string;
  readonly orgId?: string;
  readonly teamId?: string;
  readonly status?: 'pending' | 'completed' | 'invalidated';
  readonly resolveId?: string;
  readonly optionId?: string;
  readonly answer?: string;
  readonly adoptRecommended?: boolean;
}

export interface TodoListResult {
  readonly mode: 'list';
  readonly endpoint: string;
  readonly statusFilter: string;
  readonly total: number;
  readonly items: readonly TodoCliItem[];
}

export interface TodoResolveResult {
  readonly mode: 'resolve';
  readonly endpoint: string;
  readonly todo: TodoCliItem;
}

export type TodoCommandResult = TodoListResult | TodoResolveResult;

interface StoredCredentials {
  readonly endpoint?: string;
  readonly accessToken?: string;
  readonly access_token?: string;
}

function readStoredCredentials(env: NodeJS.ProcessEnv): StoredCredentials | null {
  const configDir = env.FASRUN_CONFIG;
  if (!configDir) return null;
  const credsPath = join(configDir, 'credentials.json');
  if (!existsSync(credsPath)) return null;
  try {
    return JSON.parse(readFileSync(credsPath, 'utf8')) as StoredCredentials;
  } catch {
    return null;
  }
}

export function formatTodoTable(items: readonly TodoCliItem[]): string {
  if (items.length === 0) return '当前没有匹配的待我处理事项。\n';
  const header = `${'ID'.padEnd(32)} ${'状态'.padEnd(12)} ${'类型'.padEnd(14)} 标题`;
  const sep = '-'.repeat(84);
  const rows = items.map(
    (item) => `${item.id.padEnd(32)} ${item.status.padEnd(12)} ${item.kind.padEnd(14)} ${item.title}`,
  );
  return `${header}\n${sep}\n${rows.join('\n')}\n`;
}

export async function runTodoCommand(
  options: TodoCommandOptions,
  env: NodeJS.ProcessEnv = process.env,
  fetchFn: typeof fetch = fetch,
): Promise<TodoCommandResult> {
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

  if (options.resolveId) {
    const url = `${endpoint}/api/entry/v1/todos/${encodeURIComponent(options.resolveId)}/resolve`;
    headers['content-type'] = 'application/json';
    const body: Record<string, unknown> = {
      channel: 'cli',
      adoptedRecommendation: Boolean(options.adoptRecommended),
    };
    if (options.optionId) body.selectedOptionId = options.optionId;
    if (options.answer) body.freeTextAnswer = options.answer;

    let res: Response;
    try {
      res = await fetchFn(url, { method: 'POST', headers, body: JSON.stringify(body) });
    } catch (error) {
      throw new CliError(
        CliErrorCodes.UNREACHABLE,
        `Failed to reach ${url}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new CliError(CliErrorCodes.AUTH_DENIED, `Authentication or permission denied (${String(res.status)})`);
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new CliError(
        CliErrorCodes.CHECK_FAILED,
        `Failed to resolve todo ${options.resolveId} (HTTP ${String(res.status)}): ${detail}`,
      );
    }
    const payload = (await res.json()) as { todo?: TodoCliItem } & Partial<TodoCliItem>;
    const todo: TodoCliItem = payload.todo ?? {
      id: payload.id ?? options.resolveId,
      kind: payload.kind ?? 'todo',
      title: payload.title ?? options.resolveId,
      status: payload.status ?? 'completed',
      ...(payload.resolvedByName !== undefined ? { resolvedByName: payload.resolvedByName } : {}),
      ...(payload.resolvedChannel !== undefined ? { resolvedChannel: payload.resolvedChannel } : {}),
    };
    return { mode: 'resolve', endpoint, todo };
  }

  const statusFilter = options.status ?? 'pending';
  const qs = new URLSearchParams({ status: statusFilter });
  if (options.orgId) qs.set('orgId', options.orgId);
  if (options.teamId) qs.set('teamId', options.teamId);
  const url = `${endpoint}/api/entry/v1/todos?${qs.toString()}`;

  let res: Response;
  try {
    res = await fetchFn(url, { method: 'GET', headers });
  } catch (error) {
    throw new CliError(
      CliErrorCodes.UNREACHABLE,
      `Failed to reach ${url}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (res.status === 401 || res.status === 403) {
    throw new CliError(CliErrorCodes.AUTH_DENIED, `Authentication or permission denied (${String(res.status)})`);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new CliError(CliErrorCodes.CHECK_FAILED, `Failed to list todos (HTTP ${String(res.status)}): ${detail}`);
  }
  const data = (await res.json()) as { items?: readonly TodoCliItem[]; todos?: readonly TodoCliItem[]; total?: number };
  const items = data.items ?? data.todos ?? [];
  return {
    mode: 'list',
    endpoint,
    statusFilter,
    total: data.total ?? items.length,
    items,
  };
}
