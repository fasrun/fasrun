import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  organization,
  serviceAccount as accounts,
  serviceAccountToken as tokens,
} from '../infrastructure/schema/index.js';
import { createServiceAccountRepository } from '../infrastructure/service-account-repository.js';
import { generateServiceAccountPlaintextToken } from './service-account-service.js';
import type { Manager } from './invitation-service.js';

const ttl = z.number().int().min(1).max(365);
const marker = 'system:scim';
const accountName = 'SCIM 2.0';
// Only system-created accounts carry this managed configuration. Archive it with the account on deletion.
const ttlPrefix = 'SCIM 2.0 · defaultTtlDays=';
const settings = z.strictObject({ enabled: z.boolean(), defaultTtlDays: ttl.optional() });
type Operation = 'get' | 'enable' | 'edit' | 'delete' | 'refresh' | 'revoke';
function invalid(): never {
  throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请检查 SCIM 配置和令牌状态');
}
export async function manageScim(
  db: OrgScopedDatabaseService,
  audit: AuditService,
  actor: Manager,
  action: Operation,
  body?: unknown,
  tokenId?: string,
) {
  const { orgId, actorId } = actor;
  return db.withOrg(orgId, async (tx) => {
    const [org] = await tx
      .select({ id: organization.id })
      .from(organization)
      .where(and(eq(organization.id, orgId), isNull(organization.archivedAt), isNull(organization.deactivatedAt)))
      .for('update');
    if (!org || !actor.admin) throw new FasrunError(ErrorCodes.FORBIDDEN, '需要活跃组织的组织管理员权限');
    const repository = createServiceAccountRepository({
      ...db,
      withOrg: (org, fn) => {
        if (org !== orgId) invalid();
        return fn(tx);
      },
    });
    const [existing] = await tx
      .select()
      .from(accounts)
      .where(
        and(
          eq(accounts.orgId, orgId),
          eq(accounts.scopeType, 'organization'),
          eq(accounts.scopeRefId, orgId),
          eq(accounts.createdBy, marker),
          sql`${accounts.description} like ${ttlPrefix + '%'}`,
        ),
      )
      .for('update');
    const next =
      action === 'edit'
        ? settings.parse(body)
        : action === 'enable'
          ? { enabled: true, ...z.strictObject({ defaultTtlDays: ttl.optional() }).parse(body ?? {}) }
          : undefined;
    // The reserved creator distinguishes this managed account from a similarly named user-created one.
    const defaultTtlDays =
      next?.defaultTtlDays ?? ttl.safeParse(Number(existing?.description.slice(ttlPrefix.length))).data ?? 90;
    const description = ttlPrefix + defaultTtlDays;
    const now = new Date();
    let id = existing?.id,
      enabled = !!existing && !existing.deactivatedAt;
    let plaintextToken: string | undefined;
    if (!id && action !== 'get' && action !== 'enable') invalid();
    if (next) {
      if (!id) {
        const names = new Set(
          (
            await repository.listServiceAccounts(orgId, {
              scopeType: 'organization',
              scopeRefId: orgId,
              includeDeactivated: true,
            })
          ).map((row) => row.name),
        );
        let name = accountName;
        for (let n = 2; names.has(name); n++) name = accountName + ' (' + n + ')';
        id = (
          await repository.createServiceAccount({
            orgId,
            scopeType: 'organization',
            scopeRefId: orgId,
            name,
            description,
            createdBy: marker,
          })
        ).id;
      } else {
        await tx
          .update(accounts)
          .set({
            description,
            deactivatedAt: next.enabled ? null : now,
            updatedAt: now,
            version: sql`${accounts.version}+1`,
          })
          .where(and(eq(accounts.orgId, orgId), eq(accounts.id, id)));
      }
      enabled = next.enabled;
    }
    if (id) {
      const own = and(eq(tokens.orgId, orgId), eq(tokens.serviceAccountId, id), isNull(tokens.revokedAt));
      if (action === 'refresh' && !enabled) invalid();
      if (action === 'delete' || action === 'refresh' || action === 'revoke') {
        if (action === 'revoke' && !tokenId) invalid();
        const rows = await tx
          .update(tokens)
          .set({ revokedAt: now, updatedAt: now, version: sql`${tokens.version}+1` })
          .where(and(own, action === 'revoke' ? eq(tokens.id, tokenId!) : undefined))
          .returning({ id: tokens.id });
        if (action === 'revoke' && !rows.length) invalid();
      }
      if (action === 'refresh' || (!existing && action === 'enable')) {
        const generated = generateServiceAccountPlaintextToken(orgId);
        const issued = await repository.insertServiceAccountToken({
          orgId,
          serviceAccountId: id,
          createdBy: actorId,
          scopes: ['directory.sync'],
          tokenPrefix: generated.tokenPrefix,
          tokenHash: generated.tokenHash,
          expiresAt: new Date(now.getTime() + defaultTtlDays * 86400000),
        });
        tokenId = issued.id;
        plaintextToken = generated.plaintextToken;
      }
      if (action === 'delete') {
        await tx
          .update(accounts)
          .set({
            deactivatedAt: now,
            name: accountName + ' · 已删除 ' + id,
            description: '已删除的组织架构同步配置',
            updatedAt: now,
            version: sql`${accounts.version}+1`,
          })
          .where(and(eq(accounts.orgId, orgId), eq(accounts.id, id)));
        enabled = false;
      }
      if (action !== 'get')
        await audit.record(actor, 'identity.scim_configuration_' + action, {
          serviceAccountId: id,
          enabled,
          defaultTtlDays,
          tokenId,
        });
      if (action === 'delete') id = undefined;
    }
    const rows = id
      ? await tx
          .select({
            id: tokens.id,
            tokenPrefix: tokens.tokenPrefix,
            createdAt: tokens.createdAt,
            expiresAt: tokens.expiresAt,
            lastUsedAt: tokens.lastUsedAt,
            revokedAt: tokens.revokedAt,
          })
          .from(tokens)
          .where(and(eq(tokens.orgId, orgId), eq(tokens.serviceAccountId, id)))
          .orderBy(sql`${tokens.createdAt} desc`)
      : [];
    return {
      configured: !!id,
      enabled,
      defaultTtlDays,
      baseUrl: '/scim/v2',
      serviceAccountId: id ?? null,
      appId: id ?? null,
      syncMode: 'auto',
      defaultMemberRole: 'member',
      ...(plaintextToken ? { plaintextToken } : {}),
      tokens: rows.map(({ revokedAt, ...row }) => ({
        ...row,
        status: revokedAt ? 'revoked' : row.expiresAt <= now ? 'expired' : 'active',
      })),
    };
  });
}

export async function directoryLogs(db: OrgScopedDatabaseService, orgId: string, query: unknown) {
  const { source, status, q, page, pageSize } = z
    .object({
      source: z.enum(['all', 'scim', 'feishu', 'slack']).default('all'),
      status: z.enum(['all', 'completed', 'partial', 'failed']).default('all'),
      q: z.string().trim().max(120).default(''),
      page: z.coerce.number().int().min(1).max(100000).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    })
    .parse(query);
  return db.withOrg(orgId, async (tx) => {
    const result = await tx.execute(sql`with events as (
 select id,created_at as "createdAt",provider as source,'directory.sync' as action,status,
 jsonb_build_object('added',added_count,'deactivated',deactivated_count,'pending',pending_link_count,'updated',summary->'updatedCount') as summary
 from identity.directory_sync_run where org_id=${orgId} and provider in ('feishu','slack')
 union all
 select id,created_at,'scim',action,'completed',jsonb_build_object('id',details->>'id','method',details->>'method')
 from governance.audit_event where org_id=${orgId} and action ~ '^identity[.]scim_(user|group)_'
 ), filtered as (
   select * from events
   where (${source}='all' or source=${source})
     and (${status}='all' or status=${status})
     and (${q}='' or strpos(lower(concat_ws(' ',id,action,
       case when action='directory.sync' then '同步通讯录'
         else concat(case split_part(action,'_',3) when 'created' then '新增' when 'updated' then '更新' when 'deleted' then '停用' end,
                     case split_part(action,'_',2) when 'user' then '成员' when 'group' then '团队' end) end,
       case when source='scim' then concat_ws(' ',summary->>'id',summary->>'method')
         else concat('新增 ',summary->>'added','，更新 ',coalesce(summary->>'updated','—'),'，停用 ',summary->>'deactivated','，待确认 ',summary->>'pending') end
     )), lower(${q}))>0)
 )
 select (select count(*)::int from filtered) as total,
 coalesce((select json_agg(r order by r."createdAt" desc,r.id desc) from (select * from filtered order by "createdAt" desc,id desc limit ${pageSize} offset ${(page - 1) * pageSize}) r),'[]'::json) as items`);
    return { ...result.rows[0], page, pageSize };
  });
}
