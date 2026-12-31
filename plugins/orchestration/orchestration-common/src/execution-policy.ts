import { z } from 'zod';

const positive = z.number().int().min(1).max(2147483647);
export const TeamExecutionPolicySchema = z
  .object({
    teamMaxConcurrency: positive.nullable(),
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
export const UpdateTeamExecutionPolicySchema = TeamExecutionPolicySchema.partial()
  .extend({ maxPendingDecisions: positive.optional() })
  .strict();
export type TeamExecutionPolicy = z.infer<typeof TeamExecutionPolicySchema>;
export const DEFAULT_TEAM_EXECUTION_POLICY: TeamExecutionPolicy = {
  teamMaxConcurrency: null,
  defaultPriority: 'P2',
  budgetDowngradeExemptP1: true,
  l1EscalationMinutes: 30,
  l2EscalationMinutes: 60,
  preferredNodeLabels: [],
};
export interface TeamExecutionPolicyResponse {
  policy: TeamExecutionPolicy & { inheritsTeamMaxConcurrency: boolean; effectiveTeamMaxConcurrency: number };
  pendingDecisionLimit: { maxPendingDecisions: number; memberCount: number; defaultMaxPendingDecisions: number };
  orgBaseline: {
    orgMaxConcurrency: number;
    defaultTeamMaxConcurrency: number;
    nodeVersionPolicy: {
      minSupportedVersion: string;
      recommendedVersion?: string;
      maxSupportedVersion?: string | null;
    };
  };
  canEdit: boolean;
}

export function teamBudgetAction(
  policy: Pick<TeamExecutionPolicy, 'defaultPriority' | 'budgetDowngradeExemptP1'> | undefined,
  spendUsd: number,
  limitUsd: number,
) {
  if (limitUsd <= 0 || spendUsd < limitUsd * 0.95) return 'normal';
  return policy?.defaultPriority === 'P1' && policy.budgetDowngradeExemptP1 ? 'approval' : 'downgrade';
}
