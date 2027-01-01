import { isIP } from 'node:net';
import { z } from 'zod';
import { redactSecretString } from '@fasrun/contracts-core';
import type { ConnectProviderAdapter, ProviderReconcileItem } from '@fasrun/plugin-connect-node';
import { gitEndpoint, gitAdapter } from './git-remote.js';
import { pluginTransport } from './plugin-transport.js';

const states = z.enum(['close', 'reopen']);
const rows = z.array(z.record(z.string(), z.unknown()));
export function gitlabClient(
  repo: string,
  token: string,
  allowedHosts = '',
  mock?: typeof fetch,
  signal = AbortSignal.timeout(8000),
) {
  const base = new URL(gitEndpoint('gitlab', repo, allowedHosts));
  if (
    !token ||
    isIP(base.hostname) ||
    /\.(?:local|localhost|internal)$/.test(base.hostname) ||
    base.host !== repo.split('/')[0]
  )
    throw Error('Invalid GitLab host');
  const transport = pluginTransport(base.host, mock);
  const project = base.origin + '/api/v4/projects/' + encodeURIComponent(repo.slice(base.host.length + 1));
  async function call(path: string, method = 'GET', body?: object) {
    const res = await transport(project + path, {
      signal,
      method,
      headers: { 'private-token': token, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const value: unknown = await res.json();
    if (JSON.stringify(value).includes(token)) throw Error('Unsafe GitLab response');
    return value;
  }
  async function pages(path: string, stop?: (row: Record<string, unknown>) => boolean) {
    const all = [];
    for (let page = 1; page <= 100; page++) {
      const items = rows.parse(await call(path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + page));
      all.push(...items);
      if (items.length < 100 || (stop && items.some(stop))) return all;
    }
    throw Error('GitLab pagination limit');
  }
  return {
    async verify() {
      return z.object({ id: z.number(), path_with_namespace: z.string() }).parse(await call(''));
    },
    async labels() {
      return (await pages('/labels')).map((v) => v['name']);
    },
    pullDelta(kind: 'issues' | 'merge_requests', since: Date) {
      return pages(
        '/' + kind + '?order_by=updated_at&sort=asc&updated_after=' + encodeURIComponent(since.toISOString()),
      );
    },
    async writeBack(
      kind: 'issues' | 'merge_requests',
      iid: number,
      key: string,
      comment?: string,
      state?: z.infer<typeof states>,
    ) {
      const path = '/' + kind + '/' + z.number().int().positive().parse(iid);
      const marker =
        '<!-- fasrun-wb:' +
        z
          .string()
          .regex(/^[\w:.-]{1,180}$/)
          .parse(key) +
        ' -->';
      let recovered = false;
      if (comment) {
        const matches = (n: Record<string, unknown>) => String(n['body']).includes(marker);
        recovered = (await pages(path + '/notes', matches)).some(matches);
        if (!recovered) await call(path + '/notes', 'POST', { body: comment + '\n\n' + marker });
      }
      if (state) await call(path, 'PUT', { state_event: states.parse(state) });
      return recovered;
    },
  };
}

export function gitlabToken(config: Readonly<Record<string, unknown>>, credential?: string) {
  if (!credential) throw Error('GitLab credential required');
  if (config.credentialType !== 'https') return credential;
  const decoded = Buffer.from(credential, 'base64').toString();
  if (!decoded.includes(':')) throw Error('Invalid GitLab credential');
  return decoded.slice(decoded.indexOf(':') + 1);
}
export function gitlabAdapter(allowedHosts: string): ConnectProviderAdapter {
  return {
    ...gitAdapter('gitlab'),
    async fetchReconciliationItems({ repo, sinceIso, config, credential, fetchFn }) {
      const client = gitlabClient(repo, gitlabToken(config, credential), allowedHosts, fetchFn);
      const results: ProviderReconcileItem[] = [];
      for (const kind of ['issues', 'merge_requests'] as const) {
        for (const row of await client.pullDelta(kind, new Date(sinceIso))) {
          const item = z
            .object({
              iid: z.number().int().positive(),
              title: z.string(),
              description: z.string().nullish(),
              author: z.object({ id: z.number() }).nullish(),
              updated_at: z.iso.datetime({ offset: true }),
              state: z.string(),
              labels: z.array(z.string()).default([]),
            })
            .parse(row);
          const issue = kind === 'issues',
            eventType = issue ? 'issue' : 'merge_request',
            externalId = eventType + ':' + item.iid;
          results.push({
            deliveryId: ['gitlab', repo, externalId, item.updated_at].join(':'),
            updatedAt: item.updated_at,
            eventType,
            action: 'update',
            payloadSummary: { repo, iid: item.iid, updatedAt: item.updated_at },
            workItem: {
              repo,
              externalId,
              externalNumber: item.iid,
              kind: issue ? 'issue' : 'pull_request',
              title: redactSecretString(item.title).slice(0, 480),
              bodyText: redactSecretString(item.description ?? '').slice(0, 16000),
              authorExternalId: String(item.author?.id ?? 'gitlab'),
              state: item.state === 'merged' ? 'merged' : item.state === 'closed' ? 'closed' : 'open',
              assignees: [],
              labels: item.labels.slice(0, 50).map((l) => redactSecretString(l).slice(0, 100)),
            },
          });
        }
      }
      return results;
    },
    async executeWriteback({ config, credential, payload, idempotencyKey, fetchFn }) {
      const client = gitlabClient(payload.repo, gitlabToken(config, credential), allowedHosts, fetchFn);
      if (payload.actionKind !== 'issue_comment' && payload.actionKind !== 'issue_transition')
        throw Error('Unsupported GitLab operation');
      const iid =
        payload.actionKind === 'issue_comment'
          ? payload.issueNumber
          : Number(/^(?:#|issue:)?([1-9]\d*)$/.exec(payload.issueKey)?.[1]);
      const state =
        payload.actionKind === 'issue_transition'
          ? states.parse(
              ({ closed: 'close', open: 'reopen', opened: 'reopen' } as Record<string, string>)[payload.targetStatus] ??
                payload.targetStatus,
            )
          : undefined;
      const recoveredViaFallbackQuery = await client.writeBack(
        'issues',
        iid,
        idempotencyKey,
        payload.actionKind === 'issue_comment' ? payload.body : undefined,
        state,
      );
      return {
        externalObjectId: 'issue:' + iid,
        externalNumber: iid,
        recoveredViaFallbackQuery,
        responseSummary: { status: 'ok' },
      };
    },
  };
}
