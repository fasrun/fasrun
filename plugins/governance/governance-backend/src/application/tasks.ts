import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService, AuthenticatedPrincipal } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, PLATFORM_ORG_ID, newId, isId } from '@fasrun/contracts-core';
import {
  ConfigMigrationBundleSchema,
  type ConfigBundleDiff,
  type ConfigMigrationBundle,
} from '@fasrun/plugin-governance-common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { asyncTask as t, configBundleSnapshot as s } from '../infrastructure/schema/index.js';

type Actor = { orgId: string; actorId: string; teamId?: string | undefined };
const titles = {
  audit_export: '导出审计日志',
  connector_reconcile: '连接器手动对账',
  config_bundle_apply: '应用治理配置迁移包',
  config_bundle_rollback: '回滚治理配置快照',
  notification_retry: '重试通知',
};
type Kind = keyof typeof titles;
export function taskStore(db: OrgScopedDatabaseService) {
  return {
    start: ({ orgId, actorId, teamId }: Actor, id: string, kind: Kind) =>
      db.withOrg(orgId, async (tx) => {
        await tx.insert(t).values({
          orgId,
          id,
          ownerMemberId: actorId,
          createdBy: actorId,
          teamId: teamId ?? '',
          kind,
          title: titles[kind],
          status: 'running',
          progress: 5,
        });
      }),
    list: (orgId: string, owner: string | undefined, limit: number) =>
      db.withOrg(orgId, (tx) =>
        tx
          .select()
          .from(t)
          .where(and(eq(t.orgId, orgId), owner === undefined ? undefined : eq(t.ownerMemberId, owner)))
          .orderBy(desc(t.createdAt), desc(t.id))
          .limit(limit),
      ),
    update: (
      orgId: string,
      id: string,
      status: 'succeeded' | 'cancelled' | 'failed' | 'running',
      owner?: string,
      progress?: number,
      kind?: Kind,
    ) =>
      db.withOrg(orgId, async (tx) => {
        const now = new Date();
        const [row] = await tx
          .update(t)
          .set({
            status,
            version: sql`version + 1`,
            updatedAt: now,
            progress: status === 'succeeded' ? 100 : progress,
            finishedAt: status === 'running' ? null : now,
            errorCode: status === 'failed' ? 'task_failed' : null,
            summary: {
              succeeded: '执行完成',
              failed: '执行失败，请检查操作权限或服务状态',
              cancelled: '已取消，已完成的外部操作无法撤销',
              running: '',
            }[status],
          })
          .where(
            and(
              eq(t.orgId, orgId),
              kind ? eq(t.kind, kind) : undefined,
              eq(t.id, id),
              inArray(t.status, ['queued', 'running']),
              owner === undefined ? undefined : eq(t.ownerMemberId, owner),
            ),
          )
          .returning({ id: t.id });
        return !!row;
      }),
  };
}
export class AsyncTaskTracker {
  constructor(private readonly store: ReturnType<typeof taskStore>) {}
  async track<T>(
    actor: Actor,
    kind: Kind,
    work: (progress: (percent: number) => Promise<void>) => Promise<T>,
  ): Promise<T> {
    const id = newId('atk');
    await this.store.start(actor, id, kind);
    const progress = async (percent: number) => {
      if (!(await this.store.update(actor.orgId, id, 'running', undefined, percent)))
        throw new FasrunError(ErrorCodes.CONFLICT, '任务已取消');
    };
    try {
      const result = await work(progress);
      if (!(await this.store.update(actor.orgId, id, 'succeeded')))
        throw new FasrunError(ErrorCodes.CONFLICT, '任务已取消');
      return result;
    } catch (error) {
      await this.store.update(actor.orgId, id, 'failed').catch(() => false);
      throw error;
    }
  }
}
export function registerAsyncTasks(
  app: FastifyInstance,
  store: ReturnType<typeof taskStore>,
  audit: AuditService,
  access: (principal: AuthenticatedPrincipal) => Promise<'admin' | 'owner' | null>,
) {
  const path = '/api/governance/v1/async-tasks';
  for (const read of [true, false]) {
    app.route({
      method: read ? 'GET' : 'POST',
      url: path + (read ? '' : '/:id/cancel'),
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          redactPolicies: ['secret_material'],
          risk: { readOnly: read, destructive: !read, idempotent: true },
        },
      },
      async handler(req, reply) {
        const p = req.fasrunPrincipal;
        if (!p || p.orgId === PLATFORM_ORG_ID || p.kind !== 'member' || p.serviceScope) return reply.code(403).send();
        const actorId = p.memberId ?? p.principalId;
        const level = await access(p);
        if (!level) return reply.code(403).send();
        const owner = level === 'admin' ? undefined : actorId;
        if (read) {
          const limit = Number((req.query as { limit?: string }).limit ?? 30);
          if (!Number.isInteger(limit) || limit < 1 || limit > 100) return reply.code(422).send();
          return { items: await store.list(p.orgId, owner, limit) };
        }
        const { id } = req.params as { id: string };
        if (!isId('atk', id)) return reply.code(422).send({ code: 'invalid_task_id' });
        if (!(await store.update(p.orgId, id, 'cancelled', owner)))
          return reply.code(409).send({ code: 'task_unavailable' });
        await audit.record({ orgId: p.orgId, actorId, requestId: req.id }, 'governance.async_task_cancelled', { id });
        return { id, status: 'cancelled' };
      },
    });
  }
}

export function snapshotStore(db: OrgScopedDatabaseService) {
  return {
    list: (org: string) =>
      db.withOrg(org, (tx) =>
        tx
          .select({
            id: s.id,
            label: s.label,
            diffSummary: s.diffSummaryJson,
            appliedBy: s.appliedBy,
            createdAt: s.createdAt,
          })
          .from(s)
          .where(eq(s.orgId, org))
          .orderBy(desc(s.createdAt), desc(s.id))
          .limit(20),
      ),
    get: (org: string, id: string): Promise<ConfigMigrationBundle | null> =>
      db.withOrg(org, async (tx) => {
        const [row] = await tx
          .select({ bundle: s.bundleJson })
          .from(s)
          .where(and(eq(s.orgId, org), eq(s.id, id)));
        return row ? ConfigMigrationBundleSchema.parse(row.bundle) : null;
      }),
    save: ({ orgId, actorId }: Actor, label: string, bundle: ConfigMigrationBundle, diff: ConfigBundleDiff) =>
      db.withOrg(orgId, async (tx) => {
        const counts = Object.fromEntries(Object.entries(diff).map(([k, items]) => [k, items.length]));
        await tx.insert(s).values({
          id: newId('cbs'),
          orgId,
          createdBy: actorId,
          appliedBy: actorId,
          label,
          bundleJson: bundle,
          diffSummaryJson: counts,
        });
        const old = tx
          .select({ id: s.id })
          .from(s)
          .where(eq(s.orgId, orgId))
          .orderBy(desc(s.createdAt), desc(s.id))
          .offset(20);
        await tx.delete(s).where(and(eq(s.orgId, orgId), inArray(s.id, old)));
      }),
  };
}
