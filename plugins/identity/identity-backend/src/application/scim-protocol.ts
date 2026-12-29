import { z } from 'zod';

const core = 'urn:ietf:params:scim:schemas:core:2.0:';
export const messages = 'urn:ietf:params:scim:api:messages:2.0:';
export const userSchema = core + 'User',
  groupSchema = core + 'Group';
export class ScimError extends Error {
  constructor(
    readonly status: number,
    detail: string,
    readonly scimType?: string,
  ) {
    super(detail);
  }
}
export function invalid(detail: string, type = 'invalidValue'): never {
  throw new ScimError(400, detail, type);
}
export function conflict(): never {
  throw new ScimError(409, '用户、邮箱或外部标识已存在', 'uniqueness');
}
export function missing(): never {
  throw new ScimError(404, '找不到该资源');
}
const ops = z.object({
  Operations: z
    .array(
      z.object({
        op: z
          .string()
          .transform((x) => x.toLowerCase())
          .pipe(z.enum(['add', 'remove', 'replace'])),
        path: z.string().optional(),
        value: z.unknown().optional(),
      }),
    )
    .min(1)
    .max(200),
});
export const record = z.record(z.string(), z.unknown());
export function operations(body: unknown) {
  return ops.parse(body).Operations.flatMap((op) => {
    if (op.op !== 'remove' && op.value === undefined) invalid('操作缺少 value');
    if (op.path) return [{ op: op.op, path: op.path.trim(), value: op.value }];
    if (op.op === 'remove') invalid('移除操作必须指定路径', 'noTarget');
    const fields = Object.entries(record.parse(op.value));
    if (!fields.length) invalid('操作缺少目标属性', 'noTarget');
    return fields.map(([path, value]) => ({ op: op.op, path, value }));
  });
}
const pagination = z.object({
  startIndex: z.coerce.number().int().default(1),
  count: z.coerce.number().int().default(100),
  filter: z.string().max(1024).optional(),
});
export function page<
  T extends { id: string; externalId?: string | undefined; userName?: string; displayName?: string },
>(resources: T[], query: unknown, field?: 'displayName' | 'userName') {
  const args = pagination.parse(query);
  const startIndex = Math.max(1, args.startIndex),
    count = Math.min(1000, Math.max(0, args.count));
  let result = [...resources];
  if (args.filter) {
    const match = /^\s*(userName|displayName|externalId)\s+eq\s+("(?:[^"\\]|\\.)*")\s*$/i.exec(args.filter);
    const attr = match?.[1]?.toLowerCase();
    if (!field || !match || (attr !== 'externalid' && attr !== field.toLowerCase()))
      invalid('不支持该筛选条件', 'invalidFilter');
    let value: string;
    try {
      value = JSON.parse(match[2]!) as string;
    } catch {
      invalid('筛选条件无效', 'invalidFilter');
    }
    result = resources.filter((r) =>
      attr === 'externalid' ? r.externalId === value : r[field]?.toLowerCase() === value.toLowerCase(),
    );
  }
  const Resources = result.sort((a, b) => a.id.localeCompare(b.id)).slice(startIndex - 1, startIndex - 1 + count);
  return {
    schemas: [messages + 'ListResponse'],
    totalResults: result.length,
    startIndex,
    itemsPerPage: Resources.length,
    Resources,
  };
}
function attribute(name: string, type = 'string', multiValued = false, required = false) {
  return {
    name,
    type,
    multiValued,
    required,
    caseExact: false,
    mutability: 'readWrite',
    returned: 'default',
    uniqueness: name === 'userName' ? 'server' : 'none',
  };
}
const types = ['User', 'Group'].map((name) => ({
  schemas: [core + 'ResourceType'],
  id: name,
  name,
  endpoint: '/' + name + 's',
  schema: core + name,
  meta: { resourceType: 'ResourceType' },
}));
const schemas = types.map(({ name, schema }) => ({
  schemas: [core + 'Schema'],
  id: schema,
  name,
  meta: { resourceType: 'Schema' },
  attributes:
    name === 'User'
      ? [
          attribute('userName', 'string', false, true),
          attribute('displayName'),
          attribute('active', 'boolean'),
          {
            ...attribute('name', 'complex'),
            subAttributes: ['formatted', 'givenName', 'familyName'].map((a) => attribute(a)),
          },
          {
            ...attribute('emails', 'complex', true),
            subAttributes: [attribute('value'), attribute('type'), attribute('primary', 'boolean')],
          },
        ]
      : [
          attribute('displayName', 'string', false, true),
          {
            ...attribute('members', 'complex', true),
            subAttributes: [attribute('value'), attribute('display'), attribute('$ref')],
          },
        ],
}));
export function discovery(path: string, query: unknown) {
  if (path === 'ServiceProviderConfig')
    return {
      schemas: [core + 'ServiceProviderConfig'],
      patch: { supported: true },
      bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
      filter: { supported: true, maxResults: 1000 },
      changePassword: { supported: false },
      sort: { supported: false },
      etag: { supported: false },
      authenticationSchemes: [
        {
          type: 'oauthbearertoken',
          name: 'Bearer',
          description: 'Organization service token with directory.sync',
          primary: true,
        },
      ],
      meta: { resourceType: 'ServiceProviderConfig' },
    };
  return path === 'Schemas' ? page(schemas, query) : page(types, query);
}
