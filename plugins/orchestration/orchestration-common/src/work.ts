import type { AutopilotWorkSummary } from '@fasrun/plugin-workflow-common';
// Work, control-flow version, step run, data object, and two-phase orchestration contracts (SF-5 T011, D-12).
import type { DataLabels } from '@fasrun/contracts-core';
import type { PlanDocument, PlanPhase, PlanStepKind } from './plan.js';

export const WORK_TYPES = ['feature', 'bug', 'maintenance', 'exploration'] as const;
export type WorkType = (typeof WORK_TYPES)[number];

export const WORK_SOURCES = ['external_ticket', 'workbench', 'scheduled', 'drift_remediation', 'proactive'] as const;
export type WorkSource = (typeof WORK_SOURCES)[number];

export const WORK_CALL_MODES = ['personal_subscription', 'team_api'] as const;
export type WorkCallMode = (typeof WORK_CALL_MODES)[number];

export const TRIAGE_CONFIDENCE_LEVELS = ['high', 'medium', 'low'] as const;
export type TriageConfidenceLevel = (typeof TRIAGE_CONFIDENCE_LEVELS)[number];

export const WORK_SORT_MODES = ['priority', 'confidence'] as const;
export type WorkSortMode = (typeof WORK_SORT_MODES)[number];

export interface WorkListOptions {
  readonly waitingForChange?: { repo: string; changeDir: string };
  readonly sort?: WorkSortMode | undefined;
  readonly teamId?: string | null | undefined;
  readonly visibleTeamIds?: readonly string[] | undefined;
  readonly limit?: number;
  readonly memberId?: string | undefined;
  readonly after?: { r: number; p: number; t: string; id: string } | undefined;
  readonly q?: string | undefined;
  readonly relatedWorkIds?: readonly string[] | undefined;
}

export type WorkStatus =
  | 'pending'
  | 'front_running'
  | 'waiting_human_gate'
  | 'executing'
  | 'needs_human'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type ControlFlowSource = 'workflow' | 'planner' | 'cache';

export type StepRunStatus = 'pending' | 'running' | 'waiting_gate' | 'completed' | 'failed' | 'blocked' | 'skipped';

export type DiscussionLinkRole = 'primary' | 'context';

export interface PendingHumanItem {
  readonly id: string;
  readonly kind:
    'late_message' | 'replan_limit' | 'agent_replan_request' | 'gate_escalation' | 'work_transfer' | 'clarification';
  readonly assigneeMemberId: string;
  readonly summary: string;
  readonly dataRef?: string;
  readonly createdAt: string;
}

export interface WorkRecord {
  readonly autopilotSummary?: AutopilotWorkSummary;
  readonly workSeq: number;
  readonly workKey: string;
  readonly id: string;
  readonly orgId: string;
  readonly projectId: string;
  readonly sourceEventKey: string;
  readonly title: string;
  readonly description?: string;
  readonly workType?: WorkType;
  readonly source?: WorkSource;
  readonly callMode?: WorkCallMode;
  readonly teamId?: string | null;
  readonly repo?: string | null;
  readonly processTemplateId?: string | null;
  readonly scheduleRuleId?: string | null;
  readonly dispatchPriority?: number;
  readonly triageConfidence?: TriageConfidenceLevel | null;
  readonly triageConfidenceReason?: string | null;
  readonly status: WorkStatus;
  readonly phase: PlanPhase;
  readonly triggerMemberId: string;
  readonly authorizationRecordId: string;
  readonly currentCfvId: string | null;
  readonly replanCount: number;
  readonly maxReplans: number;
  readonly pendingHumanItems: readonly PendingHumanItem[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface WorkDiscussionLink {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly discussionId: string;
  readonly role: DiscussionLinkRole;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface ControlFlowVersion {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly phase: PlanPhase;
  readonly versionNumber: number;
  readonly source: ControlFlowSource;
  readonly planDocument: PlanDocument;
  readonly validationOk: boolean;
  readonly validationIssues: readonly Record<string, unknown>[];
  readonly structureSignature: string;
  readonly changeReason: string;
  readonly createdAt: string;
  readonly createdBy: string;
}

export interface StepRunRecord {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly cfvId: string;
  readonly stepId: string;
  readonly stepKind: PlanStepKind;
  readonly catalogKey: string;
  readonly catalogVersion: string;
  readonly definitionHash: string;
  readonly idempotencyKey: string;
  readonly status: StepRunStatus;
  readonly inputRefs: Readonly<Record<string, string>>;
  readonly outputRefs: Readonly<Record<string, string>>;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly deadlineAt: string | null;
  readonly reminderSentAt: string | null;
  readonly escalatedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface OrchestrationDataObject {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string | null;
  readonly dataRef: string;
  readonly storageKey: string;
  readonly sourceLabel: string;
  readonly trust: DataLabels['trust'];
  readonly isExcluded: boolean;
  readonly readScope: readonly string[];
  readonly sizeBytes: number;
  readonly createdAt: string;
  readonly createdBy: string;
}

export interface HistoricalDesignReference {
  readonly changeId: string;
  readonly archivedDate: string;
  readonly archivePath: string;
  readonly capabilities: readonly string[];
  readonly dataRef: string;
  readonly trust: 'trusted_reference';
  readonly readOnly: true;
  readonly mandatoryConstraint: false;
  readonly summary: string;
  readonly designItems: readonly {
    readonly designId: string;
    readonly title: string;
    readonly summary: string;
  }[];
}

/** Trusted-only input structure passed to the execution-phase planner (physically excludes all untrusted data, D-12). */
export interface TrustedPlannerContext {
  readonly workId: string;
  readonly orgId: string;
  readonly workflowVersion: string;
  readonly confirmedSpecs: readonly {
    readonly layer: string;
    readonly dataRef: string;
    readonly trust: 'confirmed';
    readonly content: string;
  }[];
  /** Archived historical design references loaded by capability domain (human-confirmed reference only, never mandatory constraint, R-spec-010). */
  readonly historicalDesignRefs?: readonly HistoricalDesignReference[] | undefined;
  readonly authorization: {
    readonly recordId: string;
    readonly policyVersion: string;
    readonly grantedPermissions: readonly string[];
    readonly receiveScope: readonly string[];
  };
  readonly envTemplateVersion: string;
  readonly fasfilePolicy?: Readonly<Record<string, unknown>>;
  readonly trustedInstructions: readonly {
    readonly memberId: string;
    readonly instruction: string;
    readonly recordedAt: string;
  }[];
}

export type LateMessageDisposition =
  | { readonly action: 'forwarded_to_agent_step'; readonly targetStepId: string; readonly dataRef: string }
  | {
      readonly action: 'queued_for_trigger';
      readonly workId: string;
      readonly triggerMemberId: string;
      readonly itemId: string;
      readonly dataRef: string;
    };

export interface PlanCacheEntry {
  readonly id: string;
  readonly orgId: string;
  readonly workflowVersion: string;
  readonly specStructureHash: string;
  readonly envTemplateVersion: string;
  readonly policyVersion: string;
  readonly structureSignature: string;
  readonly planTemplate: PlanDocument;
  readonly hitCount: number;
  readonly lastHitAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}
