// Shared contracts for proactive work rules, three-tier reception mode (off/observe/auto),
// and observation triage closure (SF-9 T003, D-3, R-orchestration-011, TC-ORCHESTRATION-011).
import { z } from 'zod';
import { WORK_TYPES, type WorkRecord } from './work.js';

export const PROACTIVE_MODES = ['off', 'observe', 'auto'] as const;
export type ProactiveMode = (typeof PROACTIVE_MODES)[number];

export const PROACTIVE_MODE_RANK: Readonly<Record<ProactiveMode, number>> = {
  off: 0,
  observe: 1,
  auto: 2,
};

export const PROACTIVE_SCOPE_TYPES = ['organization', 'team'] as const;
export type ProactiveScopeType = (typeof PROACTIVE_SCOPE_TYPES)[number];

export const PROACTIVE_OBSERVATION_STATUSES = ['pending', 'converted', 'ignored'] as const;
export type ProactiveObservationStatus = (typeof PROACTIVE_OBSERVATION_STATUSES)[number];

export const PROACTIVE_CONFIDENCE_LEVELS = ['high', 'medium', 'low'] as const;
export type ProactiveConfidence = (typeof PROACTIVE_CONFIDENCE_LEVELS)[number];

export const UpsertProactivePolicyInputSchema = z
  .object({
    scopeType: z.enum(PROACTIVE_SCOPE_TYPES),
    scopeRefId: z.string().min(1).max(128),
    mode: z.enum(PROACTIVE_MODES),
    orgAdminConfirmed: z.boolean().optional(),
    confirmReason: z.string().max(500).optional(),
  })
  .strict();

export type UpsertProactivePolicyPayload = z.infer<typeof UpsertProactivePolicyInputSchema>;

export const CreateProactiveRuleInputSchema = z
  .object({
    teamId: z.string().min(1).max(128),
    projectId: z.string().min(1).max(128),
    name: z.string().min(1).max(200),
    sourceSystem: z.string().min(1).max(80),
    repoPattern: z.string().min(1).max(256).default('*'),
    matchLabels: z.array(z.string().min(1).max(100)).default([]),
    matchFields: z.record(z.string().min(1), z.string().min(1)).default({}),
    processTemplateId: z.string().min(1).max(128).optional(),
    priority: z.number().int().min(0).max(1000).default(100),
    enabled: z.boolean().default(true),
  })
  .strict();

export type CreateProactiveRulePayload = z.infer<typeof CreateProactiveRuleInputSchema>;

export const UpdateProactiveRuleInputSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    repoPattern: z.string().min(1).max(256).optional(),
    matchLabels: z.array(z.string().min(1).max(100)).optional(),
    matchFields: z.record(z.string().min(1), z.string().min(1)).optional(),
    processTemplateId: z.string().min(1).max(128).nullable().optional(),
    priority: z.number().int().min(0).max(1000).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

export type UpdateProactiveRulePayload = z.infer<typeof UpdateProactiveRuleInputSchema>;

export const EvaluateProactiveEventInputSchema = z
  .object({
    teamId: z.string().min(1).max(128),
    projectId: z.string().min(1).max(128).optional(),
    sourceSystem: z.string().min(1).max(80),
    externalEventId: z.string().min(1).max(200),
    repo: z.string().min(1).max(256),
    title: z.string().min(1).max(500),
    labels: z.array(z.string()).default([]),
    fields: z.record(z.string(), z.string()).default({}),
    confidence: z.enum(PROACTIVE_CONFIDENCE_LEVELS).default('medium'),
    simulate: z.boolean().optional(),
  })
  .strict();

export type EvaluateProactiveEventPayload = z.infer<typeof EvaluateProactiveEventInputSchema> & {
  /** Trusted internal callers only. Never accepted by the strict HTTP schema. */
  readonly explicitRequesterId?: string;
};

export const ConvertProactiveObservationInputSchema = z
  .object({
    workType: z.enum(WORK_TYPES).default('feature'),
    processTemplateId: z.string().min(1).max(128).optional(),
    note: z.string().max(500).optional(),
  })
  .strict();

export type ConvertProactiveObservationPayload = z.infer<typeof ConvertProactiveObservationInputSchema>;

export const IgnoreProactiveObservationInputSchema = z
  .object({
    reason: z.string().min(1).max(500),
  })
  .strict();

export type IgnoreProactiveObservationPayload = z.infer<typeof IgnoreProactiveObservationInputSchema>;

export interface ProactivePolicyRecord {
  readonly id: string;
  readonly orgId: string;
  readonly scopeType: ProactiveScopeType;
  readonly scopeRefId: string;
  readonly mode: ProactiveMode;
  readonly orgAdminConfirmedBy: string | null;
  readonly orgAdminConfirmedAt: string | null;
  readonly auditRequestId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface ProactiveRuleRecord {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly name: string;
  readonly sourceSystem: string;
  readonly repoPattern: string;
  readonly matchLabels: readonly string[];
  readonly matchFields: Readonly<Record<string, string>>;
  readonly processTemplateId: string | null;
  readonly priority: number;
  readonly enabled: boolean;
  readonly preAuthorizedBy: string;
  readonly preAuthorizationRecordId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface ProactiveObservationRecord {
  readonly observationCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly ruleId: string;
  readonly ruleName: string;
  readonly sourceSystem: string;
  readonly externalEventId: string;
  readonly repo: string;
  readonly title: string;
  readonly predictedProcessTemplateId: string | null;
  readonly confidence: ProactiveConfidence;
  readonly status: ProactiveObservationStatus;
  readonly decidedBy: string | null;
  readonly decidedAt: string | null;
  readonly decisionReason: string | null;
  readonly convertedWorkKey?: string;
  readonly convertedWorkId: string | null;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export function proactiveMetrics(items: readonly ProactiveObservationRecord[], now = Date.now()) {
  const recent = items.filter((o) => Date.parse(o.createdAt) >= now - 7 * 86400000);
  const converted = recent.filter((o) => o.status === 'converted');
  const manual = converted.filter((o) => o.decidedBy !== 'system:proactive').length;
  const ignored = recent.filter((o) => o.status === 'ignored').length;
  const ruleHits: Record<string, number> = {};
  for (const o of recent) ruleHits[o.ruleId] = (ruleHits[o.ruleId] ?? 0) + 1;
  return {
    hits: recent.length,
    pending: items.filter((o) => o.status === 'pending').length,
    converted: converted.length,
    manual,
    ignored,
    adoptionRate: manual + ignored ? Math.round((100 * manual) / (manual + ignored)) : null,
    ruleHits,
  };
}
export interface ProactiveOrganizationSummary {
  ceiling: ProactiveMode;
  confirmedBy: string | null;
  confirmedAt: string | null;
  teams: (ReturnType<typeof proactiveMetrics> & {
    teamId: string;
    name: string;
    mode: ProactiveMode;
    effectiveMode: ProactiveMode;
    enabledRules: number;
    pendingCount: number;
    maxPendingDecisions: number;
  })[];
}

export type ProactiveEventEvaluationResult =
  | { decision: 'simulated'; matchedRuleId: string; effectiveMode: ProactiveMode; ruleName: string }
  | {
      readonly decision: 'explicit_request_accepted';
      readonly work: WorkRecord;
      readonly authorizationRecordId: string;
    }
  | {
      readonly decision: 'unmatched';
      readonly reason: string;
    }
  | {
      readonly decision: 'ignored_mode_off';
      readonly matchedRuleId: string;
      readonly effectiveMode: 'off';
    }
  | {
      readonly decision: 'observed';
      readonly matchedRuleId: string;
      readonly effectiveMode: 'observe';
      readonly observation: ProactiveObservationRecord;
    }
  | {
      readonly decision: 'paused_by_pending_limit';
      readonly matchedRuleId: string;
      readonly effectiveMode: 'auto';
      readonly pendingCount: number;
      readonly maxPendingDecisions: number;
      readonly reason: string;
    }
  | {
      readonly decision: 'auto_work_created';
      readonly matchedRuleId: string;
      readonly effectiveMode: 'auto';
      readonly work: WorkRecord;
      readonly authorizationRecordId: string;
    };

export interface ConvertProactiveObservationResult {
  readonly observation: ProactiveObservationRecord;
  readonly work: WorkRecord;
  readonly authorizationRecordId: string;
}
