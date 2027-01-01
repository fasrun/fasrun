import { redactSecretString } from '@fasrun/contracts-core';
import { z } from 'zod';
import {
  jiraCloudSite,
  matchesIntegrationScope,
  type ExternalIntegration,
  type ExternalSourceSchemaField,
} from '@fasrun/plugin-connect-common';
import { gitlabClient, gitlabToken } from './gitlab-client.js';
import { externalSource } from './external-sources.js';
import { isTransientProbeFailure } from './probe-failure.js';
import { CONNECT_INTERNAL_TOKEN_HEADER } from './internal-auth.js';
import type { ManagementOptions } from './connector-management.js';
import type { pluginTransport } from './plugin-gateway.js';
const object = z.record(z.string(), z.unknown()),
  rows = z.array(object);
const id = z.string().regex(/^[\w-]{4,128}$/);
export const discoveryInput = z.strictObject({ orgId: id, id, appToken: id.optional(), tableId: id.optional() });
type Field = ExternalSourceSchemaField;
export async function remoteFields(
  item: ExternalIntegration,
  token: string,
  input: z.infer<typeof discoveryInput>,
  transport: typeof pluginTransport,
  gitHosts: string,
  mock?: typeof fetch,
) {
  const signal = AbortSignal.timeout(7500);
  const sensitiveValues = [token, input.appToken, item.config.accountEmail];
  const clean = (v: unknown) =>
    typeof v === 'string'
      ? redactSecretString(v)
          .replaceAll(token, '')
          .replace(/(?:Bearer\s+|sk-|ghp_|lin_api_|glpat-)[\w.-]+/gi, '')
          .replace(/[<>\p{Cc}]/gu, '')
          .trim()
          .slice(0, 100)
      : '';
  const names = (values: unknown[]) => Array.from(new Set(values.map(clean).filter(Boolean))).slice(0, 100);
  const field = (name: unknown, options: unknown[] = [], readOnly = false): Field => ({
    name: clean(name),
    type: options.length ? 'enum' : 'string',
    readOnly,
    ...(options.length ? { enumValues: names(options) } : {}),
  });
  const request = async (host: string, path: string, auth: string, body?: object) => {
    const res = await transport(host, mock)('https://' + host + path, {
      headers: { Authorization: auth, 'content-type': 'application/json' },
      signal,
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    });
    return res.json();
  };
  let fields: Field[];
  if (item.provider === 'jira') {
    const host = new URL(jiraCloudSite.parse(item.config.siteUrl)).hostname;
    const auth = 'Basic ' + Buffer.from(z.email().parse(item.config.accountEmail) + ':' + token).toString('base64');
    sensitiveValues.push(auth.slice('Basic '.length));
    const [raw, status] = await Promise.all(
      ['field', 'status'].map((path) => request(host, '/rest/api/3/' + path, auth)),
    );
    fields = [
      field(
        'status',
        rows.parse(status).map((s) => s['name']),
      ),
      ...rows
        .parse(raw)
        .filter((f) => f['id'] !== 'status')
        .map((f) => field(f['name'] ?? f['id'])),
    ];
  } else if (
    !input.tableId &&
    item.provider === 'custom' &&
    item.config.kind === 'plugin_secret' &&
    Array.isArray(item.config.allowedDomains) &&
    item.config.allowedDomains.includes('api.linear.app')
  ) {
    const res = object.parse(
      await request('api.linear.app', '/graphql', token, {
        query:
          'query { teams(first:50){nodes{key}} workflowStates(first:100){nodes{name}} issueLabels(first:100){nodes{name}} }',
      }),
    );
    if (res['errors']) throw Error();
    const data = object.parse(res['data']);
    const values = (key: string, k = 'name') => rows.parse(object.parse(data[key])['nodes']).map((r) => r[k]);
    fields = [
      field('team', values('teams', 'key')),
      field('state', values('workflowStates')),
      field('labels', values('issueLabels')),
      field('identifier', [], true),
      field('title'),
      field('description'),
      field('priority'),
    ];
  } else if (
    (item.provider === 'feishu' ||
      (item.config.kind === 'plugin_secret' &&
        Array.isArray(item.config.allowedDomains) &&
        item.config.allowedDomains.includes('open.feishu.cn'))) &&
    input.appToken &&
    input.tableId
  ) {
    const res = object.parse(
      await request(
        'open.feishu.cn',
        '/open-apis/bitable/v1/apps/' + input.appToken + '/tables/' + input.tableId + '/fields?page_size=100',
        'Bearer ' + token,
      ),
    );
    if (res['code'] !== 0) throw Error('Feishu discovery failed');
    fields = rows.parse(object.parse(res['data'])['items']).map((f) =>
      field(
        f['field_name'],
        rows
          .nullish()
          .parse(object.nullish().parse(f['property'])?.['options'])
          ?.map((opt) => opt['name']),
      ),
    );
  } else if (item.provider === 'gitlab') {
    const repo =
      typeof item.config.sampleRepo === 'string'
        ? item.config.sampleRepo
        : (item.scope.find((s) => !s.includes('*')) ?? '');
    if (!matchesIntegrationScope(item.scope, repo)) throw Error();
    const client = gitlabClient(repo, gitlabToken(item.config, token), gitHosts, mock, signal);
    await client.verify();
    fields = [
      field('state', ['opened', 'closed', 'merged', 'locked']),
      field('labels', await client.labels()),
      field('iid', [], true),
      field('title'),
      field('description'),
      field('assignee'),
    ];
  } else throw Error();
  const result = fields.filter((f) => f.name).slice(0, 200);
  if (!result.length || sensitiveValues.some((v) => typeof v === 'string' && !!v && JSON.stringify(result).includes(v)))
    throw Error();
  return result;
}

export async function discoverIntegration(
  options: Pick<ManagementOptions, 'url' | 'internalToken'>,
  item: ExternalIntegration,
  table?: { appToken: unknown; tableId: unknown },
) {
  const ctx = { orgId: item.orgId, integrationId: item.id };
  try {
    if (!options.url || !options.internalToken) throw Object.assign(Error(), { status: 503 });
    const response = await fetch(new URL('/internal/connect/v1/discover-schema', options.url), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: options.internalToken, 'content-type': 'application/json' },
      body: JSON.stringify({ orgId: item.orgId, id: item.id, ...table }),
    });
    if (!response.ok) throw Object.assign(Error('Schema probe failed'), { status: response.status });
    const fields = z
      .array(
        z.object({
          name: z.string().min(1).max(100),
          type: z.enum(['string', 'number', 'enum', 'array']),
          readOnly: z.boolean(),
          enumValues: z.array(z.string().max(100)).max(100).optional(),
        }),
      )
      .min(1)
      .max(200)
      .parse(await response.json());
    return { fields, fallback: false, transient: false };
  } catch (error) {
    return {
      fields: externalSource(
        table ? 'feishu' : item.config.kind === 'plugin_secret' ? 'linear' : item.provider,
      ).discoverSchema(ctx),
      fallback: true,
      transient: isTransientProbeFailure(error),
      warning: '远端探测未完成，已显示内置标准字段。请检查授权和网络后重试。',
    };
  }
}
