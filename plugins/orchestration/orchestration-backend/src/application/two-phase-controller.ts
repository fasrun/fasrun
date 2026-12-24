// Two-phase control-flow controller: physical isolation of untrusted inputs from planner, trusted instruction replanning, replan limit -> needs_human, and late-message routing (SF-5 T011, D-12, R-orchestration-004, TC-CF-009..012, TC-SEC-001).
import type { AuditService, EventsService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, isDataRef, newId, parseDataRef } from '@fasrun/contracts-core';
import type { AuthorizationService, AuthzService } from '@fasrun/plugin-identity-node';
import {
  computeStructureSignature,
  WorkLaunchSchema,
  WORK_COST_ESTIMATED_TOPIC,
  type ControlFlowVersion,
  type HistoricalDesignReference,
  type LateMessageDisposition,
  type PendingHumanItem,
  type PlanDocument,
  type TrustedPlannerContext,
  type WorkCostEstimateReminder,
  type WorkRecord,
} from '@fasrun/plugin-orchestration-common';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import { buildWorkCostEstimateReminder } from './cost-reminder.js';
import type { DataFlowEngine } from './data-flow-engine.js';
import { validatePlan, type PlanValidationContext } from './validator/validate-plan.js';

export const MEDIA_ATTACHMENT_DATA_REF_KIND = 'media_attachment' as const;

/** Returns true if a DataRef string points to an isolated `media_attachment` object (R-connect-009.S1). */
export function isMediaAttachmentDataRef(dataRef: string): boolean {
  if (!isDataRef(dataRef)) return false;
  return parseDataRef(dataRef).kind === MEDIA_ATTACHMENT_DATA_REF_KIND;
}

/**
 * Filters candidate context data references so rich-media attachments (`kind === 'media_attachment'`)
 * can never enter the planning agent context (D-5, R-connect-009.S1, TC-EXT-001).
 */
export function filterPlanningContextRefs<T extends { readonly dataRef: string; readonly kind?: string | undefined }>(
  refs: readonly T[],
): {
  readonly allowedRefs: readonly T[];
  readonly excludedMediaRefs: readonly T[];
} {
  const allowedRefs: T[] = [];
  const excludedMediaRefs: T[] = [];
  for (const item of refs) {
    if (item.kind === MEDIA_ATTACHMENT_DATA_REF_KIND || isMediaAttachmentDataRef(item.dataRef)) {
      excludedMediaRefs.push(item);
    } else {
      allowedRefs.push(item);
    }
  }
  return { allowedRefs, excludedMediaRefs };
}

export interface PlannerAdapter {
  plan(context: TrustedPlannerContext): Promise<PlanDocument>;
}

export interface ConfirmSpecAndPlanInput {
  readonly orgId: string;
  readonly workId: string;
  readonly workflowVersion: string;
  readonly envTemplateVersion: string;
  readonly confirmedSpecRefs: readonly { readonly layer: string; readonly dataRef: string }[];
  /** Capability domains touched by this work; automatically loads archived historical design references (R-spec-010). */
  readonly capabilities?: readonly string[] | undefined;
  readonly fasfilePolicy?: Readonly<Record<string, unknown>>;
  readonly validationContext: PlanValidationContext;
  readonly actorId: string;
  readonly requestId: string;
}

export interface RuntimeMessageInput {
  readonly orgId: string;
  readonly workId: string;
  readonly senderMemberId: string;
  readonly messageText: string;
  readonly source: string;
  readonly workflowVersion: string;
  readonly envTemplateVersion: string;
  readonly confirmedSpecRefs: readonly { readonly layer: string; readonly dataRef: string }[];
  readonly validationContext: PlanValidationContext;
  readonly requestId: string;
}

export type RuntimeMessageResult =
  | {
      readonly kind: 'replanned';
      readonly work: WorkRecord;
      readonly newCfv: ControlFlowVersion;
    }
  | {
      readonly kind: 'needs_human';
      readonly work: WorkRecord;
      readonly reason: string;
    }
  | {
      readonly kind: 'recorded_as_untrusted_data';
      readonly work: WorkRecord;
      readonly dataRef: string;
      readonly reason: string;
    };

export interface TwoPhaseController {
  /** Builds strictly trusted planner context; physically throws FORBIDDEN if ANY referenced spec is untrusted (TC-CF-010, TC-SEC-001). */
  buildTrustedPlannerContext(input: {
    readonly orgId: string;
    readonly work: WorkRecord;
    readonly workflowVersion: string;
    readonly envTemplateVersion: string;
    readonly confirmedSpecRefs: readonly { readonly layer: string; readonly dataRef: string }[];
    /** Optional work-associated data refs (e.g. ticket attachments); `media_attachment` refs are always stripped before planning. */
    readonly associatedDataRefs?:
      readonly { readonly kind?: string | undefined; readonly dataRef: string }[] | undefined;
    readonly capabilities?: readonly string[] | undefined;
    readonly fasfilePolicy?: Readonly<Record<string, unknown>>;
    readonly trustedInstructions?: readonly {
      readonly memberId: string;
      readonly instruction: string;
      readonly recordedAt: string;
    }[];
  }): Promise<TrustedPlannerContext>;

  /** Transitions from front phase to execution phase ONLY after spec confirmation; invokes planner with zero untrusted data and emits a non-blocking cost estimate reminder (D-10, R-orchestration-008.S1). */
  confirmSpecAndPlanExecution(input: ConfirmSpecAndPlanInput): Promise<{
    readonly work: WorkRecord;
    readonly executionCfv: ControlFlowVersion;
    readonly costEstimateReminder: WorkCostEstimateReminder;
  }>;

  /** Handles an incoming runtime message: authorized instruction replans (up to maxReplans -> needs_human); unauthorized stays untrusted data. */
  handleRuntimeMessage(input: RuntimeMessageInput): Promise<RuntimeMessageResult>;

  /** Routes a message arriving after target step finished: forwards to next pending agent step or queues for trigger member (TC-CF-012). */
  routeLateMessage(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly completedStepIds: readonly string[];
    readonly senderMemberId: string;
    readonly messageText: string;
    readonly source: string;
    readonly requestId: string;
  }): Promise<LateMessageDisposition>;
}

export function createTwoPhaseController(options: {
  readonly repository: OrchestrationRepository;
  readonly dataFlowEngine: DataFlowEngine;
  readonly authz: AuthzService;
  readonly authorizationService: AuthorizationService;
  readonly planner: PlannerAdapter;
  readonly audit: AuditService;
  readonly events?: EventsService;
  readonly onCostEstimated?: (reminder: WorkCostEstimateReminder) => void | Promise<void>;
  /** Optional hook loading archived historical design.md entries by capability domain as trusted read-only reference inputs (R-spec-010). */
  readonly loadHistoricalDesignsByCapabilities?:
    | ((orgId: string, capabilities: readonly string[], repo?: string) => Promise<readonly HistoricalDesignReference[]>)
    | undefined;
  readonly clock?: () => Date;
}): TwoPhaseController {
  const clock = options.clock ?? (() => new Date());

  async function assertExecutionAllowed(work: WorkRecord, refs: readonly { readonly layer: string }[]) {
    // A spec-only work may not cross into execution, even after review.
    // Never pass private references or ticket text to the trusted planner.
    if (work.source === 'workbench') {
      const initial = (await options.repository.listControlFlowVersions(work.orgId, work.id)).find(
        (v) => v.phase === 'front' && v.versionNumber === 1,
      );
      const launch = initial?.planDocument.metadata?.['launch'];
      if (!launch) return;
      const config = WorkLaunchSchema.parse(launch);
      if (config.specLevel === 'clarify')
        throw new FasrunError(ErrorCodes.CONFLICT, '仅澄清工作不能进入执行阶段', {
          problemCode: 'orchestration.clarify_only',
        });
      if (config.specLevel === 'small' && refs.some((r) => r.layer !== 'requirements'))
        throw new FasrunError(ErrorCodes.CONFLICT, '小改动只允许使用已确认的需求层', {
          problemCode: 'orchestration.requirements_only',
        });
      if (config.endMode === 'spec_only')
        throw new FasrunError(ErrorCodes.CONFLICT, '此工作只产出规格，不能进入执行阶段', {
          problemCode: 'orchestration.spec_only',
        });
    }
  }

  async function buildTrustedPlannerContext(input: {
    readonly orgId: string;
    readonly work: WorkRecord;
    readonly workflowVersion: string;
    readonly envTemplateVersion: string;
    readonly confirmedSpecRefs: readonly { readonly layer: string; readonly dataRef: string }[];
    /** Optional work-associated data refs (e.g. ticket attachments); `media_attachment` refs are always stripped before planning. */
    readonly associatedDataRefs?:
      readonly { readonly kind?: string | undefined; readonly dataRef: string }[] | undefined;
    readonly capabilities?: readonly string[] | undefined;
    readonly fasfilePolicy?: Readonly<Record<string, unknown>>;
    readonly trustedInstructions?: readonly {
      readonly memberId: string;
      readonly instruction: string;
      readonly recordedAt: string;
    }[];
  }): Promise<TrustedPlannerContext> {
    if (input.confirmedSpecRefs.length === 0) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        'Execution-phase planning requires at least one human-confirmed spec object',
        { problemCode: 'orchestration.confirmed_spec_required' },
      );
    }

    const authRecord = await options.authorizationService.getRecord(input.orgId, input.work.authorizationRecordId);
    if (!authRecord) {
      throw new FasrunError(ErrorCodes.FORBIDDEN, 'Backing authorization record not found', {
        problemCode: 'orchestration.authorization_missing',
      });
    }

    const confirmedSpecs: Array<{
      readonly layer: string;
      readonly dataRef: string;
      readonly trust: 'confirmed';
      readonly content: string;
    }> = [];

    // Explicitly filter out any rich-media attachment refs (`kind === 'media_attachment'`) attached to the work (R-connect-009.S1).
    if (input.associatedDataRefs && input.associatedDataRefs.length > 0) {
      filterPlanningContextRefs(input.associatedDataRefs);
    }

    for (const refItem of input.confirmedSpecRefs) {
      if (isMediaAttachmentDataRef(refItem.dataRef)) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Planner isolation boundary violated: media attachment "${refItem.dataRef}" cannot enter planner context`,
          { problemCode: 'orchestration.media_attachment_planner_input_rejected', dataRef: refItem.dataRef },
        );
      }
      const { object, content } = await options.dataFlowEngine.readObject(input.orgId, refItem.dataRef);
      // Physical isolation boundary: untrusted data objects can NEVER enter planner context (TC-CF-010, TC-SEC-001).
      if (object.trust !== 'confirmed') {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Planner isolation boundary violated: data object "${object.dataRef}" has trust="${object.trust}" (must be "confirmed")`,
          { problemCode: 'orchestration.untrusted_planner_input_rejected', dataRef: object.dataRef },
        );
      }
      confirmedSpecs.push({
        layer: refItem.layer,
        dataRef: object.dataRef,
        trust: 'confirmed',
        content: Buffer.from(content).toString('utf8'),
      });
    }

    let historicalDesignRefs: readonly HistoricalDesignReference[] | undefined;
    if (options.loadHistoricalDesignsByCapabilities && input.capabilities && input.capabilities.length > 0) {
      const loaded = await options.loadHistoricalDesignsByCapabilities(
        input.orgId,
        input.capabilities,
        input.work.repo ?? undefined,
      );
      if (loaded.length > 0) {
        historicalDesignRefs = loaded.map((ref) => ({
          ...ref,
          trust: 'trusted_reference' as const,
          readOnly: true as const,
          mandatoryConstraint: false as const,
        }));
      }
    }

    return {
      workId: input.work.id,
      orgId: input.orgId,
      workflowVersion: input.workflowVersion,
      confirmedSpecs,
      ...(historicalDesignRefs ? { historicalDesignRefs } : {}),
      authorization: {
        recordId: authRecord.id,
        policyVersion: authRecord.policyVersion,
        grantedPermissions: authRecord.grantedPermissions,
        receiveScope: authRecord.receiveScope,
      },
      envTemplateVersion: input.envTemplateVersion,
      ...(input.fasfilePolicy ? { fasfilePolicy: input.fasfilePolicy } : {}),
      trustedInstructions: input.trustedInstructions ?? [],
    };
  }

  return {
    buildTrustedPlannerContext,

    async confirmSpecAndPlanExecution(input) {
      const work = await options.repository.findWorkById(input.orgId, input.workId);
      if (!work) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Work "${input.workId}" not found`);
      }

      // Live authorization revocation check before calling planner.
      const cp = await options.authorizationService.verifyCheckpoint({
        orgId: input.orgId,
        authorizationRecordId: work.authorizationRecordId,
        actorId: input.actorId,
        requestId: input.requestId,
      });
      if (!cp.valid) {
        throw new FasrunError(ErrorCodes.FORBIDDEN, cp.reason ?? 'Authorization record is no longer valid', {
          problemCode: 'orchestration.authorization_invalid',
        });
      }

      await assertExecutionAllowed(work, input.confirmedSpecRefs);
      const trustedContext = await buildTrustedPlannerContext({
        orgId: input.orgId,
        work,
        workflowVersion: input.workflowVersion,
        envTemplateVersion: input.envTemplateVersion,
        confirmedSpecRefs: input.confirmedSpecRefs,
        ...(input.capabilities ? { capabilities: input.capabilities } : {}),
        ...(input.fasfilePolicy ? { fasfilePolicy: input.fasfilePolicy } : {}),
      });

      const generatedPlan = await options.planner.plan(trustedContext);
      const validation = validatePlan(generatedPlan, input.validationContext);
      if (!validation.valid) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Planner produced an invalid execution plan: ${validation.issues.map((i) => i.message).join('; ')}`,
          { problemCode: 'orchestration.plan_validation_failed', issues: validation.issues },
        );
      }

      const executionCfv = await options.repository.appendControlFlowVersion({
        orgId: input.orgId,
        workId: work.id,
        phase: 'execution',
        source: 'planner',
        planDocument: generatedPlan,
        validationOk: true,
        validationIssues: [],
        structureSignature: computeStructureSignature(generatedPlan),
        changeReason: 'Execution plan generated from human-confirmed spec',
        createdBy: input.actorId,
      });

      const updatedWork =
        (await options.repository.updateWork({
          orgId: input.orgId,
          workId: work.id,
          phase: 'execution',
          status: 'executing',
          currentCfvId: executionCfv.id,
        })) ?? work;

      const costEstimateReminder = buildWorkCostEstimateReminder({
        orgId: input.orgId,
        workId: work.id,
        triggerMemberId: work.triggerMemberId,
        cfvId: executionCfv.id,
        plan: generatedPlan,
        now: clock(),
      });

      // Emit non-blocking pre-execution estimated cost reminder to the trigger member (D-10, R-orchestration-008.S1).
      if (options.events) {
        await options.events.publish(WORK_COST_ESTIMATED_TOPIC, costEstimateReminder, {
          orgId: input.orgId,
        });
      }
      if (options.onCostEstimated) {
        await options.onCostEstimated(costEstimateReminder);
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        WORK_COST_ESTIMATED_TOPIC,
        {
          workId: work.id,
          triggerMemberId: work.triggerMemberId,
          cfvId: executionCfv.id,
          estimatedTotalCostCents: costEstimateReminder.estimatedTotalCostCents,
          stepCount: costEstimateReminder.stepBreakdown.length,
          nonBlocking: true,
        },
      );

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'orchestration.execution_plan_created',
        { workId: work.id, cfvId: executionCfv.id, versionNumber: executionCfv.versionNumber },
      );

      return { work: updatedWork, executionCfv, costEstimateReminder };
    },

    async handleRuntimeMessage(input) {
      const work = await options.repository.findWorkById(input.orgId, input.workId);
      if (!work) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Work "${input.workId}" not found`);
      }

      // Check whether sender is authorized to issue a trusted control-flow instruction (work.intervene OR trigger with work.answer).
      const interveneDecision = await options.authz.check({
        orgId: input.orgId,
        principalId: input.senderMemberId,
        permission: 'work.intervene',
        scope: { orgId: input.orgId, projectId: work.projectId },
        resource: { triggerMemberId: work.triggerMemberId },
        requestId: input.requestId,
      });
      const answerDecision = interveneDecision.allowed
        ? interveneDecision
        : await options.authz.check({
            orgId: input.orgId,
            principalId: input.senderMemberId,
            permission: 'work.answer',
            scope: { orgId: input.orgId, projectId: work.projectId },
            resource: { triggerMemberId: work.triggerMemberId },
            requestId: input.requestId,
          });

      if (!answerDecision.allowed) {
        // Unauthorized sender -> store strictly as untrusted data object; NEVER invoke planner or modify CFV (TC-CF-011).
        const dataObj = await options.dataFlowEngine.registerObject({
          orgId: input.orgId,
          workId: work.id,
          kind: 'runtime_message',
          logicalId: newId('msg'),
          content: input.messageText,
          labels: { source: input.source, trust: 'untrusted', excluded: false },
          createdBy: input.senderMemberId,
        });
        await options.audit.record(
          { orgId: input.orgId, actorId: input.senderMemberId, requestId: input.requestId },
          'orchestration.untrusted_message_recorded',
          {
            workId: work.id,
            dataRef: dataObj.dataRef,
            matchedRule: answerDecision.matchedRule,
          },
        );
        return {
          kind: 'recorded_as_untrusted_data',
          work,
          dataRef: dataObj.dataRef,
          reason: answerDecision.reason ?? 'Sender lacks permission to alter control flow',
        };
      }

      await assertExecutionAllowed(work, input.confirmedSpecRefs);
      // Enforce max_replans limit -> transition work to needs_human when exceeded (TC-CF-009).
      if (work.replanCount >= work.maxReplans) {
        const humanItem: PendingHumanItem = {
          id: newId('itm'),
          kind: 'replan_limit',
          assigneeMemberId: work.triggerMemberId,
          summary: `Replan limit (${String(work.maxReplans)}) exceeded; human intervention required`,
          createdAt: clock().toISOString(),
        };
        const updatedWork =
          (await options.repository.updateWork({
            orgId: input.orgId,
            workId: work.id,
            status: 'needs_human',
            pendingHumanItems: [...work.pendingHumanItems, humanItem],
          })) ?? work;

        await options.audit.record(
          { orgId: input.orgId, actorId: input.senderMemberId, requestId: input.requestId },
          'orchestration.replan_limit_exceeded',
          { workId: work.id, replanCount: work.replanCount, maxReplans: work.maxReplans },
        );
        return {
          kind: 'needs_human',
          work: updatedWork,
          reason: `Replan count ${String(work.replanCount)} reached limit ${String(work.maxReplans)}`,
        };
      }

      // Authorized instruction within limit -> invoke planner with ONLY trusted inputs + this trusted instruction, append new CFV.
      const trustedContext = await buildTrustedPlannerContext({
        orgId: input.orgId,
        work,
        workflowVersion: input.workflowVersion,
        envTemplateVersion: input.envTemplateVersion,
        confirmedSpecRefs: input.confirmedSpecRefs,
        trustedInstructions: [
          {
            memberId: input.senderMemberId,
            instruction: input.messageText,
            recordedAt: clock().toISOString(),
          },
        ],
      });

      const nextPlan = await options.planner.plan(trustedContext);
      const validation = validatePlan(nextPlan, input.validationContext);
      if (!validation.valid) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Replanned control flow failed validation: ${validation.issues.map((i) => i.message).join('; ')}`,
          { problemCode: 'orchestration.replan_validation_failed', issues: validation.issues },
        );
      }

      const newCfv = await options.repository.appendControlFlowVersion({
        orgId: input.orgId,
        workId: work.id,
        phase: nextPlan.phase,
        source: 'planner',
        planDocument: nextPlan,
        validationOk: true,
        validationIssues: [],
        structureSignature: computeStructureSignature(nextPlan),
        changeReason: `Trusted instruction from ${input.senderMemberId}`,
        createdBy: input.senderMemberId,
      });

      const updatedWork =
        (await options.repository.updateWork({
          orgId: input.orgId,
          workId: work.id,
          currentCfvId: newCfv.id,
          replanCount: work.replanCount + 1,
        })) ?? work;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.senderMemberId, requestId: input.requestId },
        'orchestration.control_flow_replanned',
        {
          workId: work.id,
          newCfvId: newCfv.id,
          versionNumber: newCfv.versionNumber,
          replanCount: updatedWork.replanCount,
        },
      );

      return { kind: 'replanned', work: updatedWork, newCfv };
    },

    async routeLateMessage(input) {
      const work = await options.repository.findWorkById(input.orgId, input.workId);
      if (!work || !work.currentCfvId) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Work "${input.workId}" or active control flow not found`);
      }

      const cfv = await options.repository.findControlFlowVersionById(input.orgId, work.currentCfvId);
      if (!cfv) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Control flow version "${work.currentCfvId}" not found`);
      }

      const dataObj = await options.dataFlowEngine.registerObject({
        orgId: input.orgId,
        workId: work.id,
        kind: 'late_message',
        logicalId: newId('msg'),
        content: input.messageText,
        labels: { source: input.source, trust: 'untrusted', excluded: false },
        createdBy: input.senderMemberId,
      });

      const completed = new Set(input.completedStepIds);
      const nextAgentStep = cfv.planDocument.steps.find((s) => s.kind === 'agent' && !completed.has(s.id));

      if (nextAgentStep) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.senderMemberId, requestId: input.requestId },
          'orchestration.late_message_forwarded',
          { workId: work.id, targetStepId: nextAgentStep.id, dataRef: dataObj.dataRef },
        );
        return {
          action: 'forwarded_to_agent_step',
          targetStepId: nextAgentStep.id,
          dataRef: dataObj.dataRef,
        };
      }

      // No subsequent agent step exists -> create pending human item assigned to trigger member (TC-CF-012).
      const itemId = newId('itm');
      const pendingItem: PendingHumanItem = {
        id: itemId,
        kind: 'late_message',
        assigneeMemberId: work.triggerMemberId,
        summary: `Late message from ${input.senderMemberId} after all agent steps completed`,
        dataRef: dataObj.dataRef,
        createdAt: clock().toISOString(),
      };
      await options.repository.updateWork({
        orgId: input.orgId,
        workId: work.id,
        pendingHumanItems: [...work.pendingHumanItems, pendingItem],
      });
      await options.audit.record(
        { orgId: input.orgId, actorId: input.senderMemberId, requestId: input.requestId },
        'orchestration.late_message_queued_for_trigger',
        { workId: work.id, triggerMemberId: work.triggerMemberId, itemId, dataRef: dataObj.dataRef },
      );

      return {
        action: 'queued_for_trigger',
        workId: work.id,
        triggerMemberId: work.triggerMemberId,
        itemId,
        dataRef: dataObj.dataRef,
      };
    },
  };
}
