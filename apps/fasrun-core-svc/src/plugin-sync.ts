import { CONNECT_INTERNAL_TOKEN_HEADER, externalSource } from '@fasrun/plugin-connect-backend';
import type { WorkRecord } from '@fasrun/plugin-orchestration-common';
import type { EffectivePlugin } from './plugin-gate.js';
import { sourceText } from './work-sources.js';
export const linearKey = 'fasrun.builtin.linear-ticket';
export const bitableKey = 'fasrun.builtin.feishu-bitable';
export type LinearIssue = {
  id: string;
  identifier: string;
  title: string;
  description: string;
  priority: number;
  labels: string[];
  url: string;
  updatedAt: string;
  state: { name: string; type: string };
};
type Reply<T> = {
  ok: boolean;
  summary: string;
  status: 'pass' | 'fail';
  latencyMs: number;
  items?: T[];
  action?: string;
  timeField?: string;
  forced?: boolean;
  reason?: 'external_modified_since_sync';
  conflict?: boolean;
  skipped?: boolean;
  externalUpdatedAt?: string;
  recordId?: string;
  code?: string;
  transient?: boolean;
};
export function createPluginClient(gateway: string | undefined, token: string | undefined) {
  return async function call<T = never>(
    orgId: string,
    key: string,
    plugin: EffectivePlugin,
    operation: 'test' | 'sync' | 'writeback' | 'sync-record' | 'pull',
    payload?: Record<string, unknown>,
  ): Promise<Reply<T>> {
    const started = Date.now();
    const source = externalSource(key === linearKey ? 'linear' : 'feishu');
    const fail = (summary: string, code?: string, error?: unknown): Reply<T> => ({
      ok: false,
      status: 'fail',
      summary,
      latencyMs: Date.now() - started,
      ...(code ? { code } : {}),
      ...(source.isTransient(error) ? { transient: true } : {}),
    });
    if (!gateway || !token) return fail('接入网关不可用');
    const linear = key === linearKey;
    const { workspaceKey, teamKey, apiKeyRef, appToken, tableId, credentialRef } = plugin.values;
    if (
      !plugin.domains.includes(linear ? 'api.linear.app' : 'open.feishu.cn') ||
      (linear ? !workspaceKey || !apiKeyRef : !appToken || !tableId || !credentialRef)
    )
      return fail('请先补全插件配置', 'governance.invalid_plugin_config');
    const config = linear
      ? { apiKeyRef, ...(operation === 'writeback' ? {} : { workspaceKey, ...(teamKey ? { teamKey } : {}) }) }
      : { appToken, tableId, credentialRef };
    try {
      const res = await fetch(
        new URL('/internal/connect/v1/plugins/' + (linear ? 'linear' : 'feishu-bitable') + '/' + operation, gateway),
        {
          method: 'POST',
          redirect: 'error',
          headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: token, 'content-type': 'application/json' },
          signal: AbortSignal.timeout(32000),
          body: JSON.stringify({ orgId, ...config, ...payload }),
        },
      );
      if (!res.ok && res.status !== 422) return fail('网关请求失败', undefined, res);
      const body = (await res.json()) as Reply<T>;
      if (res.status === 422) return fail(body.summary, 'connect.plugin_configuration_invalid');
      if (!res.ok || typeof body.ok !== 'boolean') return fail('网关请求失败');
      return body;
    } catch (error) {
      return fail('接入网关连接失败或超时', undefined, error);
    }
  };
}
export function workRecord(work: WorkRecord, teamName: string, assigneeName?: string, prUrl?: string) {
  return {
    workId: work.id,
    workKey: work.workKey,
    title: sourceText(work.title, 480),
    teamName: sourceText(teamName, 180),
    status: work.status,
    ...(assigneeName ? { assigneeName: sourceText(assigneeName, 120) } : {}),
    ...(prUrl ? { prUrl } : {}),
    updatedAt: work.updatedAt,
  };
}
