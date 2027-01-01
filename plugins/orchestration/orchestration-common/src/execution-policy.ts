import {
  AutopilotPolicyOverridesSchema,
  AutopilotPolicyCeilingSchema,
  type AutopilotPolicyCeiling,
} from '@fasrun/plugin-workflow-common';
import { z } from 'zod';
const autopilotPolicy = AutopilotPolicyOverridesSchema.optional();

const positive = z.number().int().min(1).max(2147483647);
const teamFields = z
  .object({
    autopilot: autopilotPolicy,
    teamMaxConcurrency: positive.nullable(),
    defaultEnvTemplateId: z.string().nullable(),
    defaultPriority: z.enum(['P1', 'P2', 'P3']),
    budgetDowngradeExemptP1: z.boolean(),
    l1EscalationMinutes: z.number().int().min(5).max(1440),
    l2EscalationMinutes: z.number().int().min(5).max(2880),
    preferredNodeLabels: z
      .array(
        z
          .string()
          .trim()
          .regex(/^[\p{L}\p{N}_.:-]{1,64}$/u),
      )
      .max(32)
      .refine((labels) => new Set(labels).size === labels.length),
  })
  .strict();
export const TeamExecutionPolicySchema = teamFields
  .extend({ defaultEnvTemplateId: teamFields.shape.defaultEnvTemplateId.default(null) })
  .refine((p) => p.l2EscalationMinutes > p.l1EscalationMinutes, 'L2 升级宽限必须大于 L1');
export const UpdateTeamExecutionPolicySchema = teamFields
  .partial()
  .extend({ maxPendingDecisions: positive.optional() })
  .strict();
export type TeamExecutionPolicy = z.infer<typeof TeamExecutionPolicySchema>;
export const DEFAULT_TEAM_EXECUTION_POLICY: TeamExecutionPolicy = {
  teamMaxConcurrency: null,
  defaultEnvTemplateId: null,
  defaultPriority: 'P2',
  budgetDowngradeExemptP1: true,
  l1EscalationMinutes: 30,
  l2EscalationMinutes: 60,
  preferredNodeLabels: [],
};
export interface TeamExecutionPolicyResponse {
  hasHiddenBudgetOverride?: boolean;
  autopilotOverrides?: TeamExecutionPolicy['autopilot'];
  clampedFields?: string[];
  policy: TeamExecutionPolicy & { inheritsTeamMaxConcurrency: boolean; effectiveTeamMaxConcurrency: number };
  pendingDecisionLimit: { maxPendingDecisions: number; memberCount: number; defaultMaxPendingDecisions: number };
  orgBaseline: OrgExecutionBaseline & {
    envTemplates: { id: string; templateCode?: string; name: string; version: number; executorChain: string[] }[];
  };
  canEditPendingLimit: boolean;
  effective?: {
    l1EscalationMinutes: number;
    l2EscalationMinutes: number;
    budgetDowngradeExemptP1: boolean;
    maxPendingDecisions: number;
  };
  canEdit: boolean;
}

export function teamBudgetAction(
  policy: Pick<TeamExecutionPolicy, 'defaultPriority' | 'budgetDowngradeExemptP1'> | undefined,
  spendUsd: number,
  limitUsd: number,
  org: Pick<
    OrganizationExecutionPolicy,
    'budgetDowngradeThresholdPct' | 'allowP1BudgetExempt'
  > = DEFAULT_ORGANIZATION_EXECUTION_POLICY,
) {
  if (limitUsd <= 0 || spendUsd * 100 < limitUsd * org.budgetDowngradeThresholdPct) return 'normal';
  return org.allowP1BudgetExempt && policy?.defaultPriority === 'P1' && policy.budgetDowngradeExemptP1
    ? 'approval'
    : 'downgrade';
}

const version = z
  .string()
  .max(128)
  .regex(
    /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/,
    '节点版本必须符合 semver 格式',
  )
  .refine((value) => {
    const [core, ...pre] = value.split('+')[0]!.split('-');
    return (
      core!
        .replace(/^v/, '')
        .split('.')
        .every((n) => Number.isSafeInteger(Number(n))) &&
      !pre
        .join('-')
        .split('.')
        .some((n) => /^0\d+$/.test(n))
    );
  }, '节点版本必须符合 semver 格式')
  .nullable();
const orgFields = z.object({
  autopilot: autopilotPolicy,
  orgMaxConcurrency: positive.max(500),
  defaultTeamMaxConcurrency: positive.max(500),
  budgetDowngradeThresholdPct: z.number().int().min(50).max(100),
  allowP1BudgetExempt: z.boolean(),
  defaultL1EscalationMinutes: teamFields.shape.l1EscalationMinutes,
  maxL1EscalationMinutes: teamFields.shape.l1EscalationMinutes,
  defaultL2EscalationMinutes: teamFields.shape.l2EscalationMinutes,
  maxL2EscalationMinutes: teamFields.shape.l2EscalationMinutes,
  maxPendingDecisionsCap: positive.nullable(),
  minNodeVersion: version,
  maxNodeVersion: version,
  recommendedNodeVersion: version,
  traceRetentionDays: z.number().int().min(7).max(365),
});
export const OrganizationExecutionPolicySchema = orgFields
  .strict()
  .refine((p) => p.defaultTeamMaxConcurrency <= p.orgMaxConcurrency, '默认团队并发不得超过组织总并发')
  .refine(
    (p) =>
      p.defaultL1EscalationMinutes <= p.maxL1EscalationMinutes &&
      p.defaultL2EscalationMinutes <= p.maxL2EscalationMinutes,
    '升级默认值不得超过对应上限',
  )
  .refine(
    (p) =>
      p.defaultL1EscalationMinutes < p.defaultL2EscalationMinutes &&
      p.maxL1EscalationMinutes < p.maxL2EscalationMinutes,
    'L2 默认值和上限必须分别大于 L1 默认值和上限',
  );
export const UpdateOrganizationExecutionPolicySchema = orgFields.partial().strict();
export type OrganizationExecutionPolicy = z.infer<typeof orgFields>;
export const DEFAULT_ORGANIZATION_EXECUTION_POLICY: OrganizationExecutionPolicy = {
  orgMaxConcurrency: 16,
  defaultTeamMaxConcurrency: 4,
  budgetDowngradeThresholdPct: 95,
  allowP1BudgetExempt: true,
  defaultL1EscalationMinutes: 30,
  maxL1EscalationMinutes: 240,
  defaultL2EscalationMinutes: 60,
  maxL2EscalationMinutes: 1440,
  maxPendingDecisionsCap: null,
  minNodeVersion: null,
  recommendedNodeVersion: null,
  maxNodeVersion: null,
  traceRetentionDays: 30,
};
export type VersionBaseline = {
  minSupportedVersion: string;
  recommendedVersion?: string;
  maxSupportedVersion?: string;
};
export type OrgExecutionBaseline = Omit<
  OrganizationExecutionPolicy,
  'minNodeVersion' | 'recommendedNodeVersion' | 'maxNodeVersion'
> & { nodeVersionPolicy: VersionBaseline };
export interface OrganizationExecutionPolicyResponse {
  policy: OrganizationExecutionPolicy;
  platformBaseline: {
    platformMaxConcurrency: number;
    defaultConcurrency?: Pick<OrganizationExecutionPolicy, 'orgMaxConcurrency' | 'defaultTeamMaxConcurrency'>;
    nodeVersionPolicy: VersionBaseline;
  };
  canEdit: boolean;
}
export function effectiveTeamEscalations(
  p: Pick<TeamExecutionPolicy, 'l1EscalationMinutes' | 'l2EscalationMinutes'> | undefined,
  org: OrgExecutionBaseline,
) {
  const l1EscalationMinutes = Math.min(
    p?.l1EscalationMinutes ?? org.defaultL1EscalationMinutes,
    org.maxL1EscalationMinutes,
  );
  return {
    l1EscalationMinutes,
    l2EscalationMinutes: Math.max(
      l1EscalationMinutes + 1,
      Math.min(p?.l2EscalationMinutes ?? org.defaultL2EscalationMinutes, org.maxL2EscalationMinutes),
    ),
  };
}

type Overrides = TeamExecutionPolicy['autopilot'];
export function resolveAutopilotPolicy(org?: Overrides, team?: Overrides) {
  const base = AutopilotPolicyCeilingSchema.parse(org ?? {});
  const overrides = Object.fromEntries(Object.entries(team ?? {}).filter(([, v]) => v !== undefined));
  const requested = AutopilotPolicyCeilingSchema.parse({ ...base, ...overrides });
  const autopilot: AutopilotPolicyCeiling = {
    ...requested,
    enabled: base.enabled && requested.enabled,
    forceFreezeEvalFiles: base.forceFreezeEvalFiles || requested.forceFreezeEvalFiles,
    requireIndependentReview: base.requireIndependentReview || requested.requireIndependentReview,
  };
  for (const k of [
    'maxIterationsCap',
    'maxParallelBranchesCap',
    'maxRunCostUsdCap',
    'maxPerIterationTimeoutSecCap',
  ] as const)
    autopilot[k] = Math.min(base[k], requested[k]);
  const clampedFields = (Object.keys(autopilot) as (keyof AutopilotPolicyCeiling)[])
    .filter((k) => requested[k] !== autopilot[k])
    .map((k) => 'autopilot.' + k);
  return { autopilot, clampedFields };
}
