import type { EncryptedSecretEnvelopePayload } from '@fasrun/plugin-connect-common';
import { CONNECT_INTERNAL_TOKEN_HEADER } from './internal-auth.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { newId, PLATFORM_ORG_ID, ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { RuntimeKey, RuntimeWrite, type RuntimeVariableView } from '@fasrun/plugin-connect-common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { runtimeVariable as t } from '../infrastructure/schema/index.js';
import { decryptSecretEnvelope, encryptSecretEnvelope, parseMasterKeyring } from './envelope-crypto.js';

type Row = Pick<
  typeof t.$inferSelect,
  'key' | 'kind' | 'teamId' | 'valueText' | 'keyFingerprint' | 'allowTeamOverride' | 'description'
>;
const projection = {
  key: t.key,
  kind: t.kind,
  teamId: t.teamId,
  valueText: t.valueText,
  keyFingerprint: t.keyFingerprint,
  allowTeamOverride: t.allowTeamOverride,
  description: t.description,
};
type Ref = { label: string; config: unknown };
export function resolveVariableReferences(
  text: string,
  sources: { vars: Readonly<Record<string, string>>; secrets: Readonly<Record<string, string>> },
  used?: Set<string>,
) {
  return text.replace(/\$\{\{([\s\S]*?)(?:\}\}|$)/g, (match: string, inner: string) => {
    const parts = /^\s*(vars|secrets)\.([A-Z][A-Z0-9_]{1,63})\s*$/.exec(inner);
    const src = parts?.[1] === 'vars' ? sources.vars : sources.secrets;
    const key = parts?.[2];
    if (!match.endsWith('}}') || !key || !Object.hasOwn(src, key) || typeof src[key] !== 'string')
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '未定义或无效的变量引用');
    if (parts?.[1] === 'secrets') used?.add(src[key]);
    return src[key];
  });
}
export function sealRuntimeValue(kind: string, value: string, masterKey?: string) {
  if (kind === 'var') return { valueText: value, envelope: null, keyFingerprint: null };
  if (!masterKey) throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '密钥服务未配置');
  return {
    valueText: null,
    envelope: encryptSecretEnvelope(parseMasterKeyring(masterKey), 'app_secret', value),
    keyFingerprint: 'sha256:' + createHash('sha256').update(value).digest('hex'),
  };
}
export function runtimeViews(rows: Row[], team: string, refs: Ref[]): RuntimeVariableView[] {
  function display(r: Row) {
    return (r.kind === 'secret' ? r.keyFingerprint : r.valueText) ?? '';
  }
  return rows
    .filter((r) => !r.teamId)
    .map((r) => {
      const override =
        team && r.allowTeamOverride
          ? rows.find((o) => o.key === r.key && o.teamId === team && o.kind === r.kind)
          : undefined;
      const pattern = new RegExp(
        '\\$\\{\\{\\s*' + (r.kind === 'secret' ? 'secrets' : 'vars') + '\\.' + r.key + '\\s*\\}\\}',
      );
      return {
        key: r.key,
        kind: r.kind === 'secret' ? 'secret' : 'var',
        description: r.description,
        allowTeamOverride: r.allowTeamOverride,
        source: override ? 'team_override' : 'organization',
        organization: display(r),
        teamOverride: override ? display(override) : null,
        effective: display(override ?? r),
        references: refs.filter((ref) => pattern.test(JSON.stringify(ref.config))).map((ref) => ref.label),
      };
    });
}
export function mayOverride(base: Row | undefined, kind: string) {
  return !!base?.allowTeamOverride && base.kind === kind;
}
export function registerRuntimeVariables(
  server: FastifyInstance,
  db: OrgScopedDatabaseService,
  audit: AuditService,
  options: {
    masterKey?: string;
    gateway?: string | undefined;
    internalToken?: string | undefined;
    access: (req: FastifyRequest, team?: string) => Promise<boolean>;
    references: (org: string, team: string) => Promise<Ref[]>;
  },
) {
  for (const method of ['GET', 'PUT', 'DELETE'] as const)
    server.route({
      method,
      url: '/api/connect/v1/runtime-variables',
      config: {
        fasrunAuth: {
          redactPolicies: ['secret_material'],
          permission: 'authenticated',
          risk: { readOnly: method === 'GET', idempotent: true, destructive: method === 'DELETE' },
        },
      },
      async handler(req, reply) {
        const p = req.fasrunPrincipal;
        const parsed = z
          .strictObject({ teamId: z.string().min(1).max(128).optional(), key: RuntimeKey.optional() })
          .safeParse(req.query);
        if (!parsed.success) return reply.code(422).send();
        const team = parsed.data.teamId ?? '';
        if (!p || p.serviceScope || p.orgId === PLATFORM_ORG_ID || !(await options.access(req, team || undefined)))
          return reply.code(403).send();
        const { orgId } = p,
          actorId = p.memberId ?? p.principalId;
        if (method === 'GET') {
          const rows = await db.withOrg(orgId, (tx) =>
            tx
              .select(projection)
              .from(t)
              .where(and(eq(t.orgId, orgId), inArray(t.teamId, team ? ['', team] : [''])))
              .orderBy(t.key),
          );
          return { items: runtimeViews(rows, team, rows.length ? await options.references(orgId, team) : []) };
        }
        const data = method === 'PUT' ? RuntimeWrite.safeParse(req.body).data : undefined;
        const key = method === 'PUT' ? data?.key : parsed.data.key;
        if (!key) return reply.code(422).send();
        const result = await db.withOrg(orgId, async (tx) => {
          const predicate = and(eq(t.orgId, orgId), eq(t.key, key));
          const rows = await tx.select(projection).from(t).where(predicate).orderBy(t.teamId).for('update');
          const base = rows.find((r) => !r.teamId),
            current = rows.find((r) => r.teamId === team);
          if (team && (!mayOverride(base, data?.kind ?? base?.kind ?? '') || data?.allowTeamOverride !== undefined))
            return 403;
          if (!data) {
            if (!current) return 404;
            await tx.delete(t).where(team ? and(predicate, eq(t.teamId, team)) : predicate);
            return 200;
          }
          if (current && current.kind !== data.kind) return 409;
          if (!data.value && !current) return 422;
          if (data.kind === 'secret' && data.value && (data.description?.includes(data.value) || data.value === key))
            return 422;
          const { gateway, internalToken } = options;
          async function protect(value: string) {
            if (data?.kind !== 'secret' || options.masterKey || !gateway || !internalToken)
              return sealRuntimeValue(data!.kind, value, options.masterKey);
            const envelope = await fetch(new URL('/internal/connect/v1/runtime/seal', gateway), {
              method: 'POST',
              headers: { 'content-type': 'application/json', [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken },
              body: JSON.stringify({ value }),
              redirect: 'error',
              signal: AbortSignal.timeout(8000),
            })
              .then(async (res) => (res.ok ? ((await res.json()) as { secretKind: string }) : null))
              .catch(() => null);
            if (envelope?.secretKind !== 'app_secret')
              throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '密钥服务不可用');
            return {
              valueText: null,
              envelope,
              keyFingerprint: 'sha256:' + createHash('sha256').update(value).digest('hex'),
            };
          }
          const values = data.value ? await protect(data.value) : {};
          const allow = !team && (data.allowTeamOverride ?? base?.allowTeamOverride ?? false);
          const info = {
            ...values,
            description: team ? '' : (data.description ?? base?.description ?? ''),
            allowTeamOverride: allow,
          };
          if (current)
            await tx
              .update(t)
              .set({ ...info, version: sql`${t.version}+1`, updatedAt: new Date() })
              .where(and(predicate, eq(t.teamId, team)));
          else
            await tx
              .insert(t)
              .values({ ...info, id: newId('var'), orgId, teamId: team, createdBy: actorId, kind: data.kind, key });
          if (!team && !allow) await tx.delete(t).where(and(predicate, sql`${t.teamId} <> ''`));
          return 200;
        });
        if (result !== 200) return reply.code(result).send();
        await audit.record(
          { orgId, actorId, requestId: req.id },
          data ? 'connect.runtime_variable_updated' : 'connect.runtime_variable_deleted',
          { teamId: team || null, key },
        );
        return { ok: true };
      },
    });
}

export function resolveObjectReferences(input: unknown, sources: Parameters<typeof resolveVariableReferences>[1]) {
  const used = new Set<string>();
  function resolve(value: unknown): unknown {
    if (typeof value === 'string') return resolveVariableReferences(value, sources, used);
    if (Array.isArray(value)) return value.map(resolve);
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, resolve(v)]));
    return value;
  }
  return { resolved: resolve(input), usedSecrets: [...used] };
}
export async function loadResolvedRuntimeVariables(
  db: OrgScopedDatabaseService,
  orgId: string,
  teamId: string | undefined,
  options: {
    masterKey?: string | undefined;
    gateway?: string | undefined;
    internalToken?: string | undefined;
    keys?: ReadonlySet<string>;
  },
) {
  const rows = await db.withOrg(orgId, (tx) =>
    tx
      .select()
      .from(t)
      .where(and(eq(t.orgId, orgId), inArray(t.teamId, teamId ? ['', teamId] : ['']))),
  );
  const vars: Record<string, string> = {},
    secrets: Record<string, string> = {};
  const overrides = new Map(rows.filter((r) => teamId && r.teamId === teamId).map((r) => [r.key, r]));
  for (const base of rows) {
    if (base.teamId || (options.keys && !options.keys.has(base.kind + 's.' + base.key))) continue;
    const override = overrides.get(base.key);
    const row = override && mayOverride(base, override.kind) ? override : base;
    if (row.kind === 'var') {
      if (row.valueText !== null) vars[row.key] = row.valueText;
      continue;
    }
    try {
      const envelope = row.envelope as EncryptedSecretEnvelopePayload;
      if (envelope.secretKind !== 'app_secret') throw Error();
      let value: unknown;
      if (options.masterKey) value = decryptSecretEnvelope(parseMasterKeyring(options.masterKey), envelope);
      else if (options.gateway && options.internalToken) {
        const response = await fetch(new URL('/internal/connect/v1/runtime/unseal', options.gateway), {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
          headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: options.internalToken, 'content-type': 'application/json' },
          body: JSON.stringify({ envelope }),
        });
        if (response.ok) value = ((await response.json()) as { value?: unknown }).value;
      }
      if (
        typeof value !== 'string' ||
        !value ||
        'sha256:' + createHash('sha256').update(value).digest('hex') !== row.keyFingerprint
      )
        throw Error();
      secrets[row.key] = value;
    } catch {
      throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '运行时密钥解封失败');
    }
  }
  return { vars, secrets, secretValues: Object.values(secrets) };
}
