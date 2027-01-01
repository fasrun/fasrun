import type { ConnectWritebackRepository } from '../infrastructure/connect-writeback-repository.js';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ConnectStoreClient } from './connect-gateway-service.js';
import type { createPluginSecretResolver, pluginTransport } from './plugin-gateway.js';

const linearHost = 'api.linear.app',
  feishuHost = 'open.feishu.cn';
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const pathId = z.string().regex(/^[a-zA-Z0-9_-]{4,128}$/);
const ref = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.:/-]{0,127}$/);
const apiKeyRef = ref.refine((s) => !s.toLowerCase().startsWith('feishu:'));
const incremental = { since: z.string().datetime().optional() };
const conflict = {
  expectedExternalUpdatedAt: z.string().datetime({ offset: true }).optional(),
  conflictPolicy: z.enum(['manual_review', 'external_wins', 'fasrun_wins']).optional(),
};
function isNewer(expected: string | undefined, external: unknown) {
  if (!expected) return false;
  const stamp = typeof external === 'number' ? external : typeof external === 'string' ? Date.parse(external) : NaN;
  return stamp > Date.parse(expected);
}
export function writeConflict(
  options: { expectedExternalUpdatedAt?: string | undefined; conflictPolicy?: string | undefined },
  external: unknown,
) {
  const expected = options.expectedExternalUpdatedAt;
  if (!expected) return;
  const stamp = typeof external === 'number' ? external : typeof external === 'string' ? Date.parse(external) : NaN;
  if (stamp <= Date.parse(expected)) return;
  const reason = 'external_modified_since_sync';
  if (options.conflictPolicy === 'fasrun_wins') return;
  if (options.conflictPolicy === 'external_wins')
    return { ok: true, skipped: true, reason, summary: '已保留外部较新版本' };
  return { ok: false, conflict: true, reason, summary: '外部对象可能已更新，请人工复核' };
}
const linear = z.object({ ...incremental, orgId: id, apiKeyRef, workspaceKey: id, teamKey: id.optional() });
const limit = z.number().int().min(1).max(50).default(20);
const bitable = z.object({ orgId: id, credentialRef: ref, appToken: pathId, tableId: pathId });
const record = z.object({
  workId: id,
  workKey: id,
  title: z.string().max(500),
  teamName: z.string().max(200),
  status: id,
  assigneeName: z.string().optional(),
  prUrl: z.string().url().optional(),
  updatedAt: z.string(),
});
const write = z.object({
  ...conflict,
  orgId: id,
  apiKeyRef,
  issueId: id,
  issueIdentifier: id.optional(),
  commentBody: z.string().max(4000).optional(),
  closeIssue: z.boolean().optional(),
  idempotencyKey: z.string().regex(/^[\w:.-]{1,180}$/),
});
const asObject = (value: unknown) => z.record(z.string(), z.unknown()).parse(value);
const nodes = (value: unknown) => z.array(z.record(z.string(), z.unknown())).parse(asObject(value)['nodes']);
const clean = (value: unknown, token: string, length = 200) =>
  typeof value === 'string'
    ? value
        .replaceAll(token, '[已脱敏]')
        .replace(/(?:Bearer\s+|lin_api_|ghp_|sk-)[A-Za-z0-9_.-]+/gi, '[已脱敏]')
        .replace(/[<>\p{Cc}\u202a-\u202e]/gu, ' ')
        .trim()
        .slice(0, length)
    : '';
type Call = (query: string, variables?: Record<string, unknown>) => Promise<Record<string, unknown>>;
export type SyncGatewayOptions = {
  linearFetch?: typeof fetch;
  feishuBitableFetch?: typeof fetch;
  linearWebhook?: { lookup: (orgId: string) => Promise<string[]>; submit: ConnectStoreClient['submitInbox'] };
};
type Resolve = ReturnType<typeof createPluginSecretResolver>;

async function linearRead(input: z.infer<typeof linear>, call: Call, token: string, count?: number) {
  const data = await call(
    'query { viewer { id name } organization { urlKey name } teams(first: 50) { nodes { id key name } } }',
  );
  if (clean(asObject(data['organization'])['urlKey'], token).toLowerCase() !== input.workspaceKey.toLowerCase())
    return { ok: false, summary: 'Linear 工作区不匹配' };
  const team = input.teamKey
    ? nodes(data['teams']).find((t) => String(t['key']).toUpperCase() === input.teamKey?.toUpperCase())
    : undefined;
  if (input.teamKey && !team) return { ok: false, summary: 'Linear 团队不存在' };
  if (!count)
    return {
      ok: true,
      summary: 'Linear 工作区匹配',
      ...(team ? { matchedTeam: { key: clean(team['key'], token), name: clean(team['name'], token) } } : {}),
    };
  const issues: Record<string, unknown>[] = [];
  let after: string | undefined;
  let pageCount = 0;
  do {
    const result = await call(
      `query ActiveIssues($limit: Int!, $after:String${input.since ? ', $since: DateTimeOrDuration!' : ''}${team ? ', $teamKey: String!' : ''}) {
 issues(first:$limit,after:$after,orderBy:updatedAt,includeArchived:false,filter:{${input.since ? 'updatedAt:{gte:$since},' : ''}state:{type:{nin:["canceled","completed"]}}${team ? ',team:{key:{eq:$teamKey}}' : ''}}){
 pageInfo {hasNextPage endCursor} nodes { id identifier title description url priority state { name type } labels { nodes { name } } updatedAt } } }`,
      { limit: count, after, since: input.since, ...(team ? { teamKey: team['key'] } : {}) },
    );
    const page = asObject(result['issues']);
    issues.push(...nodes(page).slice(0, count));
    const info = page['pageInfo'] ? asObject(page['pageInfo']) : undefined;
    after = info?.['hasNextPage'] ? z.string().min(1).parse(info['endCursor']) : undefined;
    if (after && (++pageCount >= 100 || issues.length >= 2000)) throw Error('Incomplete sync');
  } while (after);
  const items = issues.flatMap((i) => {
    const key = clean(i['identifier'], token, 120),
      title = clean(i['title'], token, 480);
    const state = asObject(i['state']);
    if (
      !title ||
      !/^([\w-]+)-[1-9]\d{0,8}$/.test(key) ||
      i['archivedAt'] ||
      ['canceled', 'cancelled', 'completed'].includes(String(state['type'])) ||
      (team && key.slice(0, key.lastIndexOf('-')).toUpperCase() !== String(team['key']).toUpperCase())
    )
      return [];
    const url = clean(i['url'], token, 512);
    return [
      {
        id: id.parse(i['id']),
        identifier: key,
        title,
        description: clean(i['description'], token, 4000),
        url: /^https:\/\/linear\.app\//.test(url) ? url : '',
        priority: Number(i['priority']) || 0,
        state: { name: clean(state['name'], token), type: clean(state['type'], token) },
        labels: i['labels']
          ? nodes(i['labels'])
              .slice(0, 50)
              .map((l) => clean(l['name'], token, 80))
          : [],
        updatedAt: clean(i['updatedAt'], token, 60),
      },
    ];
  });
  return { ok: true, items, summary: '已读取 ' + items.length + ' 条 Linear 工单' };
}
async function linearWrite(input: z.infer<typeof write>, call: Call) {
  const { issueId, commentBody, closeIssue, idempotencyKey } = input;
  const data = await call(
    'query IssueForWriteback($id:String!){issue(id:$id){identifier updatedAt state {type} comments(last:50){nodes{body}} team {states {nodes{id type}}}}}',
    { id: issueId },
  );
  const issue = asObject(data['issue']);
  if (input.issueIdentifier && issue['identifier'] !== input.issueIdentifier) throw Error('Issue mismatch');
  const blocked = writeConflict(input, issue['updatedAt']);
  if (blocked) return blocked;
  let commented = false,
    closed = false,
    updated = false;
  let externalUpdatedAt: string | undefined;
  const readVersion = (row: unknown) =>
    z.object({ updatedAt: z.iso.datetime({ offset: true }) }).safeParse(row).data?.updatedAt;
  const forced = input.conflictPolicy === 'fasrun_wins' && isNewer(input.expectedExternalUpdatedAt, issue['updatedAt']);
  const marker = '<!-- fasrun-wb:' + idempotencyKey + ' -->';
  if (commentBody?.trim() && !nodes(issue['comments']).some((c) => String(c['body']).includes(marker))) {
    const created = await call(
      'mutation AddComment($input: CommentCreateInput!){commentCreate(input:$input){success comment{issue{updatedAt}}}}',
      { input: { issueId, body: commentBody + '\n\n' + marker } },
    );
    if (asObject(created['commentCreate'])['success'] !== true) throw Error('Comment rejected');
    const createdComment = asObject(created['commentCreate']);
    const comment = z.record(z.string(), z.unknown()).safeParse(createdComment['comment']).data;
    externalUpdatedAt = readVersion(comment?.['issue'] ?? createdComment['issue']);
    commented = true;
  }
  if (closeIssue) {
    if (asObject(issue['state'])['type'] !== 'completed') {
      const completed = nodes(asObject(issue['team'])['states']).find((s) => s['type'] === 'completed');
      const update = await call(
        'mutation Complete($id:String!, $input:IssueUpdateInput!){issueUpdate(id:$id,input:$input){success issue{updatedAt}}}',
        { id: issueId, input: { stateId: id.parse(completed?.['id']) } },
      );
      if (asObject(update['issueUpdate'])['success'] !== true) throw Error('Update rejected');
      externalUpdatedAt = readVersion(asObject(update['issueUpdate'])['issue']);
      updated = true;
    }
    closed = true;
  }
  if ((updated || commented) && !externalUpdatedAt) {
    const fresh = await call('query IssueVersion($id:String!){issue(id:$id){updatedAt}}', { id: issueId });
    externalUpdatedAt = readVersion(fresh['issue']);
  }
  return {
    ok: true,
    commented,
    closed,
    forced: forced && (commented || updated),
    ...(externalUpdatedAt ? { externalUpdatedAt } : {}),
    summary: 'Linear 工单已同步',
  };
}

export function registerPluginSync(
  server: FastifyInstance,
  options: SyncGatewayOptions,
  verify: (req: FastifyRequest) => void,
  resolve: Resolve,
  transport: typeof pluginTransport,
) {
  const pending = new Map<string, Promise<unknown>>();
  async function serial<T>(key: string, run: () => Promise<T>) {
    const task = (pending.get(key) ?? Promise.resolve()).catch(() => undefined).then(run);
    pending.set(key, task);
    try {
      return await task;
    } finally {
      if (pending.get(key) === task) pending.delete(key);
    }
  }
  const base = '/internal/connect/v1/plugins/';
  const config = {
    fasrunAuth: {
      permission: 'public',
      summary: 'Internal plugin sync',
      risk: { readOnly: false, destructive: false, idempotent: true },
    },
  } as const;
  function route<S extends z.ZodType>(
    path: string,
    schema: S,
    run: (input: z.output<S>, token: string, fetcher: typeof fetch) => Promise<{ ok: boolean; summary: string }>,
  ) {
    const isLinear = path.startsWith('linear/'),
      host = isLinear ? linearHost : feishuHost;
    const fetcher = transport(host, isLinear ? options.linearFetch : options.feishuBitableFetch);
    server.post(base + path, { config }, async (req, reply) => {
      verify(req);
      const body = schema.safeParse(req.body);
      const fail = (summary: string) => ({ ok: false, status: 'fail', summary, latencyMs: Date.now() - start });
      const start = Date.now();
      if (!body.success) return reply.code(422).send(fail('插件参数格式无效'));
      const input = body.data as { orgId: string; apiKeyRef?: string; credentialRef: string };
      try {
        const cred = await resolve(
          input.orgId,
          input.apiKeyRef ?? input.credentialRef,
          path === 'feishu-bitable/pull' || path === 'feishu-bitable/test',
        );
        if (!cred?.token || (cred.allowedDomains.length && !cred.allowedDomains.includes(host)))
          return reply.code(422).send(fail('网关凭据不存在或未授权此域名'));
        const result = await run(body.data, cred.token, fetcher);
        if (JSON.stringify(result).includes(cred.token)) throw Error('Credential in response');
        return { ...result, status: result.ok ? 'pass' : 'fail', latencyMs: Date.now() - start };
      } catch {
        return fail(
          isLinear
            ? 'Linear 接口调用失败，请检查凭据、工作区和权限'
            : '飞书多维表格请求失败，请检查应用权限、表格与列名',
        );
      }
    });
  }
  const graphql =
    (fetcher: typeof fetch, token: string): Call =>
    async (query, variables) => {
      const res = await fetcher('https://api.linear.app/graphql', {
        method: 'POST',
        headers: { Authorization: token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
      });
      const body = asObject(await res.json());
      if (body['errors'] && z.array(z.unknown()).parse(body['errors']).length) throw Error('Linear rejected');
      return asObject(body['data']);
    };
  route('linear/test', linear, (i, t, f) => linearRead(i, graphql(f, t), t));
  route('linear/sync', linear.extend({ limit }), (i, t, f) => linearRead(i, graphql(f, t), t, i.limit));
  route('linear/writeback', write, (i, t, f) =>
    serial(JSON.stringify([i.orgId, i.issueId]), () => linearWrite(i, graphql(f, t))),
  );
  function table(i: z.infer<typeof bitable>, token: string, fetcher: typeof fetch) {
    return async (path: string, body?: unknown, method = body ? 'POST' : 'GET') => {
      const response = await fetcher(
        'https://open.feishu.cn/open-apis/bitable/v1/apps/' + i.appToken + '/tables/' + i.tableId + '/' + path,
        {
          method,
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
      );
      const json = asObject(await response.json());
      if (json['code'] !== 0) throw Error('Feishu rejected');
      return asObject(json['data']);
    };
  }
  route('feishu-bitable/test', bitable, async (i, t, f) => {
    const data = await table(i, t, f)('fields?page_size=20');
    const fields = z.array(z.object({ field_name: z.string(), type: z.number().optional() })).parse(data['items']);
    const timeField = fields.find((field) => field.type === 1002)?.field_name;
    return {
      ok: true,
      summary: '已读取 ' + fields.length + ' 个字段',
      ...(timeField && timeField === clean(timeField, t, 100) ? { timeField } : {}),
      fieldNames: fields.slice(0, 5).map((v) => clean(v.field_name, t, 100)),
    };
  });
  route('feishu-bitable/sync-record', bitable.extend({ record, ...conflict }), (i, t, f) =>
    serial(JSON.stringify([i.orgId, i.appToken, i.tableId, i.record.workKey]), async () => {
      const call = table(i, t, f);
      const found = await call('records/search', {
        automatic_fields: true,
        filter: {
          conjunction: 'and',
          conditions: [{ field_name: 'workKey', operator: 'is', value: [i.record.workKey] }],
        },
      });
      const existing = z
        .array(z.object({ record_id: id, last_modified_time: z.coerce.number().optional() }))
        .parse(found['items'])[0];
      const blocked = existing && writeConflict(i, existing.last_modified_time);
      if (blocked) return blocked;
      const data = await call(
        existing ? 'records/' + existing.record_id : 'records',
        { fields: i.record },
        existing ? 'PUT' : 'POST',
      );
      const written = asObject(data['record']);
      const recordId = id.parse(written['record_id']);
      const version = z.coerce.number().int().positive().max(8640000000000000);
      let modified = version.safeParse(written['last_modified_time']).data;
      if (!modified) {
        try {
          const fresh = await call('records/' + recordId + '?automatic_fields=true');
          modified = version.safeParse(asObject(fresh['record'])['last_modified_time']).data;
        } catch {
          /* Some tables do not expose automatic fields. Use the completed write time in core. */
        }
      }
      return {
        ok: true,
        forced:
          !!existing &&
          i.conflictPolicy === 'fasrun_wins' &&
          isNewer(i.expectedExternalUpdatedAt, existing.last_modified_time),
        action: existing ? 'updated' : 'created',
        recordId,
        ...(modified ? { externalUpdatedAt: new Date(modified).toISOString() } : {}),
        summary: '多维表格已同步',
      };
    }),
  );
  route(
    'feishu-bitable/pull',
    bitable.extend({ limit, ...incremental, timeField: z.string().min(1).max(100).optional() }),
    async (i, t, f) => {
      const items: { recordId: string; title: string }[] = [];
      const call = table(i, t, f);
      const since = i.since ? Date.parse(i.since) : 0;
      // Bitable sorts by column name. Only use a discovered last-modified column, never assume a localized name.
      const descending = since > 0 && i.timeField;
      const visited = new Set<string>();
      let pageToken: string | undefined;
      do {
        const data = await call(
          'records/search?page_size=' + i.limit + (pageToken ? '&page_token=' + encodeURIComponent(pageToken) : ''),
          {
            automatic_fields: true,
            ...(descending ? { sort: [{ field_name: descending, desc: true }] } : {}),
            filter: {
              conjunction: 'and',
              conditions: [
                { field_name: 'workKey', operator: 'isEmpty', value: [] },
                { field_name: 'title', operator: 'isNotEmpty', value: [] },
              ],
            },
          },
        );
        const page = z
          .array(
            z.object({
              record_id: id,
              fields: z.record(z.string(), z.unknown()),
              last_modified_time: z.coerce.number().positive().optional(),
            }),
          )
          .parse(data['items']);
        for (const r of page) {
          if (r.last_modified_time !== undefined && r.last_modified_time < since) continue;
          const value = r.fields['title'];
          const title = clean(Array.isArray(value) ? value.map((v) => asObject(v)['text']).join('') : value, t, 450);
          if (title && !r.fields['workKey'] && !r.fields['workId']) items.push({ recordId: r.record_id, title });
        }
        if (descending && page.some((r) => r.last_modified_time !== undefined && r.last_modified_time < since)) break;
        pageToken = data['has_more'] ? z.string().min(1).parse(data['page_token']) : undefined;
        // Bound retained data independently of the number of old rows scanned.
        if (pageToken && (visited.has(pageToken) || visited.size >= 999 || items.length >= 10000))
          throw Error('Incomplete sync');
        if (pageToken) visited.add(pageToken);
      } while (pageToken);
      return { ok: true, items, summary: '已读取 ' + items.length + ' 条新记录' };
    },
  );
  const hook = options.linearWebhook;
  if (hook)
    server.register((app, _opts, done) => {
      app.removeAllContentTypeParsers();
      app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, next) => next(null, body));
      app.post('/webhooks/linear/:orgId', { config, bodyLimit: 524288 }, async (req, reply) => {
        const { orgId } = req.params as { orgId: string };
        const raw = req.body as Buffer,
          signature = req.headers['linear-signature'];
        if (!id.safeParse(orgId).success || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature))
          return reply.code(403).send();
        try {
          for (const name of await hook.lookup(orgId)) {
            if (!apiKeyRef.safeParse(name).success) continue;
            const secret = await resolve(orgId, name);
            if (
              !secret ||
              !('integrationId' in secret) ||
              !secret.integrationId ||
              (secret.allowedDomains.length && !secret.allowedDomains.includes(linearHost))
            )
              continue;
            if (
              !timingSafeEqual(createHmac('sha256', secret.token).update(raw).digest(), Buffer.from(signature, 'hex'))
            )
              continue;
            const event = z
              .object({
                type: z.literal('Issue'),
                action: z.enum(['create', 'update']),
                data: z.object({ id, title: z.string().optional(), identifier: id.optional() }),
              })
              .safeParse(JSON.parse(raw.toString('utf8')));
            if (!event.success) return reply.code(400).send();
            const { data, action } = event.data;
            await hook.submit({
              orgId,
              integrationId: secret.integrationId,
              provider: 'custom',
              eventType: 'linear_issue',
              action,
              deliveryId: 'linear:' + createHash('sha256').update(raw).digest('hex'),
              payloadSummary: {
                issueId: clean(data.id, secret.token),
                identifier: clean(data.identifier, secret.token),
                title: clean(data.title, secret.token),
              },
            });
            return { ok: true };
          }
          return reply.code(403).send();
        } catch {
          return reply.code(503).send({ ok: false });
        }
      });
      done();
    });
}

export async function withSyncCursor<T extends { ok: boolean; syncedCount?: number; pulledCount?: number }>(
  store: Pick<ConnectWritebackRepository, 'getReconciliationCursor' | 'upsertReconciliationCursor'>,
  orgId: string,
  integrationId: string,
  scope: unknown[],
  sync: (since?: string) => Promise<T>,
) {
  const repo = 'plugin/' + createHash('sha256').update(JSON.stringify(scope)).digest('hex');
  const prev = await store.getReconciliationCursor(orgId, integrationId, repo);
  const cutoff = new Date();
  let result: T | undefined;
  try {
    result = await sync(prev?.lastSyncedAt);
    return result;
  } finally {
    await store.upsertReconciliationCursor({
      orgId,
      integrationId,
      repo,
      createdBy: 'connect-gateway',
      lastRunStatus: result?.ok ? 'ok' : 'failed',
      lastSyncedAt: result?.ok ? cutoff : new Date(prev?.lastSyncedAt ?? 0),
      lastRunEventsEmitted: result?.ok
        ? (result.syncedCount ?? result.pulledCount ?? 0)
        : (prev?.lastRunEventsEmitted ?? 0),
    });
  }
}
