// Workbench work creation (B6), DBOS scheduled task rules, offboarding work transfer, and C1 dispatch control contracts (SF-8 T004, D-4, R-orchestration-010).
import { z } from 'zod';
import {
  WORK_CALL_MODES,
  WORK_TYPES,
  type ControlFlowVersion,
  type WorkCallMode,
  type WorkRecord,
  type WorkType,
} from './work.js';

export interface ScheduleRuleRecord {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly repo: string;
  readonly name: string;
  readonly cronExpr: string;
  readonly timezone: string;
  readonly processTemplateId: string | null;
  readonly serviceAccountId: string;
  readonly enabled: boolean;
  readonly preAuthorizedBy: string;
  readonly preAuthorizationRecordId: string;
  readonly lastTriggeredAt: string | null;
  readonly lastWorkId: string | null;
  readonly lastSkipReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

// A reference never becomes a trigger or a grant. Only modes consumed by the
// current workflow are admitted. Reject unknown overrides instead of stripping them.
export const WorkLaunchSchema = z
  .object({
    reference: z
      .object({
        kind: z.enum(['ticket', 'chat', 'schedule', 'webhook']),
        id: z.string().trim().min(1).max(128),
      })
      .strict()
      .optional(),
    branch: z.string().min(1).max(256).optional(),
    placement: z.union([z.literal('auto'), z.object({ nodeId: z.string().trim().min(1).max(128) }).strict()]),
    modelSelection: z
      .discriminatedUnion('mode', [
        z.object({ mode: z.literal('auto') }),
        z.object({ mode: z.literal('cli_default') }),
        z.object({
          mode: z.literal('explicit'),
          model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/),
          reasoningEffort: z.enum(['low', 'medium', 'high']).optional(),
        }),
      ])
      .optional()
      .default({ mode: 'auto' }),
    executor: z.literal('auto'),
    permission: z.literal('policy'),
    specLevel: z
      .enum(['standard', 'small', 'clarify', 'full'])
      .transform((value) => (value === 'full' ? ('standard' as const) : value)),
    endMode: z.enum(['open_pr', 'spec_only', 'clarify_only']),
  })
  .strict()
  .refine((l) => (l.specLevel === 'clarify') === (l.endMode === 'clarify_only'), '先澄清只能在澄清分级后结束');
export type WorkLaunch = z.input<typeof WorkLaunchSchema> & {
  specLevel: z.output<typeof WorkLaunchSchema>['specLevel'];
};
export interface WorkCreateOptions {
  allowedModels?: readonly string[];
  executorKey?: string;
  fixedModel?: string;
  processes?: {
    defaultId: string | null;
    items: {
      id: string;
      name: string;
      version: number;
      allowed: WorkLaunch['specLevel'][];
      defaultLevel: WorkLaunch['specLevel'];
    }[];
  };
  branch: string | null;
  references: {
    kind: NonNullable<WorkLaunch['reference']>['kind'];
    id: string;
    label: string;
    title: string;
    repo: string;
  }[];
  knowledge: { id: string; title: string }[];
  nodes: {
    id: string;
    name: string;
    owned: boolean;
    online: boolean;
    teamApi: boolean;
    personal: boolean;
    active: number;
    capacity: number;
  }[];
}

export const CreateWorkbenchWorkInputSchema = z.object({
  launch: WorkLaunchSchema.optional(),
  teamId: z.string().trim().min(1).max(128),
  projectId: z.string().trim().min(1).max(128),
  repo: z.string().trim().min(1).max(256),
  title: z.string().trim().min(1).max(500),
  goal: z.string().trim().max(4000).optional().default(''),
  workType: z.enum(WORK_TYPES).optional().default('feature'),
  processTemplateId: z.string().trim().min(1).max(128).nullable().optional(),
  callMode: z.enum(WORK_CALL_MODES).optional().default('team_api'),
  maxReplans: z.number().int().min(0).max(10).optional().default(3),
});

export type CreateWorkbenchWorkPayload = z.infer<typeof CreateWorkbenchWorkInputSchema>;

export interface CreateWorkbenchWorkResult {
  readonly work: WorkRecord;
  readonly frontControlFlow: ControlFlowVersion;
  readonly authorizationRecordId: string;
  readonly workType: WorkType;
  readonly callMode: WorkCallMode;
  readonly deduplicated?: boolean | undefined;
}

export const CreateScheduleRuleInputSchema = z.object({
  teamId: z.string().trim().min(1).max(128),
  projectId: z.string().trim().min(1).max(128),
  repo: z.string().trim().min(1).max(256),
  name: z.string().trim().min(1).max(200),
  cronExpr: z.string().trim().min(5).max(100),
  timezone: z.string().trim().min(1).max(80).optional().default('Asia/Shanghai'),
  processTemplateId: z.string().trim().min(1).max(128).nullable().optional(),
  serviceAccountId: z.string().trim().min(1).max(128),
  enabled: z.boolean().optional().default(true),
});

export type CreateScheduleRulePayload = z.infer<typeof CreateScheduleRuleInputSchema>;

export const UpdateScheduleRuleInputSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  cronExpr: z.string().trim().min(5).max(100).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  processTemplateId: z.string().trim().min(1).max(128).nullable().optional(),
  serviceAccountId: z.string().trim().min(1).max(128).optional(),
  enabled: z.boolean().optional(),
});

export type UpdateScheduleRulePayload = z.infer<typeof UpdateScheduleRuleInputSchema>;

export type ScheduleTriggerOutcome =
  | {
      readonly status: 'triggered';
      readonly rule: ScheduleRuleRecord;
      readonly work: WorkRecord;
      readonly frontControlFlow: ControlFlowVersion;
      readonly callMode: 'team_api';
    }
  | {
      readonly status: 'skipped_disabled' | 'skipped_previous_active' | 'paused_by_pending_limit';
      readonly rule: ScheduleRuleRecord;
      readonly reason: string;
      readonly activeWorkId?: string;
    };

export const TransferWorkInputSchema = z.object({
  action: z.enum(['transfer', 'cancel']).default('transfer'),
  newTriggerMemberId: z.string().trim().min(1).max(128).optional(),
  reason: z.string().trim().max(500).optional(),
});

export type TransferWorkPayload = z.infer<typeof TransferWorkInputSchema>;

export interface TransferWorkResult {
  readonly action: 'transfer' | 'cancel';
  readonly work: WorkRecord;
  readonly previousTriggerMemberId: string;
  readonly newAuthorizationRecordId?: string;
}

export const DispatchReorderInputSchema = z.object({
  orderedWorkIds: z.array(z.string().trim().min(1).max(128)).min(1).max(200),
  reason: z.string().trim().max(500).optional(),
});

export type DispatchReorderPayload = z.infer<typeof DispatchReorderInputSchema>;

export interface DispatchReorderResult {
  readonly reordered: readonly { readonly workId: string; readonly dispatchPriority: number }[];
}

export const DispatchBudgetReleaseInputSchema = z.object({
  releaseId: z.string().trim().min(1).max(128),
  decision: z.enum(['approved', 'rejected']),
  reason: z.string().trim().max(500).optional(),
});

export type DispatchBudgetReleasePayload = z.infer<typeof DispatchBudgetReleaseInputSchema>;

export interface DispatchBudgetReleaseResult {
  readonly releaseId: string;
  readonly workId: string;
  readonly executionId: string;
  readonly decision: 'approved' | 'rejected';
  readonly dispatched: boolean;
}
