// Two-layer deterministic work intake: permission admission, auth record, unique work creation, front-phase CFV, single confirmation writeback (SF-5 T011, D-12, R-orchestration-001, TC-ORCHESTRATION-001/002).
import type { AuditService } from '@fasrun/backend-plugin-api';
import type { ConnectWritebackService } from '@fasrun/plugin-connect-node';
import { PERMISSION_MATRIX_VERSION, type AuthorizationRequestStrength } from '@fasrun/plugin-identity-common';
import type { AuthorizationService, AuthzService } from '@fasrun/plugin-identity-node';
import {
  computeStructureSignature,
  type ControlFlowVersion,
  type PlanDocument,
  type WorkLaunch,
  type WorkRecord,
} from '@fasrun/plugin-orchestration-common';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';

export interface WorkflowDecision {
  id: string;
  specLevel: WorkLaunch['specLevel'];
  reason: string;
  matchedRules: string[];
  fallbackUsed: boolean;
}

export function routedFrontPlan(version: string, level?: WorkLaunch['specLevel'], launch?: WorkLaunch): PlanDocument {
  const plan = buildDefaultFrontPhasePlan(version);
  if (!level) return plan;
  const specLayers =
    level === 'clarify' ? [] : level === 'small' ? ['requirements'] : ['requirements', 'design', 'tasks'];
  plan.metadata = { ...(launch ? { launch } : {}), specLevel: level, specLayers };
  if (level === 'clarify') {
    // This front phase ends at the existing triage-confidence command. It has no drafting or PR gate.
    plan.steps = [
      {
        id: 'front_triage',
        kind: 'system',
        catalogKey: 'orchestration.triage_confidence',
        catalogVersion: '1.0.0',
        dependsOn: [],
        inputs: { work: { from: 'initial', key: 'workRef', type: 'data_ref' } },
        outputs: { confidence: 'string' },
        requiredPermissions: ['work.create'],
        estimatedCostCents: 0,
      },
    ];
  } else if (level === 'small') {
    // Keep validation and the requirement reviewer gate.
    plan.steps[0]!.taskRef = 'requirements';
  }
  return plan;
}

export interface WorkIntakeRequest {
  readonly orgId: string;
  readonly projectId: string;
  readonly sourceEventKey: string;
  readonly source: string;
  readonly intakeChannel?: 'github_webhook' | 'github_sync';
  readonly title: string;
  readonly teamId?: string;
  readonly repo?: string;
  readonly processTemplateId?: string | null;
  readonly workType?: 'feature' | 'bug' | 'maintenance' | 'exploration';
  readonly workflowMatch?: WorkflowDecision;
  readonly discussionId: string;
  readonly triggerMemberId: string;
  readonly memberActive: boolean;
  readonly isBot?: boolean;
  readonly requestedStrength?: AuthorizationRequestStrength;
  readonly receiveScope?: readonly string[];
  readonly maxReplans?: number;
  readonly writebackTarget?: {
    readonly integrationId: string;
    readonly repo: string;
    readonly issueNumber: number;
  };
  readonly requestId: string;
}

export type WorkIntakeResult =
  | {
      readonly accepted: true;
      readonly deduplicated: boolean;
      readonly work: WorkRecord;
      readonly frontControlFlow: ControlFlowVersion;
      readonly requestStrength: AuthorizationRequestStrength;
      readonly confirmationSent: boolean;
    }
  | {
      readonly accepted: false;
      readonly reason: string;
      readonly matchedRule: string;
      readonly rejectionWritebackSent: boolean;
    };

export interface WorkIntakeService {
  intake(request: WorkIntakeRequest): Promise<WorkIntakeResult>;
}

/** Built-in default versioned front-phase workflow plan (never invokes planner agent, R-orchestration-004.S1). */
export function buildDefaultFrontPhasePlan(workflowVersion = 'wf-front-1.0.0'): PlanDocument {
  return {
    schemaVersion: 1,
    phase: 'front',
    workflowVersion,
    initialInputs: { workRef: 'data_ref' },
    steps: [
      {
        id: 'front_draft_spec',
        kind: 'agent',
        catalogKey: 'spec.draft',
        catalogVersion: '1.0.0',
        dependsOn: [],
        inputs: { work: { from: 'initial', key: 'workRef', type: 'data_ref' } },
        outputs: { specDraft: 'spec_layer' },
        requiredPermissions: ['work.view'],
        estimatedCostCents: 0,
      },
      {
        id: 'front_validate_spec',
        kind: 'system',
        catalogKey: 'spec.validate',
        catalogVersion: '1.0.0',
        dependsOn: ['front_draft_spec'],
        inputs: { draft: { from: 'step', stepId: 'front_draft_spec', outputKey: 'specDraft', type: 'spec_layer' } },
        outputs: { validatedSpec: 'spec_layer' },
        requiredPermissions: ['work.view'],
        estimatedCostCents: 0,
      },
      {
        id: 'front_spec_review_gate',
        kind: 'human_gate',
        catalogKey: 'gate.spec_review',
        catalogVersion: '1.0.0',
        dependsOn: ['front_validate_spec'],
        inputs: {
          spec: { from: 'step', stepId: 'front_validate_spec', outputKey: 'validatedSpec', type: 'spec_layer' },
        },
        outputs: { reviewDecision: 'review_decision' },
        requiredPermissions: ['work.view'],
        gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: 86400 },
        estimatedCostCents: 0,
      },
    ],
  };
}

export function createWorkIntakeService(options: {
  readonly repository: OrchestrationRepository;
  readonly authz: AuthzService;
  readonly authorizationService: AuthorizationService;
  readonly writeback?: ConnectWritebackService;
  readonly audit: AuditService;
  readonly buildFrontPlan?: (request: WorkIntakeRequest) => PlanDocument;
}): WorkIntakeService {
  const buildFrontPlan =
    options.buildFrontPlan ??
    ((request) => routedFrontPlan(request.processTemplateId ?? 'wf-front-1.0.0', request.workflowMatch?.specLevel));

  return {
    async intake(request): Promise<WorkIntakeResult> {
      // 1) Idempotency guard: duplicate source event MUST NOT create a second work or send a second confirmation (R-orchestration-001.S1).
      const existingWork = await options.repository.findWorkBySourceEventKey(request.orgId, request.sourceEventKey);
      if (existingWork) {
        const cfvs = await options.repository.listControlFlowVersions(request.orgId, existingWork.id);
        return {
          accepted: true,
          deduplicated: true,
          work: existingWork,
          frontControlFlow: cfvs[0]!,
          requestStrength: request.isBot ? 'inferred' : (request.requestedStrength ?? 'explicit'),
          confirmationSent: false,
        };
      }

      // 2) Layer 1 deterministic admission: active member + work.create permission.
      if (!request.memberActive) {
        const reason = `Trigger member "${request.triggerMemberId}" is deactivated`;
        await options.audit.record(
          { orgId: request.orgId, actorId: request.triggerMemberId, requestId: request.requestId },
          'orchestration.intake_denied',
          { sourceEventKey: request.sourceEventKey, matchedRule: 'identity.member_deactivated', reason },
        );
        let rejectionWritebackSent = false;
        if (options.writeback && request.writebackTarget) {
          await options.writeback.executeWriteback({
            orgId: request.orgId,
            integrationId: request.writebackTarget.integrationId,
            idempotencyKey: `intake-deny:${request.sourceEventKey}`,
            actorId: 'orchestration',
            payload: {
              actionKind: 'issue_comment',
              repo: request.writebackTarget.repo,
              issueNumber: request.writebackTarget.issueNumber,
              body: `Work intake rejected: ${reason}.`,
            },
          });
          rejectionWritebackSent = true;
        }
        return { accepted: false, reason, matchedRule: 'identity.member_deactivated', rejectionWritebackSent };
      }

      const decision = await options.authz.check({
        orgId: request.orgId,
        principalId: request.triggerMemberId,
        permission: 'work.create',
        scope: {
          orgId: request.orgId,
          ...(request.teamId ? { teamId: request.teamId } : {}),
          projectId: request.projectId,
        },
        requestId: request.requestId,
      });

      if (!decision.allowed) {
        const reason = decision.reason ?? `Principal "${request.triggerMemberId}" lacks work.create permission`;
        const matchedRule = decision.matchedRule ?? 'rbac.default_deny';
        await options.audit.record(
          { orgId: request.orgId, actorId: request.triggerMemberId, requestId: request.requestId },
          'orchestration.intake_denied',
          { sourceEventKey: request.sourceEventKey, matchedRule, reason },
        );
        let rejectionWritebackSent = false;
        if (options.writeback && request.writebackTarget) {
          await options.writeback.executeWriteback({
            orgId: request.orgId,
            integrationId: request.writebackTarget.integrationId,
            idempotencyKey: `intake-deny:${request.sourceEventKey}`,
            actorId: 'orchestration',
            payload: {
              actionKind: 'issue_comment',
              repo: request.writebackTarget.repo,
              issueNumber: request.writebackTarget.issueNumber,
              body: `Work intake rejected (${matchedRule}): ${reason}.`,
            },
          });
          rejectionWritebackSent = true;
        }
        return { accepted: false, reason, matchedRule, rejectionWritebackSent };
      }

      // Bot triggers can ONLY ever generate inferred candidate strength (R-orchestration-001).
      const requestStrength: AuthorizationRequestStrength = request.isBot
        ? 'inferred'
        : (request.requestedStrength ?? 'explicit');

      // 3) Layer 2: generate immutable AuthorizationRecord, create unique Work, link primary discussion, instantiate front-phase CFV (NO planner!).
      const effective = await options.authz.getEffectivePermissions({
        orgId: request.orgId,
        principalId: request.triggerMemberId,
        scopeType: 'project',
        scopeRefId: request.projectId,
        projectId: request.projectId,
      });
      const grantedPermissions = [
        ...new Set([
          'work.view',
          'work.create',
          ...effective.permissions.filter((p) => p.allowed).map((p) => p.permission),
        ]),
      ].sort();

      const authRecord = await options.authorizationService.createRecord({
        orgId: request.orgId,
        policyVersion: PERMISSION_MATRIX_VERSION,
        scopeType: 'project',
        scopeRefId: request.projectId,
        requestStrength,
        matchedRule: decision.matchedRule ?? 'builtin.work.create',
        principalId: request.triggerMemberId,
        source: request.source,
        grantedPermissions,
        receiveScope: request.receiveScope ?? [request.projectId],
        actorId: request.triggerMemberId,
        requestId: request.requestId,
      });

      const createdWork = await options.repository.insertWork({
        ...(request.repo
          ? {
              source: 'external_ticket',
              repo: request.repo,
              workType: request.workType ?? 'feature',
              teamId: request.teamId ?? null,
              processTemplateId: request.processTemplateId ?? null,
            }
          : {}),
        orgId: request.orgId,
        projectId: request.projectId,
        sourceEventKey: request.sourceEventKey,
        title: request.title,
        status: 'front_running',
        phase: 'front',
        triggerMemberId: request.triggerMemberId,
        authorizationRecordId: authRecord.id,
        ...(request.maxReplans !== undefined ? { maxReplans: request.maxReplans } : {}),
        createdBy: request.triggerMemberId,
      });

      await options.repository.linkDiscussion({
        orgId: request.orgId,
        workId: createdWork.id,
        discussionId: request.discussionId,
        role: 'primary',
        createdBy: request.triggerMemberId,
      });

      const basePlan = buildFrontPlan(request);
      const frontPlan = request.intakeChannel
        ? { ...basePlan, metadata: { ...basePlan.metadata, intakeChannel: request.intakeChannel } }
        : basePlan;
      const frontCfv = await options.repository.appendControlFlowVersion({
        orgId: request.orgId,
        workId: createdWork.id,
        phase: 'front',
        source: 'workflow',
        planDocument: request.workflowMatch
          ? { ...frontPlan, metadata: { ...frontPlan.metadata, workflowMatch: request.workflowMatch } }
          : frontPlan,
        validationOk: true,
        validationIssues: [],
        structureSignature: computeStructureSignature(frontPlan),
        changeReason: 'Initial front-phase workflow instantiation at intake',
        createdBy: 'orchestration',
      });

      const updatedWork =
        (await options.repository.updateWork({
          orgId: request.orgId,
          workId: createdWork.id,
          currentCfvId: frontCfv.id,
        })) ?? createdWork;

      let confirmationSent = false;
      if (options.writeback && request.writebackTarget) {
        await options.writeback.executeWriteback({
          orgId: request.orgId,
          integrationId: request.writebackTarget.integrationId,
          idempotencyKey: `intake-ack:${request.sourceEventKey}`,
          actorId: 'orchestration',
          payload: {
            actionKind: 'issue_comment',
            repo: request.writebackTarget.repo,
            issueNumber: request.writebackTarget.issueNumber,
            body: `Work ${updatedWork.id} accepted (${requestStrength}) and started front-phase workflow.`,
          },
        });
        confirmationSent = true;
      }

      await options.audit.record(
        { orgId: request.orgId, actorId: request.triggerMemberId, requestId: request.requestId },
        'orchestration.work_accepted',
        {
          workId: updatedWork.id,
          authorizationRecordId: authRecord.id,
          frontCfvId: frontCfv.id,
          requestStrength,
          sourceEventKey: request.sourceEventKey,
        },
      );

      return {
        accepted: true,
        deduplicated: false,
        work: updatedWork,
        frontControlFlow: frontCfv,
        requestStrength,
        confirmationSent,
      };
    },
  };
}
