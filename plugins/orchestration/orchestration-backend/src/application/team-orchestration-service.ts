// Team orchestration service: B6 workbench work start, offboarding work transfer/cancel, and C1 dispatch queue reorder & budget release (SF-8 T004, D-4, R-orchestration-010.S2, TC-TEAM-001).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { PERMISSION_MATRIX_VERSION } from '@fasrun/plugin-identity-common';
import type { AuthorizationService, AuthzService } from '@fasrun/plugin-identity-node';
import {
  computeStructureSignature,
  CreateWorkbenchWorkInputSchema,
  DispatchBudgetReleaseInputSchema,
  DispatchReorderInputSchema,
  TransferWorkInputSchema,
  type CreateWorkbenchWorkResult,
  type CreateWorkbenchWorkPayload,
  type DispatchBudgetReleaseResult,
  type DispatchReorderResult,
  type TransferWorkResult,
  type WorkRecord,
} from '@fasrun/plugin-orchestration-common';
import type { TeamOrchestrationService } from '@fasrun/plugin-orchestration-node';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import { buildDefaultFrontPhasePlan, routedFrontPlan, type WorkflowDecision } from './intake-service.js';

export type BudgetReleaseDeciderHook = (input: {
  readonly orgId: string;
  readonly releaseId: string;
  readonly decision: 'approved' | 'rejected';
  readonly reason?: string;
  readonly actorId: string;
  readonly requestId: string;
}) => Promise<{
  readonly id: string;
  readonly workId: string;
  readonly executionId: string;
  readonly status: 'approved' | 'rejected' | 'pending';
}>;

export interface CreateTeamOrchestrationServiceOptions {
  readonly repository: OrchestrationRepository;
  readonly authzService: AuthzService;
  readonly authorizationService: AuthorizationService;
  readonly audit: AuditService;
  readonly isMemberActive?: (orgId: string, memberId: string) => Promise<boolean>;
  readonly isServiceAccountActive?: (orgId: string, serviceAccountId: string) => Promise<boolean>;
  readonly onWorkTransferResolved?: (input: {
    readonly orgId: string;
    readonly workId: string;
    readonly action: 'transfer' | 'cancel';
    readonly newTriggerMemberId?: string;
    readonly actorId: string;
    readonly requestId: string;
  }) => Promise<void>;
  readonly resolveWorkflow?: (
    orgId: string,
    payload: CreateWorkbenchWorkPayload,
  ) => Promise<WorkflowDecision | undefined>;
  readonly validateLaunch?: (payload: CreateWorkbenchWorkPayload) => Promise<string | WorkflowDecision | undefined>;
  readonly onQueueReordered?: (orgId: string) => Promise<void>;
  readonly decideBudgetRelease?: BudgetReleaseDeciderHook;
  readonly onTriageCompleted?: (work: WorkRecord, actorId: string, requestId: string) => Promise<void>;
  readonly onBudgetReleaseApproved?: (input: {
    readonly orgId: string;
    readonly releaseId: string;
    readonly workId: string;
    readonly executionId: string;
    readonly actorId: string;
    readonly requestId: string;
  }) => Promise<boolean>;
}

const TERMINAL_WORK_STATUSES = new Set(['completed', 'failed', 'cancelled']);

export function createTeamOrchestrationService(
  options: CreateTeamOrchestrationServiceOptions,
): TeamOrchestrationService {
  const isMemberActive = options.isMemberActive ?? (() => Promise.resolve(true));
  const isServiceAccountActive = options.isServiceAccountActive ?? (() => Promise.resolve(true));

  async function resolveExistingWorkResult(orgId: string, existing: WorkRecord): Promise<CreateWorkbenchWorkResult> {
    let frontCfv = existing.currentCfvId
      ? await options.repository.findControlFlowVersionById(orgId, existing.currentCfvId)
      : undefined;
    if (!frontCfv || frontCfv.phase !== 'front') {
      const versions = await options.repository.listControlFlowVersions(orgId, existing.id);
      frontCfv = versions.find((v) => v.phase === 'front' && v.versionNumber === 1);
    }
    if (!frontCfv) {
      const fallbackPlan = buildDefaultFrontPhasePlan(existing.processTemplateId ?? 'wf-front-1.0.0');
      frontCfv = {
        id: existing.currentCfvId ?? newId('cfv'),
        orgId,
        workId: existing.id,
        phase: 'front',
        versionNumber: 1,
        source: 'workflow',
        planDocument: fallbackPlan,
        validationOk: true,
        validationIssues: [],
        structureSignature: computeStructureSignature(fallbackPlan),
        changeReason: 'idempotent_replay',
        createdAt: existing.createdAt,
        createdBy: existing.createdBy,
      };
    }
    return {
      work: existing,
      frontControlFlow: frontCfv,
      authorizationRecordId: existing.authorizationRecordId,
      workType: existing.workType ?? 'feature',
      callMode: existing.callMode ?? 'team_api',
      deduplicated: true,
    };
  }

  return {
    listWorks(orgId, listOptions): Promise<readonly WorkRecord[]> {
      return options.repository.listWorks(orgId, listOptions);
    },

    async recordTriageConfidence(input) {
      const existing = await options.repository.findWorkById(input.orgId, input.workId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Work "${input.workId}" not found`, {
          workId: input.workId,
          problemCode: 'orchestration.work_not_found',
        });
      }
      const front =
        existing.source === 'workbench' && existing.phase === 'front' && existing.currentCfvId
          ? await options.repository.findControlFlowVersionById(input.orgId, existing.currentCfvId)
          : undefined;
      const onlyTriage =
        front?.planDocument.steps.some((s) => s.id === 'front_triage') && front.planDocument.steps.length === 1;
      if (onlyTriage && (existing.triggerMemberId !== input.actorId || TERMINAL_WORK_STATUSES.has(existing.status)))
        throw new FasrunError(ErrorCodes.CONFLICT, '当前工作不能继续澄清');
      const trimmedReason = input.reason.trim().slice(0, 1000);
      const enteredClarificationLoop = input.confidence === 'low';
      const nextPendingItems = enteredClarificationLoop
        ? [
            ...existing.pendingHumanItems,
            {
              id: newId('phi'),
              kind: 'clarification' as const,
              assigneeMemberId: existing.triggerMemberId,
              summary: `低置信度澄清请求：${trimmedReason || '需进一步确认需求边界'}`,
              createdAt: new Date().toISOString(),
            },
          ]
        : existing.pendingHumanItems;

      const updated =
        (await options.repository.updateWork({
          orgId: input.orgId,
          workId: existing.id,
          triageConfidence: input.confidence,
          triageConfidenceReason: trimmedReason,
          ...(onlyTriage &&
          !enteredClarificationLoop &&
          !existing.pendingHumanItems.length &&
          (existing.status === 'front_running' || existing.status === 'waiting_human_gate')
            ? { status: 'completed' as const }
            : {}),
          ...(enteredClarificationLoop
            ? { status: 'waiting_human_gate' as const, pendingHumanItems: nextPendingItems }
            : {}),
        })) ?? existing;

      if (onlyTriage && updated.status === 'completed')
        await options.onTriageCompleted?.(updated, input.actorId, input.requestId);
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'orchestration.triage_confidence.recorded',
        {
          workId: existing.id,
          confidence: input.confidence,
          reason: trimmedReason,
          enteredClarificationLoop,
          canReduceRequiredGates: false,
        },
      );

      return {
        work: updated,
        enteredClarificationLoop,
        canReduceRequiredGates: false as const,
      };
    },

    async createWorkFromWorkbench(input): Promise<CreateWorkbenchWorkResult> {
      const parsed = CreateWorkbenchWorkInputSchema.parse(input.payload);
      const principalKind = input.principalKind ?? 'member';

      if (principalKind === 'service') {
        const activeSa = await isServiceAccountActive(input.orgId, input.triggerMemberId);
        if (!activeSa) {
          throw new FasrunError(ErrorCodes.FORBIDDEN, `Service account "${input.triggerMemberId}" is deactivated`, {
            serviceAccountId: input.triggerMemberId,
            problemCode: 'identity.service_account_deactivated',
          });
        }
        const scopes = input.grantedScopes ?? [];
        if (!scopes.includes('work.create')) {
          const decision = await options.authzService.check({
            orgId: input.orgId,
            principalId: input.triggerMemberId,
            principalKind: 'service',
            permission: 'work.create',
            scope: {
              orgId: input.orgId,
              teamId: parsed.teamId,
              projectId: parsed.projectId,
            },
            requestId: input.requestId,
          });
          if (!decision.allowed) {
            throw new FasrunError(
              ErrorCodes.FORBIDDEN,
              decision.reason ??
                `Service account "${input.triggerMemberId}" lacks work.create scope for project "${parsed.projectId}"`,
              {
                matchedRule: decision.matchedRule,
                problemCode: 'orchestration.work_create_denied',
              },
            );
          }
        }
      } else {
        const active = await isMemberActive(input.orgId, input.triggerMemberId);
        if (!active) {
          throw new FasrunError(ErrorCodes.FORBIDDEN, `Member "${input.triggerMemberId}" is deactivated`, {
            memberId: input.triggerMemberId,
            problemCode: 'identity.member_deactivated',
          });
        }

        const decision = await options.authzService.check({
          orgId: input.orgId,
          principalId: input.triggerMemberId,
          principalKind: 'member',
          permission: 'work.create',
          scope: {
            orgId: input.orgId,
            teamId: parsed.teamId,
            projectId: parsed.projectId,
          },
          requestId: input.requestId,
        });
        if (!decision.allowed) {
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            decision.reason ??
              `Member "${input.triggerMemberId}" lacks work.create permission for project "${parsed.projectId}"`,
            {
              matchedRule: decision.matchedRule,
              problemCode: 'orchestration.work_create_denied',
            },
          );
        }
      }

      // Idempotency-Key deduplication for Open API / MCP work creation (R-connect-009.S2, TC-EXT-002).
      const normalizedIdemKey = input.idempotencyKey?.trim();
      if (normalizedIdemKey !== undefined && normalizedIdemKey.length > 240) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Idempotency-Key must be at most 240 characters', {
          problemCode: 'orchestration.idempotency_key_invalid',
        });
      }
      let sourceEventKey =
        normalizedIdemKey && normalizedIdemKey.length > 0
          ? `idempotency:${normalizedIdemKey}`
          : `workbench:${newId('evt')}`;

      const replay = (existing: WorkRecord) => {
        if (
          existing.triggerMemberId !== input.triggerMemberId ||
          existing.teamId !== parsed.teamId ||
          existing.projectId !== parsed.projectId ||
          existing.repo !== parsed.repo
        )
          throw new FasrunError(ErrorCodes.CONFLICT, '幂等键已用于其他工作范围');
        return resolveExistingWorkResult(input.orgId, existing);
      };
      if (normalizedIdemKey && normalizedIdemKey.length > 0) {
        let existing = await options.repository.findWorkBySourceEventKey(input.orgId, sourceEventKey);
        // Keep cancelled work immutable. Each replacement has a deterministic key, so
        // two retries of a cancelled task still converge on the same new work.
        while (existing?.status === 'cancelled' && parsed.specChangeDir && parsed.targetTaskId) {
          const versions = await options.repository.listControlFlowVersions(input.orgId, existing.id);
          const metadata = versions.find((v) => v.phase === 'front')?.planDocument.metadata;
          if (
            existing.teamId !== parsed.teamId ||
            existing.projectId !== parsed.projectId ||
            existing.repo !== parsed.repo ||
            metadata?.['specChangeDir'] !== parsed.specChangeDir ||
            metadata['targetTaskId'] !== parsed.targetTaskId
          )
            throw new FasrunError(ErrorCodes.CONFLICT, '幂等键已用于其他规格任务');
          sourceEventKey = 'spec-retry:' + existing.id;
          existing = await options.repository.findWorkBySourceEventKey(input.orgId, sourceEventKey);
        }
        if (existing) return replay(existing);
      }

      let workflowMatch: WorkflowDecision | undefined;
      let processTemplateId = parsed.processTemplateId ?? null;
      if (parsed.launch) {
        if (principalKind !== 'member' || !options.validateLaunch)
          throw new FasrunError(ErrorCodes.FORBIDDEN, '当前入口不支持指定发起配置');
        const chosen = await options.validateLaunch(parsed);
        if (typeof chosen === 'string') processTemplateId = chosen;
        else {
          workflowMatch = chosen;
          processTemplateId = chosen?.id ?? null;
        }
      } else if (!processTemplateId) {
        workflowMatch = await options.resolveWorkflow?.(input.orgId, parsed);
        processTemplateId = workflowMatch?.id ?? null;
      }
      const authRecord = await options.authorizationService.createRecord({
        orgId: input.orgId,
        policyVersion: PERMISSION_MATRIX_VERSION,
        scopeType: 'project',
        scopeRefId: parsed.projectId,
        requestStrength: 'explicit',
        matchedRule: principalKind === 'service' ? 'identity.service_account_scope' : 'builtin.work.create',
        principalId: input.triggerMemberId,
        source: principalKind === 'service' ? 'open_api' : 'workbench',
        grantedPermissions: ['work.create', 'work.view'],
        receiveScope: [parsed.teamId, parsed.projectId],
        actorId: input.triggerMemberId,
        requestId: input.requestId,
      });

      let createdWork: WorkRecord;
      try {
        createdWork = await options.repository.insertWork({
          orgId: input.orgId,
          projectId: parsed.projectId,
          sourceEventKey,
          title: parsed.title,
          description: parsed.goal.trim() || null,
          workType: parsed.workType,
          source: 'workbench',
          callMode: parsed.callMode,
          teamId: parsed.teamId,
          repo: parsed.repo,
          processTemplateId,
          status: 'waiting_human_gate',
          phase: 'front',
          triggerMemberId: input.triggerMemberId,
          authorizationRecordId: authRecord.id,
          maxReplans: parsed.maxReplans,
          createdBy: input.triggerMemberId,
        });
      } catch (err) {
        if (
          normalizedIdemKey &&
          normalizedIdemKey.length > 0 &&
          typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          (err as { code?: string }).code === '23505'
        ) {
          const existing = await options.repository.findWorkBySourceEventKey(input.orgId, sourceEventKey);
          if (existing) {
            return replay(existing);
          }
        }
        throw err;
      }

      const frontPlan = routedFrontPlan(
        processTemplateId ?? 'wf-front-1.0.0',
        parsed.launch?.specLevel ?? workflowMatch?.specLevel,
        parsed.launch,
      );
      const frontCfv = await options.repository.appendControlFlowVersion({
        orgId: input.orgId,
        workId: createdWork.id,
        phase: 'front',
        source: 'workflow',
        planDocument:
          workflowMatch || input.onboardingReviewHours || parsed.specChangeDir
            ? {
                ...frontPlan,
                metadata: {
                  ...frontPlan.metadata,
                  ...(parsed.specChangeDir
                    ? { specChangeDir: parsed.specChangeDir, targetTaskId: parsed.targetTaskId }
                    : {}),
                  ...(workflowMatch ? { workflowMatch } : {}),
                  ...(input.onboardingReviewHours ? { onboardingReviewHours: input.onboardingReviewHours } : {}),
                },
              }
            : frontPlan,
        validationOk: true,
        validationIssues: [],
        structureSignature: computeStructureSignature(frontPlan),
        changeReason: 'workbench_work_created',
        createdBy: input.triggerMemberId,
      });
      const updatedWork =
        (await options.repository.updateWork({
          orgId: input.orgId,
          workId: createdWork.id,
          currentCfvId: frontCfv.id,
        })) ?? createdWork;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.triggerMemberId, requestId: input.requestId },
        'orchestration.work_created_from_workbench',
        {
          workId: updatedWork.id,
          teamId: parsed.teamId,
          projectId: parsed.projectId,
          repo: parsed.repo,
          workType: parsed.workType,
          callMode: parsed.callMode,
          processTemplateId,
          authorizationRecordId: authRecord.id,
          cfvId: frontCfv.id,
        },
      );

      return {
        work: updatedWork,
        frontControlFlow: frontCfv,
        authorizationRecordId: authRecord.id,
        workType: parsed.workType,
        callMode: parsed.callMode,
      };
    },

    async transferWork(input): Promise<TransferWorkResult> {
      const parsed = TransferWorkInputSchema.parse(input.payload);
      const existing = await options.repository.findWorkById(input.orgId, input.workId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Work "${input.workId}" not found`, {
          workId: input.workId,
          problemCode: 'orchestration.work_not_found',
        });
      }
      if (TERMINAL_WORK_STATUSES.has(existing.status)) {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Work "${existing.id}" is already in terminal status "${existing.status}" and cannot be transferred`,
          {
            workId: existing.id,
            status: existing.status,
            problemCode: 'orchestration.work_already_terminal',
          },
        );
      }

      const previousTriggerMemberId = existing.triggerMemberId;
      const remainingHumanItems = existing.pendingHumanItems.filter((item) => item.kind !== 'work_transfer');

      if (parsed.action === 'cancel') {
        const cancelled =
          (await options.repository.updateWork({
            orgId: input.orgId,
            workId: existing.id,
            status: 'cancelled',
            pendingHumanItems: remainingHumanItems,
          })) ?? existing;

        await options.onWorkTransferResolved?.({
          orgId: input.orgId,
          workId: existing.id,
          action: 'cancel',
          actorId: input.actorId,
          requestId: input.requestId,
        });

        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'orchestration.work_transfer_cancelled',
          {
            workId: existing.id,
            previousTriggerMemberId,
            reason: parsed.reason ?? 'cancelled_during_offboarding_transfer',
          },
        );

        return {
          action: 'cancel',
          work: cancelled,
          previousTriggerMemberId,
        };
      }

      const newTriggerMemberId = parsed.newTriggerMemberId;
      if (!newTriggerMemberId) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          'Transferring a paused work requires a non-empty newTriggerMemberId',
          { problemCode: 'orchestration.transfer_target_required' },
        );
      }

      const targetActive = await isMemberActive(input.orgId, newTriggerMemberId);
      if (!targetActive) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Target trigger member "${newTriggerMemberId}" is not active`,
          {
            newTriggerMemberId,
            problemCode: 'orchestration.transfer_target_inactive',
          },
        );
      }

      const targetDecision = await options.authzService.check({
        orgId: input.orgId,
        principalId: newTriggerMemberId,
        principalKind: 'member',
        permission: 'work.create',
        scope: {
          orgId: input.orgId,
          ...(existing.teamId ? { teamId: existing.teamId } : {}),
          projectId: existing.projectId,
        },
        requestId: input.requestId,
      });
      if (!targetDecision.allowed) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Target member "${newTriggerMemberId}" lacks work.create permission for project "${existing.projectId}"`,
          {
            newTriggerMemberId,
            matchedRule: targetDecision.matchedRule,
            problemCode: 'orchestration.transfer_target_forbidden',
          },
        );
      }

      // Re-sign an immutable authorization record bound to the new trigger member (R-orchestration-010.S2).
      const newAuthRecord = await options.authorizationService.createRecord({
        orgId: input.orgId,
        policyVersion: PERMISSION_MATRIX_VERSION,
        scopeType: 'project',
        scopeRefId: existing.projectId,
        requestStrength: 'explicit',
        matchedRule: targetDecision.matchedRule ?? 'builtin.work.transfer',
        principalId: newTriggerMemberId,
        source: 'work_transfer',
        grantedPermissions: ['work.create', 'work.view'],
        receiveScope: existing.teamId ? [existing.teamId, existing.projectId] : [existing.projectId],
        actorId: input.actorId,
        requestId: input.requestId,
      });

      const resumedStatus = existing.phase === 'execution' ? 'executing' : 'front_running';
      const transferred =
        (await options.repository.updateWork({
          orgId: input.orgId,
          workId: existing.id,
          triggerMemberId: newTriggerMemberId,
          authorizationRecordId: newAuthRecord.id,
          status: resumedStatus,
          pendingHumanItems: remainingHumanItems,
        })) ?? existing;

      await options.onWorkTransferResolved?.({
        orgId: input.orgId,
        workId: existing.id,
        action: 'transfer',
        newTriggerMemberId,
        actorId: input.actorId,
        requestId: input.requestId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'orchestration.work_transferred',
        {
          workId: existing.id,
          previousTriggerMemberId,
          newTriggerMemberId,
          previousAuthorizationRecordId: existing.authorizationRecordId,
          newAuthorizationRecordId: newAuthRecord.id,
          resumedStatus,
          reason: parsed.reason ?? 'transferred_after_member_offboarding',
        },
      );

      return {
        action: 'transfer',
        work: transferred,
        previousTriggerMemberId,
        newAuthorizationRecordId: newAuthRecord.id,
      };
    },

    async reorderDispatchQueue(input): Promise<DispatchReorderResult> {
      const parsed = DispatchReorderInputSchema.parse(input.payload);
      const uniqueIds = [...new Set(parsed.orderedWorkIds)];
      const reordered: Array<{ readonly workId: string; readonly dispatchPriority: number }> = [];

      for (let idx = 0; idx < uniqueIds.length; idx++) {
        const workId = uniqueIds[idx]!;
        const priority = uniqueIds.length - idx;
        const updated = await options.repository.updateWork({
          orgId: input.orgId,
          workId,
          dispatchPriority: priority,
        });
        if (!updated) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Work "${workId}" not found`, {
            workId,
            problemCode: 'orchestration.work_not_found',
          });
        }
        reordered.push({ workId, dispatchPriority: priority });
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'orchestration.dispatch_queue_reordered',
        {
          reordered,
          reason: parsed.reason ?? 'admin_dispatch_priority_update',
        },
      );

      await options.onQueueReordered?.(input.orgId);
      return { reordered };
    },

    async releaseBudgetBlockedExecution(input): Promise<DispatchBudgetReleaseResult> {
      const parsed = DispatchBudgetReleaseInputSchema.parse(input.payload);
      if (!options.decideBudgetRelease) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'Budget release service is not wired', {
          problemCode: 'orchestration.budget_release_unconfigured',
        });
      }

      const decided = await options.decideBudgetRelease({
        orgId: input.orgId,
        releaseId: parsed.releaseId,
        decision: parsed.decision,
        ...(parsed.reason !== undefined ? { reason: parsed.reason } : {}),
        actorId: input.actorId,
        requestId: input.requestId,
      });

      let dispatched = false;
      if (decided.status === 'approved' && options.onBudgetReleaseApproved) {
        dispatched = await options.onBudgetReleaseApproved({
          orgId: input.orgId,
          releaseId: decided.id,
          workId: decided.workId,
          executionId: decided.executionId,
          actorId: input.actorId,
          requestId: input.requestId,
        });
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'orchestration.dispatch_budget_released',
        {
          releaseId: decided.id,
          workId: decided.workId,
          executionId: decided.executionId,
          decision: parsed.decision,
          dispatched,
          reason: parsed.reason ?? null,
        },
      );

      return {
        releaseId: decided.id,
        workId: decided.workId,
        executionId: decided.executionId,
        decision: parsed.decision,
        dispatched,
      };
    },
  };
}
