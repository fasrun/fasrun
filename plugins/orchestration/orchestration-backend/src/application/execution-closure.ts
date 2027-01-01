// Clarification question resume (via message_queue), runtime human intervention (pause/resume/cancel/takeover), SoD code PR approval, merge execution, and automatic `spec.archive@1.0.0` closure (SF-6 T011, D-11, R-orchestration-009).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { MultiRepoMergeResult } from '@fasrun/plugin-connect-common';
import type { MultiRepoMergeCoordinator } from '@fasrun/plugin-connect-node';
import type { AuthzService } from '@fasrun/plugin-identity-node';
import type { WorkRecord } from '@fasrun/plugin-orchestration-common';
import type { StepCatalogExtensionPoint } from '@fasrun/plugin-orchestration-node';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import type { DurableRuntime } from '../infrastructure/runtime/durable-runtime.js';
import { assertHumanApprovalActor } from './check-pipeline.js';

export type WorkInterventionAction = 'pause' | 'resume' | 'cancel' | 'takeover';

export interface NodeControlFrameDispatch {
  readonly nodeId: string;
  readonly runId?: string;
  readonly kind: 'input_answer' | 'cancel' | 'takeover' | 'pause' | 'resume';
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface PendingExecutionQuestion {
  readonly questionId: string;
  readonly orgId: string;
  readonly workId: string;
  readonly runId: string;
  readonly nodeId: string;
  readonly prompt: string;
  readonly askedAt: string;
  answered: boolean;
  answer?: string;
  answeredBy?: string;
  answeredAt?: string;
}

export interface CodePrApprovalState {
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly pullNumber: number;
  independentReviewerId?: string;
  independentReviewedAt?: string;
  mergeApproverId?: string;
  mergeApprovedAt?: string;
}

export interface WorkInterventionResult {
  readonly workId: string;
  readonly action: WorkInterventionAction;
  readonly status: WorkRecord['status'];
  readonly branchPreserved?: boolean;
  readonly branchName?: string;
  readonly autoRetryLocked?: boolean;
  readonly actedBy: string;
  readonly actedAt: string;
}

export interface AnswerQuestionResult {
  readonly workId: string;
  readonly questionId: string;
  readonly resumed: boolean;
  readonly dispatchedViaMessageQueue: boolean;
  readonly nodeFrameSent: boolean;
  readonly answeredBy: string;
  readonly answeredAt: string;
}

export interface CodePrArchiveClosureResult {
  readonly status: 'completed' | 'needs_human' | 'repair_required';
  readonly work: WorkRecord;
  readonly mergeResult: MultiRepoMergeResult;
  readonly archiveResult?: {
    readonly sourcePrefix: string;
    readonly archivePrefix: string;
    readonly updatedSpecs: Readonly<Record<string, string>>;
  };
}

export interface ExecutionClosureCoordinator {
  selectExperimentReviewer(input: {
    actorKind: 'member' | 'service' | 'agent' | 'local_admin';
    orgId: string;
    workId: string;
    teamId: string;
    actorId: string;
    candidateIds: readonly string[];
    requestId: string;
  }): Promise<string>;
  /** Records an agent clarification question, pausing work into waiting_human_gate until answered via message_queue. */
  recordExecutionQuestion(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly runId: string;
    readonly nodeId: string;
    readonly questionId: string;
    readonly prompt: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<PendingExecutionQuestion>;

  /** Delivers trigger/authorized member's answer via `message_queue` and sends `input_answer` frame to resume node execution (UC-03). */
  answerExecutionQuestion(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly questionId: string;
    readonly answer: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<AnswerQuestionResult>;

  /** Executes authorized runtime intervention: pause, resume, cancel (preserving branch/logs), or human takeover (UC-05). */
  interveneWork(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly action: WorkInterventionAction;
    readonly reason?: string;
    readonly runId?: string;
    readonly nodeId?: string;
    readonly branchName?: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<WorkInterventionResult>;

  /** Records SoD-validated human independent review (`pr.review`) or merge approval (`pr.merge`) for a code PR (UC-06, UC-07). */
  recordCodePrApproval(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly repo: string;
    readonly pullNumber: number;
    readonly approvalKind: 'independent_review' | 'merge_approval';
    readonly approverMemberId: string;
    readonly actorKind?: 'member' | 'agent' | 'service' | 'local_admin';
    readonly reviewKind?: 'human_review' | 'ai_review';
    readonly independentReviewerIds?: readonly string[];
    readonly requestId: string;
  }): Promise<CodePrApprovalState>;

  getCodePrApprovalState(workId: string, repo: string, pullNumber: number): CodePrApprovalState | undefined;

  /** Verifies all PRs hold SoD-validated human approvals & CI, executes merge coordinator, and runs `spec.archive@1.0.0` on full merge (UC-07, UC-08). */
  completeCodePrMergeAndArchive(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly pullRequests: readonly {
      readonly repo: string;
      readonly pullNumber: number;
      readonly integrationId: string;
      readonly dependsOnRepos: readonly string[];
      readonly ciPassed: boolean;
      readonly mergeQueueEnabled?: boolean;
    }[];
    readonly specFiles: Readonly<Record<string, string>>;
    readonly changeDir: string;
    readonly archiveDate?: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<CodePrArchiveClosureResult>;
}

export interface ExecutionClosureCoordinatorDeps {
  readonly repository: OrchestrationRepository;
  readonly authz: AuthzService;
  readonly audit: AuditService;
  readonly stepCatalog?: StepCatalogExtensionPoint;
  readonly mergeCoordinator?: MultiRepoMergeCoordinator;
  readonly durableRuntime?: DurableRuntime;
  readonly sendNodeControlFrame?: (frame: NodeControlFrameDispatch) => boolean | Promise<boolean>;
  readonly clock?: () => Date;
}

export function createExecutionClosureCoordinator(deps: ExecutionClosureCoordinatorDeps): ExecutionClosureCoordinator {
  const clock = deps.clock ?? (() => new Date());
  const questions = new Map<string, PendingExecutionQuestion>();
  const approvals = new Map<string, CodePrApprovalState>();
  const lockedAutoRetryWorks = new Set<string>();

  const questionKey = (workId: string, questionId: string) => `${workId}:${questionId}`;
  const approvalKey = (workId: string, repo: string, pullNumber: number) => `${workId}:${repo}#${String(pullNumber)}`;

  async function requireWork(orgId: string, workId: string): Promise<WorkRecord> {
    const work = await deps.repository.findWorkById(orgId, workId);
    if (!work) {
      throw new FasrunError(ErrorCodes.NOT_FOUND, `Work "${workId}" not found`, {
        problemCode: 'orchestration.work_not_found',
        workId,
      });
    }
    return work;
  }

  return {
    async recordExecutionQuestion(input) {
      await requireWork(input.orgId, input.workId);
      const askedAt = clock().toISOString();
      const record: PendingExecutionQuestion = {
        questionId: input.questionId,
        orgId: input.orgId,
        workId: input.workId,
        runId: input.runId,
        nodeId: input.nodeId,
        prompt: input.prompt,
        askedAt,
        answered: false,
      };
      questions.set(questionKey(input.workId, input.questionId), record);

      await deps.repository.updateWork({
        orgId: input.orgId,
        workId: input.workId,
        status: 'waiting_human_gate',
      });

      await deps.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'orchestration.execution.question_asked',
        {
          workId: input.workId,
          runId: input.runId,
          nodeId: input.nodeId,
          questionId: input.questionId,
          prompt: input.prompt,
        },
      );

      return record;
    },

    async answerExecutionQuestion(input) {
      const work = await requireWork(input.orgId, input.workId);
      const decision = await deps.authz.check({
        orgId: input.orgId,
        principalId: input.actorId,
        principalKind: 'member',
        permission: 'work.answer',
        scope: { orgId: input.orgId, projectId: work.projectId },
        resource: { triggerMemberId: work.triggerMemberId },
        requestId: input.requestId,
      });
      if (!decision.allowed) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'orchestration.execution.question_answer_denied',
          { workId: input.workId, questionId: input.questionId, reason: decision.reason ?? 'forbidden' },
        );
        throw new FasrunError(ErrorCodes.FORBIDDEN, decision.reason ?? 'Missing work.answer permission', {
          problemCode: 'orchestration.answer_forbidden',
        });
      }

      const pending = questions.get(questionKey(input.workId, input.questionId));
      if (!pending) {
        throw new FasrunError(
          ErrorCodes.NOT_FOUND,
          `Pending question "${input.questionId}" not found for work "${input.workId}"`,
          { problemCode: 'orchestration.question_not_found' },
        );
      }

      const answeredAt = clock().toISOString();
      let dispatchedViaMessageQueue = false;
      if (deps.durableRuntime) {
        const handle = await deps.durableRuntime.submitHumanMessage({
          orgId: input.orgId,
          workId: input.workId,
          senderMemberId: input.actorId,
          messageId: newId('msg'),
          body: JSON.stringify({ questionId: input.questionId, answer: input.answer }),
          receivedAt: answeredAt,
        });
        await handle.getResult();
        dispatchedViaMessageQueue = true;
      }

      let nodeFrameSent = false;
      if (deps.sendNodeControlFrame) {
        nodeFrameSent = await deps.sendNodeControlFrame({
          nodeId: pending.nodeId,
          runId: pending.runId,
          kind: 'input_answer',
          payload: {
            questionId: input.questionId,
            answer: input.answer,
            answeredBy: input.actorId,
            answeredAt,
          },
        });
      }

      pending.answered = true;
      pending.answer = input.answer;
      pending.answeredBy = input.actorId;
      pending.answeredAt = answeredAt;

      await deps.repository.updateWork({
        orgId: input.orgId,
        workId: input.workId,
        status: 'executing',
      });

      await deps.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'orchestration.execution.question_answered',
        {
          workId: input.workId,
          runId: pending.runId,
          nodeId: pending.nodeId,
          questionId: input.questionId,
          dispatchedViaMessageQueue,
          nodeFrameSent,
        },
      );

      return {
        workId: input.workId,
        questionId: input.questionId,
        resumed: true,
        dispatchedViaMessageQueue,
        nodeFrameSent,
        answeredBy: input.actorId,
        answeredAt,
      };
    },

    async interveneWork(input) {
      const work = await requireWork(input.orgId, input.workId);
      const decision = await deps.authz.check({
        orgId: input.orgId,
        principalId: input.actorId,
        principalKind: 'member',
        permission: 'work.intervene',
        scope: { orgId: input.orgId, projectId: work.projectId },
        resource: { triggerMemberId: work.triggerMemberId },
        requestId: input.requestId,
      });
      if (!decision.allowed) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'orchestration.work.intervention_denied',
          { workId: input.workId, action: input.action, reason: decision.reason ?? 'forbidden' },
        );
        throw new FasrunError(ErrorCodes.FORBIDDEN, decision.reason ?? 'Missing work.intervene permission', {
          problemCode: 'orchestration.intervene_forbidden',
        });
      }

      const actedAt = clock().toISOString();
      let nextStatus: WorkRecord['status'];
      let auditAction: string;
      let branchPreserved: boolean | undefined;
      let autoRetryLocked: boolean | undefined;

      if (input.action === 'pause') {
        nextStatus = 'waiting_human_gate';
        auditAction = 'orchestration.work.paused';
      } else if (input.action === 'resume') {
        if (lockedAutoRetryWorks.has(input.workId)) {
          throw new FasrunError(
            ErrorCodes.CONFLICT,
            `Work "${input.workId}" is locked under human takeover and cannot be auto-resumed`,
            { problemCode: 'orchestration.work_taken_over' },
          );
        }
        nextStatus = 'executing';
        auditAction = 'orchestration.work.resumed';
      } else if (input.action === 'cancel') {
        nextStatus = 'cancelled';
        auditAction = 'orchestration.work.cancelled';
        branchPreserved = true;
      } else {
        // takeover
        nextStatus = 'needs_human';
        auditAction = 'orchestration.work.taken_over';
        branchPreserved = true;
        autoRetryLocked = true;
        lockedAutoRetryWorks.add(input.workId);
      }

      if (deps.sendNodeControlFrame && input.nodeId) {
        await deps.sendNodeControlFrame({
          nodeId: input.nodeId,
          ...(input.runId ? { runId: input.runId } : {}),
          kind: input.action,
          payload: {
            workId: input.workId,
            action: input.action,
            actorId: input.actorId,
            actedAt,
            ...(input.reason ? { reason: input.reason } : {}),
            ...(input.branchName ? { branchName: input.branchName } : {}),
            ...(branchPreserved !== undefined ? { preserveBranch: branchPreserved } : {}),
          },
        });
      }

      await deps.repository.updateWork({
        orgId: input.orgId,
        workId: input.workId,
        status: nextStatus,
      });

      await deps.audit.record({ orgId: input.orgId, actorId: input.actorId, requestId: input.requestId }, auditAction, {
        workId: input.workId,
        action: input.action,
        status: nextStatus,
        ...(input.runId ? { runId: input.runId } : {}),
        ...(input.nodeId ? { nodeId: input.nodeId } : {}),
        ...(input.branchName ? { branchName: input.branchName } : {}),
        ...(branchPreserved !== undefined ? { branchPreserved } : {}),
        ...(autoRetryLocked !== undefined ? { autoRetryLocked } : {}),
        ...(input.reason ? { reason: input.reason } : {}),
      });

      return {
        workId: input.workId,
        action: input.action,
        status: nextStatus,
        ...(branchPreserved !== undefined ? { branchPreserved } : {}),
        ...(input.branchName ? { branchName: input.branchName } : {}),
        ...(autoRetryLocked !== undefined ? { autoRetryLocked } : {}),
        actedBy: input.actorId,
        actedAt,
      };
    },

    // Opening a review must never count as recording a human approval.
    async selectExperimentReviewer(input) {
      assertHumanApprovalActor({ actorId: input.actorId, actorKind: input.actorKind, reviewKind: 'human_review' });
      if (input.actorKind !== 'member' || /^ai_review/i.test(input.actorId))
        throw new FasrunError(ErrorCodes.FORBIDDEN, '仅人工成员可提交实验评审');
      const work = await requireWork(input.orgId, input.workId);
      if (work.teamId !== input.teamId) throw new FasrunError(ErrorCodes.FORBIDDEN, '工作所属团队不符');
      const eligible = input.candidateIds.filter(
        (id) => id !== work.triggerMemberId && id !== input.actorId && !/^(agt_|ai_review)/i.test(id),
      );
      for (const id of eligible) {
        const decision = await deps.authz.check({
          orgId: input.orgId,
          principalId: id,
          principalKind: 'member',
          permission: 'pr.review',
          scope: { orgId: input.orgId, teamId: input.teamId, projectId: work.projectId },
          resource: { triggerMemberId: work.triggerMemberId },
          requestId: input.requestId,
        });
        if (decision.allowed) return id;
      }
      throw new FasrunError(ErrorCodes.CONFLICT, '没有满足职责分离要求的独立评审人');
    },
    async recordCodePrApproval(input) {
      // 1. Hard guard: AI review / agents NEVER count as human approvals!
      assertHumanApprovalActor({
        actorId: input.approverMemberId,
        ...(input.actorKind ? { actorKind: input.actorKind } : {}),
        ...(input.reviewKind ? { reviewKind: input.reviewKind } : {}),
      });

      const work = await requireWork(input.orgId, input.workId);

      // 2. Hard Separation-of-Duties (SoD) constraint: trigger member CANNOT self-approve their own code PR!
      if (input.approverMemberId === work.triggerMemberId) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.approverMemberId, requestId: input.requestId },
          'orchestration.code_pr.sod_violation',
          {
            workId: input.workId,
            repo: input.repo,
            pullNumber: input.pullNumber,
            approvalKind: input.approvalKind,
            reason: 'Trigger member cannot approve their own code PR (SoD)',
          },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Separation of duties violation: trigger member cannot approve their own code PR (R-orchestration-009)',
          { problemCode: 'orchestration.sod_self_approval_forbidden' },
        );
      }

      // 3. Unified RBAC permission check (`pr.review` for independent review, `pr.merge` for merge approval).
      const permission = input.approvalKind === 'independent_review' ? 'pr.review' : 'pr.merge';
      const decision = await deps.authz.check({
        orgId: input.orgId,
        principalId: input.approverMemberId,
        principalKind: 'member',
        permission,
        scope: { orgId: input.orgId, projectId: work.projectId },
        resource: {
          triggerMemberId: work.triggerMemberId,
          ...(input.independentReviewerIds ? { independentReviewerIds: input.independentReviewerIds } : {}),
        },
        requestId: input.requestId,
      });

      if (!decision.allowed) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.approverMemberId, requestId: input.requestId },
          'orchestration.code_pr.approval_denied',
          {
            workId: input.workId,
            repo: input.repo,
            pullNumber: input.pullNumber,
            approvalKind: input.approvalKind,
            permission,
            reason: decision.reason ?? 'forbidden',
          },
        );
        throw new FasrunError(ErrorCodes.FORBIDDEN, decision.reason ?? `Missing ${permission} permission`, {
          problemCode: 'orchestration.code_pr_approval_forbidden',
        });
      }

      const key = approvalKey(input.workId, input.repo, input.pullNumber);
      const state: CodePrApprovalState = approvals.get(key) ?? {
        orgId: input.orgId,
        workId: input.workId,
        repo: input.repo,
        pullNumber: input.pullNumber,
      };
      const nowIso = clock().toISOString();

      if (input.approvalKind === 'independent_review') {
        state.independentReviewerId = input.approverMemberId;
        state.independentReviewedAt = nowIso;
      } else {
        state.mergeApproverId = input.approverMemberId;
        state.mergeApprovedAt = nowIso;
      }
      approvals.set(key, state);

      await deps.audit.record(
        { orgId: input.orgId, actorId: input.approverMemberId, requestId: input.requestId },
        input.approvalKind === 'independent_review'
          ? 'orchestration.code_pr.independent_review_approved'
          : 'orchestration.code_pr.merge_approved',
        {
          workId: input.workId,
          repo: input.repo,
          pullNumber: input.pullNumber,
          reviewKind: 'human_review',
          approverMemberId: input.approverMemberId,
          triggerMemberId: work.triggerMemberId,
          sodVerified: true,
        },
      );

      return { ...state };
    },

    getCodePrApprovalState(workId, repo, pullNumber) {
      const state = approvals.get(approvalKey(workId, repo, pullNumber));
      return state ? { ...state } : undefined;
    },

    async completeCodePrMergeAndArchive(input) {
      const work = await requireWork(input.orgId, input.workId);
      if (!deps.mergeCoordinator) {
        throw new FasrunError(
          ErrorCodes.SERVICE_NOT_IMPLEMENTED,
          'MultiRepoMergeCoordinator is not configured for code PR merge closure',
        );
      }

      // Build merge plan from recorded SoD-validated human approvals.
      const mergeSpecs = input.pullRequests.map((pr) => {
        const state = approvals.get(approvalKey(input.workId, pr.repo, pr.pullNumber));
        return {
          repo: pr.repo,
          pullNumber: pr.pullNumber,
          integrationId: pr.integrationId,
          dependsOnRepos: pr.dependsOnRepos,
          independentReviewApproved: Boolean(state?.independentReviewerId),
          mergeApproved: Boolean(state?.mergeApproverId),
          ciPassed: pr.ciPassed,
          ...(pr.mergeQueueEnabled !== undefined ? { mergeQueueEnabled: pr.mergeQueueEnabled } : {}),
        };
      });

      const mergeResult = await deps.mergeCoordinator.executeMultiRepoMerge({
        orgId: input.orgId,
        workId: input.workId,
        actorId: input.actorId,
        requestId: input.requestId,
        pullRequests: mergeSpecs,
      });

      if (mergeResult.status !== 'completed') {
        const updatedWork =
          mergeResult.status === 'needs_human'
            ? ((await deps.repository.updateWork({
                orgId: input.orgId,
                workId: input.workId,
                status: 'needs_human',
              })) ?? work)
            : work;
        return {
          status: mergeResult.status,
          work: updatedWork,
          mergeResult,
        };
      }

      // All code PRs merged -> automatically execute `spec.archive@1.0.0` system step!
      const archiveStep = deps.stepCatalog?.getStep('spec.archive', '1.0.0');
      if (!archiveStep) {
        throw new FasrunError(
          ErrorCodes.SERVICE_NOT_IMPLEMENTED,
          'Step spec.archive@1.0.0 is not registered in stepCatalog',
          { problemCode: 'orchestration.spec_archive_step_missing' },
        );
      }

      const archiveExec = await archiveStep.execute({
        orgId: input.orgId,
        workId: input.workId,
        stepId: 'step_spec_archive',
        inputs: {
          files: input.specFiles,
          changeDir: input.changeDir,
          ...(input.archiveDate ? { date: input.archiveDate } : {}),
        },
        inputLabels: {},
        actorId: input.actorId,
        requestId: input.requestId,
      });

      const sourcePrefix =
        typeof archiveExec.outputs['sourcePrefix'] === 'string' ? archiveExec.outputs['sourcePrefix'] : '';
      const archivePrefix =
        typeof archiveExec.outputs['archivePrefix'] === 'string' ? archiveExec.outputs['archivePrefix'] : '';
      const updatedSpecs = (archiveExec.outputs['updatedSpecs'] ?? {}) as Record<string, string>;

      const completedWork =
        (await deps.repository.updateWork({
          orgId: input.orgId,
          workId: input.workId,
          status: 'completed',
        })) ?? work;

      await deps.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'orchestration.work.completed_and_archived',
        {
          workId: input.workId,
          mergedPrs: mergeResult.mergedPrs,
          sourcePrefix,
          archivePrefix,
          archivedSpecCount: Object.keys(updatedSpecs).length,
        },
      );

      return {
        status: 'completed',
        work: completedWork,
        mergeResult,
        archiveResult: {
          sourcePrefix,
          archivePrefix,
          updatedSpecs,
        },
      };
    },
  };
}
