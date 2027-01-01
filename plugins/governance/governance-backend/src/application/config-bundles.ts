import { isDeepStrictEqual } from 'node:util';
import { applyFieldRedaction } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { PLATFORM_ORG_ID, ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  ConfigMigrationBundleSchema,
  type BundleSections,
  type ConfigBundleDiff,
} from '@fasrun/plugin-governance-common';
import type { FastifyInstance, FastifyRequest } from 'fastify';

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
  allowed: (req: FastifyRequest) => Promise<boolean>;
  target: (actor: Actor, exporting: boolean) => Promise<ConfigBundleTarget>;
  lock: (actor: Actor, run: (target: ConfigBundleTarget) => Promise<ConfigBundleDiff>) => Promise<ConfigBundleDiff>;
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
export function planBundle(target: ConfigBundleTarget, sections: BundleSections) {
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
    async apply() {
      for (const task of tasks) await task();
    },
  };
}
export function registerConfigBundles(server: FastifyInstance, options: Options) {
  for (const op of ['export', 'import-preview', 'apply'] as const) {
    server.post(
      '/api/governance/v1/config-bundles/' + op,
      {
        config: {
          fasrunAuth: {
            permission: 'authenticated',
            redactPolicies: ['secret_material'],
            scopeMode: 'organization',
            risk: { readOnly: op !== 'apply', destructive: false, idempotent: op !== 'export' },
          },
        },
      },
      async (req, reply) => {
        const p = req.fasrunPrincipal;
        if (!p || p.orgId === PLATFORM_ORG_ID || p.serviceScope || !(await options.allowed(req)))
          return reply.code(403).send();
        const actor = { orgId: p.orgId, actorId: p.memberId ?? p.principalId, requestId: req.id };
        if (op === 'export') {
          const result = exportBundle(p.orgId, (await options.target(actor, true)).sections);
          await options.audit.record(actor, 'governance.config_bundle_exported', { schemaVersion: 1 });
          return result;
        }
        const parsed = ConfigMigrationBundleSchema.safeParse(req.body);
        if (!parsed.success) return reply.code(422).send({ code: 'invalid_bundle' });
        const { sections } = parsed.data;
        if (op === 'import-preview') return planBundle(await options.target(actor, false), sections).diff;
        return options.lock(actor, async (target) => {
          const plan = planBundle(target, sections);
          await plan.apply();
          await options.audit.record(actor, 'governance.config_bundle_applied', {
            added: plan.diff.added.length,
            updated: plan.diff.updated.length,
            proposed: plan.diff.requiresDualApproval.length,
          });
          return plan.diff;
        });
      },
    );
  }
}
