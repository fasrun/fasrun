import type { AutopilotWorkSummary } from '@fasrun/plugin-workflow-common';
import type { TicketReference } from '@fasrun/ui';
// View models & interactive state contracts for @fasrun/plugin-orchestration-web (SF-7 T009, D-8, TC-UI-003, TC-UI-004).
import type { ExecutionStatusCode, WorkStatusCode } from '@fasrun/ui';

export type ModelCallMode = 'personal_subscription' | 'team_api';

export interface SpecPrItem {
  readonly id: string;
  readonly layer: 'requirements' | 'design' | 'tasks';
  readonly layerLabel: string;
  readonly prNumber: number;
  readonly title: string;
  readonly prUrl: string;
  readonly reviewers: readonly string[];
  readonly confirmationStatus: 'approved' | 'changes_requested' | 'pending_review';
  readonly syncedFromPrAt: string;
}

export interface ControlFlowDataRef {
  readonly refId: string;
  readonly kind: 'spec_delta' | 'diff_summary' | 'test_report' | 'ticket_meta';
  readonly label: string;
  readonly requiredPermission: string;
  readonly previewSummary: string;
}

export interface ControlFlowStep {
  readonly stepId: string;
  readonly name: string;
  readonly executorKind: 'system' | 'agent' | 'human_gate';
  readonly dependsOn: readonly string[];
  readonly status: 'completed' | 'running' | 'waiting' | 'pending' | 'failed';
  readonly waitingRole?: string;
  readonly agentDataScope?: string;
  readonly validationResult: string;
  readonly workflowSource: string;
  readonly workflowVersion: string;
  readonly cacheHit: boolean;
  readonly dataRefs: readonly ControlFlowDataRef[];
}

export interface ReviewPrItem {
  readonly reviewDecision?: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null;
  readonly mergeStateStatus?: string | null;
  readonly autoMergeOnExternalApproval?: boolean;
  readonly soloSelfHosting?: boolean;
  readonly gateBlocker?: string | null;
  readonly approvalHint?: string;

  readonly mergedAt?: string | null;
  readonly mergeMethod?: string | null;
  readonly headBranch?: string;
  readonly baseBranch?: string;
  readonly ready?: boolean;
  readonly aiReviewSummary?: string;
  readonly commitSha?: string;
  readonly reviewers?: { login: string; state: string }[];
  readonly id: string;
  readonly order: number;
  readonly prNumber: number;
  readonly title: string;
  readonly repository: string;
  readonly prUrl: string;
  readonly dependsOnPrNumber?: number;
  readonly status:
    'merged' | 'approved' | 'pending_review' | 'changes_requested' | 'closed' | 'auto_released' | 'merge_queued';
  readonly mergeQueued?: boolean;
  readonly mergeQueuePosition?: number | null;
  readonly triggerMemberName: string;
  readonly independentReviewers: readonly string[];
  readonly mergeApprover: string;
  readonly riskScore: number;
  readonly riskLevel: 'low' | 'medium' | 'high';
  readonly deterministicFloor?: number;
  readonly aiReviewDelta?: number;
  readonly aiBlockingIssuesCount?: number;
  readonly fasfileReviewRulesApplied?: readonly string[];
  readonly riskSignals: readonly {
    readonly name: string;
    readonly value: string;
    readonly level: 'ok' | 'warn' | 'risk';
  }[];
  readonly autoMergeRule?: {
    readonly ruleName: string;
    readonly ruleVersion: string;
    readonly decision: 'auto_eligible' | 'requires_human_approval';
    readonly maxRiskThreshold?: number;
    readonly guardReason?: string;
  };
  readonly externalChecks: readonly {
    readonly name: string;
    readonly status: 'passed' | 'warn' | 'running' | 'failed';
    readonly detailsUrl?: string;
    readonly summary?: string;
  }[];
  readonly executionScopeCheck: {
    readonly passed: boolean;
    readonly changedFilesCount: number;
    readonly outOfScopeFilesCount: number;
    readonly summary: string;
  };
}

export interface ExecutionStepLogItem {
  readonly id: string;
  readonly timestamp: string;
  readonly level: 'info' | 'warn' | 'error';
  readonly stepName: string;
  readonly message: string;
}

export interface ExecutionStepProgress {
  readonly stepId: string;
  readonly name: string;
  readonly status: 'completed' | 'running' | 'waiting_input' | 'failed' | 'cancelled' | 'queued';
  readonly durationMs?: number;
}

export interface ExecutionDetailModel {
  readonly id: string;
  readonly code: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly workId: string;
  readonly workKey: string;
  readonly workTitle: string;
  readonly status: ExecutionStatusCode;
  readonly agentDisplayName: string;
  readonly actingForMemberName: string;
  readonly nodeHostname: string;
  readonly callMode: ModelCallMode;
  readonly costCents?: number;
  readonly tokenUsageSummary: string;
  readonly durationMs: number;
  readonly startedAt: string;
  readonly traceId: string;
  readonly waitingQuestion?: {
    readonly gateId: string;
    readonly prompt: string;
    readonly recommendedOptionLabel?: string;
    readonly ticketReplySupported: boolean;
  };
  readonly failureReason?: string;
  readonly cancelReason?: string;
  readonly steps: readonly ExecutionStepProgress[];
  readonly logs: readonly ExecutionStepLogItem[];
}

export interface WorkLightweightFeedback {
  readonly rating: 'satisfied' | 'unsatisfied';
  readonly comment?: string | null;
  readonly submittedBy: string;
  readonly submittedAt: string;
}

export interface GateProgress {
  nextTaskId?: string;
  gateKind?: 'waiting_input' | 'spec_review' | 'merge_approval' | 'acceptance' | 'needs_human';
  mergeQueued?: boolean;
  mergeQueuePosition?: number | null;
}

export interface DetailedWorkModel extends TicketReference {
  readonly autopilotSummary?: AutopilotWorkSummary;
  nodeCode?: string | null;
  readonly phase?: string;
  readonly latestExecutionCode?: string | null | undefined;
  readonly executionCodes?: readonly string[] | undefined;
  readonly executionIds?: readonly string[] | undefined;
  readonly latestRun?: { executionCode?: string; status: string; attemptNumber: number } | undefined;
  readonly launch?: { specLevel?: string; reference?: { id: string; kind: string }; branch?: string } | undefined;
  readonly updatedAt?: string | undefined;
  readonly priority?: number | undefined;
  readonly costCents?: number | undefined;
  readonly callMode?: ModelCallMode | undefined;
  readonly progress?:
    | (GateProgress & {
        retryable?: boolean;
        specLevel?: string | null;
        endMode?: string | null;
        activeKey?: string | null;
        total: number;
        completed: number;
        failed: number;
        checks: number;
        passedChecks: number;
        failedChecks: number;
      })
    | undefined;
  readonly triggerMemberId?: string;
  readonly authorizationRecordId?: string;
  readonly externalUrl?: string | null;
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly key: string;
  readonly title: string;
  readonly summary: string;
  readonly repository: string;
  readonly sourceBadge?: string | undefined;
  readonly sourceChannel: string;
  readonly triggerMemberName: string;
  readonly status: WorkStatusCode;
  readonly autonomyLevel: 'L1' | 'L2' | 'L3' | null;
  readonly lastExecutionFailed: boolean;
  readonly activeDurationMs: number;
  readonly latestExecutionId: string;
  readonly latestTraceId: string;
  readonly specPrs: readonly SpecPrItem[];
  readonly planSteps: readonly ControlFlowStep[];
  readonly reviewPrs: readonly ReviewPrItem[];
  readonly feedback?: WorkLightweightFeedback | null;
}

export interface DispatchQueueItem {
  readonly triggerMemberId?: string;
  readonly executor?: string;
  readonly canDispatch?: boolean;
  readonly canObserve?: boolean;
  readonly executionCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly workId: string;
  readonly workKey: string;
  readonly workTitle: string;
  readonly executionId: string;
  readonly priority: 'urgent' | 'normal' | 'scheduled' | 'P1' | 'P2' | 'P3';
  readonly dispatchPriority?: number;
  readonly traceId?: string | null;
  readonly queueReason: string;
  readonly queuedDurationMs: number;
  readonly callMode: ModelCallMode;
  readonly released?: boolean;
}

export interface EscalatedTodoAlert {
  readonly triggerMemberId?: string;
  readonly canObserve?: boolean;
  readonly workStatus?: string;
  readonly traceId?: string | null;
  readonly workId?: string;
  readonly todoCode?: string;
  readonly executionCode?: string | null;
  readonly todoId: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly workKey: string;
  readonly title: string;
  readonly escalationLevel: 1 | 2;
  readonly escalatedTo: string;
  readonly overdueDurationMs: number;
}

export interface TeamPendingBacklogItem {
  readonly orgId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly memberCount: number;
  readonly pendingCount: number;
  readonly pendingLimit: number;
  readonly proactivePaused: boolean;
}

export interface ExecutionStreamEvent {
  readonly executionId: string;
  readonly type: 'log' | 'step_status' | 'execution_status';
  readonly timestamp: string;
  readonly stepId?: string;
  readonly stepName?: string;
  readonly stepStatus?: ExecutionStepProgress['status'];
  readonly executionStatus?: ExecutionStatusCode;
  readonly level?: 'info' | 'warn' | 'error';
  readonly message?: string;
}

export type ExecutionEventSubscriber = (listener: (event: ExecutionStreamEvent) => void) => () => void;

export interface BudgetReleaseRequestItem {
  readonly teamSpentUsd?: number;
  readonly teamLimitUsd?: number;
  readonly estimatedCostUsd?: number;
  readonly triggerName?: string;
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly workKey: string;
  readonly workTitle: string;
  readonly policyScopeLabel: string;
  readonly projectedSpendUsd: number | null;
  readonly monthlyLimitUsd: number | null;
  readonly requestedByName?: string;
  readonly canDecide?: boolean;
  readonly workId?: string;
  readonly executionId?: string;
  readonly reason: string;
  readonly status: 'pending' | 'approved' | 'rejected';
}

export interface OrchestrationStateSnapshot {
  readonly orgId: string;
  readonly orgName: string;
  readonly teamId: string | null;
  readonly teamName: string;
  readonly works: readonly DetailedWorkModel[];
  readonly executions: readonly ExecutionDetailModel[];
  readonly dispatchQueue: readonly DispatchQueueItem[];
  readonly escalations: readonly EscalatedTodoAlert[];
  readonly teamBacklogs: readonly TeamPendingBacklogItem[];
  readonly budgetReleases?: readonly BudgetReleaseRequestItem[];
}

export interface OrchestrationActions {
  readonly onOpenWorkDetail: (workId: string, initialTab?: 'spec' | 'plan' | 'executions' | 'review') => void;
  readonly onOpenExecutionDetail: (executionId: string) => void;
  readonly onOpenTraceForWork: (workId: string, traceId?: string, teamId?: string) => void;
  readonly onAnswerWaitingInput: (executionId: string, answerText: string) => void;
  readonly onInterveneExecution: (
    executionId: string,
    action: 'pause' | 'resume' | 'takeover' | 'cancel' | 'add_instruction',
    note?: string,
  ) => void;
  readonly onReleaseQueueItem: (queueItemId: string) => void;
  readonly onReorderQueueItem?: (queueItemId: string, direction: 'up' | 'down') => void;
  readonly onDecideBudgetRelease?: (releaseId: string, decision: 'approved' | 'rejected') => void;
  readonly onAuditDataRefRead: (workId: string, refId: string) => void;
  readonly onSubmitWorkFeedback?: (workId: string, rating: 'satisfied' | 'unsatisfied', comment: string) => void;
}
