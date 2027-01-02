import { isDeepStrictEqual } from 'node:util';
import { applyFieldRedaction } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { PLATFORM_ORG_ID, ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  ConfigMigrationBundleSchema,
  ConfigBundleRequestSchema,
  type ConfigBundleStrategy,
  type BundleSections,
  type ConfigBundleDiff,
} from '@fasrun/plugin-governance-common';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { AsyncTaskTracker, snapshotStore } from './tasks.js';
type Kind = keyof BundleSections;
type Item<K extends Kind> = NonNullable<BundleSections[K]>[number];
export interface ConfigBundleTarget {
  sections: BundleSections;
  teams: readonly string[];
  pending: NonNullable<BundleSections['securityPolicyTemplates']>;
  envTemplates: (item: Item<'envTemplates'>) => Promise<void>;
  proactiveRules: (item: Item<'proactiveRules'>) => Promise<void>;
  teamDashboardLayouts: (item: Item<'teamDashboardLayouts'>) => Promise<void>;
  publishedWorkflows: (item: Item<'publishedWorkflows'>) => Promise<void>;
  propose: (item: Item<'securityPolicyTemplates'>) => Promise<void>;
}
type Actor = { orgId: string; requestId: string; actorId: string };
interface Options {
  audit: AuditService;
  tracker?: AsyncTaskTracker;
  snapshots: Pick<ReturnType<typeof snapshotStore>, 'list'>;
  allowed: (req: FastifyRequest) => Promise<boolean>;
  target: (actor: Actor, exporting: boolean) => Promise<ConfigBundleTarget>;
  lock: (
    actor: Actor,
    run: (
      target: ConfigBundleTarget,
      store: Pick<ReturnType<typeof snapshotStore>, 'get' | 'save'>,
    ) => Promise<ConfigBundleDiff>,
  ) => Promise<ConfigBundleDiff>;
}
function invalid(): never {
  throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '迁移包格式无效、条目重复或包含不可迁移字段');
}
function portable(item: unknown) {
  const clean = applyFieldRedaction(item, ['secret_material', 'pii_email']);
  if (!isDeepStrictEqual(item, clean)) return false;
  // Do not transport literal arguments, even if their names look harmless.
  return !/(?:["](?:params|defaultOutputs)["]:\{[^}]|\$\{\{|\[REDACTED\]|[A-Za-z0-9_-]{40,}|(?:gh[pousr]_|AKIA|sk-|xox[baprs]-)[\w-]{8,}|https?:|@|-----BEGIN)/i.test(
    JSON.stringify(item),
  );
}
const keys = Object.keys(ConfigMigrationBundleSchema.shape.sections.shape) as Kind[];
export function exportBundle(
  orgId: string,
  sections: BundleSections,
): ReturnType<typeof ConfigMigrationBundleSchema.parse> {
  const safe: Record<string, unknown[]> = {};
  for (const key of keys) {
    const schema = ConfigMigrationBundleSchema.shape.sections.shape[key].unwrap().element;
    safe[key] = (sections[key] ?? []).flatMap((item) => {
      const parsed = schema.safeParse(applyFieldRedaction(item, ['secret_material', 'pii_email']));
      return parsed.success && portable(parsed.data) ? [parsed.data] : [];
    });
  }
  return ConfigMigrationBundleSchema.parse({
    schemaVersion: 1,
    sourceOrgId: orgId,
    exportedAt: new Date().toISOString(),
    sections: safe,
  });
}
function identity(item: Item<Kind>) {
  if ('category' in item && item.category === 'content_exclusion' && item.rulePayload.maxAutonomyLevel)
    return 'content_exclusion / 自主等级上限';
  return [
    'team' in item ? item.team : '',
    'category' in item ? item.category : '',
    'name' in item ? item.name : '',
    'templateVersion' in item ? item.templateVersion : '',
    'sourceSystem' in item ? item.sourceSystem : '',
  ]
    .filter(Boolean)
    .join(' / ');
}
export function planBundle(target: ConfigBundleTarget, sections: BundleSections, strategy: ConfigBundleStrategy = {}) {
  const diff: ConfigBundleDiff = { added: [], updated: [], skipped: [], requiresDualApproval: [] };
  const tasks: Array<() => Promise<void>> = [];
  const seen = new Set<string>();
  for (const key of keys)
    for (const item of sections[key] ?? []) {
      const id = identity(item),
        label = key + ' / ' + id;
      if (seen.has(label) || !portable(item)) invalid();
      seen.add(label);
      const current = target.sections[key]?.filter((v) => identity(v) === id) ?? [];
      if (
        strategy[key] === 'skip' ||
        (strategy[key] === 'only_add' && current.length > 0) ||
        current.length > 1 ||
        ('team' in item && target.teams.filter((t) => t === item.team).length !== 1) ||
        isDeepStrictEqual(current[0], item)
      ) {
        diff.skipped.push(label);
        continue;
      }
      if ('category' in item) {
        if (
          target.pending.some(
            (p) =>
              isDeepStrictEqual(p, item) ||
              (p.category === 'content_exclusion' &&
                item.category === 'content_exclusion' &&
                !!item.rulePayload.maxAutonomyLevel &&
                item.rulePayload.maxAutonomyLevel === p.rulePayload.maxAutonomyLevel),
          )
        ) {
          diff.skipped.push(label);
          continue;
        }
        diff.requiresDualApproval.push(label);
        tasks.push(() => target.propose(item));
        continue;
      }
      diff[current.length ? 'updated' : 'added'].push(label);
      if ('layout' in item) tasks.push(() => target.teamDashboardLayouts(item));
      else if ('sourceSystem' in item) tasks.push(() => target.proactiveRules(item));
      else if ('graph' in item) tasks.push(() => target.publishedWorkflows(item));
      else tasks.push(() => target.envTemplates(item));
    }
  return {
    diff,
    async apply(progress?: (percent: number) => Promise<void>) {
      let last = 0;
      for (const [i, task] of tasks.entries()) {
        const pct = 10 + Math.floor((i * 80) / tasks.length);
        if (pct >= last + 5) {
          await progress?.(pct);
          last = pct;
        }
        await task();
      }
      await progress?.(95);
    },
  };
}
export function registerConfigBundles(server: FastifyInstance, options: Options) {
  for (const op of ['export', 'import-preview', 'apply', 'snapshots', 'rollback'] as const) {
    const path = '/api/governance/v1/config-bundles/' + (op === 'rollback' ? 'snapshots/:id/rollback' : op);
    const route = op === 'snapshots' ? server.get.bind(server) : server.post.bind(server);
    route(
      path,
      {
        config: {
          fasrunAuth: {
            permission: 'authenticated',
            redactPolicies: ['secret_material'],
            scopeMode: 'organization',
            risk: {
              readOnly: op !== 'apply' && op !== 'rollback',
              destructive: op === 'rollback',
              idempotent: op !== 'export',
            },
          },
        },
      },
      async (req, reply) => {
        const p = req.fasrunPrincipal;
        if (!p || p.kind !== 'member' || p.orgId === PLATFORM_ORG_ID || p.serviceScope || !(await options.allowed(req)))
          return reply.code(403).send();
        const actor = { orgId: p.orgId, actorId: p.memberId ?? p.principalId, requestId: req.id };
        if (op === 'export') {
          const result = exportBundle(p.orgId, (await options.target(actor, true)).sections);
          await options.audit.record(actor, 'governance.config_bundle_exported', { schemaVersion: 1 });
          return result;
        }
        if (op === 'snapshots') return { items: await options.snapshots.list(actor.orgId) };
        const parsed = op === 'rollback' ? null : ConfigBundleRequestSchema.safeParse(req.body);
        if (parsed && !parsed.success) return reply.code(422).send({ code: 'invalid_bundle' });
        const input = parsed?.data;
        if (op === 'import-preview' && input)
          return planBundle(await options.target(actor, false), input.sections, input.strategy).diff;
        const rollback = op === 'rollback';
        const execute = async (progress?: (percent: number) => Promise<void>) => {
          const diff = await options.lock(actor, async (target, snapshots) => {
            const bundle = input ?? (await snapshots.get(actor.orgId, (req.params as { id: string }).id));
            if (!bundle) throw new FasrunError(ErrorCodes.NOT_FOUND, '迁移快照不存在');
            const plan = planBundle(target, bundle.sections, input?.strategy);
            const { added, updated, requiresDualApproval } = plan.diff;
            if (added.length || updated.length || requiresDualApproval.length)
              await snapshots.save(
                actor,
                rollback ? '回滚前基线' : '迁移前基线',
                exportBundle(actor.orgId, target.sections),
                plan.diff,
              );
            await plan.apply(progress);
            return plan.diff;
          });
          await options.audit.record(
            actor,
            rollback ? 'governance.config_bundle_rolled_back' : 'governance.config_bundle_applied',
            {
              ...(rollback ? { snapshotId: (req.params as { id: string }).id } : {}),
              added: diff.added.length,
              updated: diff.updated.length,
              proposed: diff.requiresDualApproval.length,
            },
          );
          return diff;
        };
        return options.tracker
          ? options.tracker.track(actor, rollback ? 'config_bundle_rollback' : 'config_bundle_apply', execute)
          : execute();
      },
    );
  }
}
